use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{BufReader, Read};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FastbootFlashStage {
    Bootloader,
    Radio,
    SuperEmpty,
    CorePartition,
    NestedArchive,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FastbootPartitionStep {
    pub order: usize,
    pub stage: FastbootFlashStage,
    pub partition_name: String,
    pub ab_slotted: bool,
    pub file_name: String,
    pub file_path: String,
    pub size_bytes: u64,
    pub sha256_hex: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AndroidInfoRequirements {
    pub board: Option<String>,
    pub version_bootloader: Option<String>,
    pub version_baseband: Option<String>,
    pub raw_requirements: HashMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FastbootFactoryManifest {
    pub valid: bool,
    pub bundle_dir: String,
    pub requirements: AndroidInfoRequirements,
    pub supports_ab_slots: bool,
    pub nested_image_zip: Option<String>,
    pub steps: Vec<FastbootPartitionStep>,
    pub total_payload_bytes: u64,
    pub errors: Vec<String>,
    pub warnings: Vec<String>,
}

fn is_ab_slotted_partition(partition: &str) -> bool {
    matches!(
        partition,
        "bootloader"
            | "radio"
            | "modem"
            | "boot"
            | "init_boot"
            | "vendor_boot"
            | "vendor_kernel_boot"
            | "dtbo"
            | "vbmeta"
            | "vbmeta_system"
            | "vbmeta_vendor"
            | "pvmfw"
            | "system"
            | "vendor"
            | "product"
    )
}

fn sha256_file(path: &Path) -> Result<(u64, String), String> {
    let file = File::open(path).map_err(|e| format!("Failed opening '{}': {e}", path.display()))?;
    let size = file
        .metadata()
        .map_err(|e| format!("Metadata error on '{}': {e}", path.display()))?
        .len();
    let mut reader = BufReader::with_capacity(1024 * 1024, file);
    let mut hasher = Sha256::new();
    let mut buf = [0u8; 65536];
    loop {
        let n = reader
            .read(&mut buf)
            .map_err(|e| format!("Hash read error on '{}': {e}", path.display()))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok((size, format!("{:x}", hasher.finalize())))
}

/// Parses `android-info.txt` (`require board=cheetah`, `require version-bootloader=...`).
pub fn parse_android_info_txt(content: &str) -> AndroidInfoRequirements {
    let mut raw_requirements = HashMap::new();
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let body = trimmed.strip_prefix("require ").unwrap_or(trimmed).trim();
        if let Some((k, v)) = body.split_once('=') {
            raw_requirements.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
        }
    }
    AndroidInfoRequirements {
        board: raw_requirements.get("board").cloned(),
        version_bootloader: raw_requirements.get("version-bootloader").cloned(),
        version_baseband: raw_requirements.get("version-baseband").cloned(),
        raw_requirements,
    }
}

/// Parses an extracted Fastboot factory image folder into an ordered A/B flash plan with SHA-256 digests.
pub fn parse_fastboot_factory_dir(dir: &Path, compute_hashes: bool) -> FastbootFactoryManifest {
    let mut errors = Vec::new();
    let mut warnings = Vec::new();
    let mut steps = Vec::new();
    let mut nested_image_zip: Option<String> = None;

    if !dir.is_dir() {
        return FastbootFactoryManifest {
            valid: false,
            bundle_dir: dir.to_string_lossy().to_string(),
            requirements: AndroidInfoRequirements {
                board: None,
                version_bootloader: None,
                version_baseband: None,
                raw_requirements: HashMap::new(),
            },
            supports_ab_slots: false,
            nested_image_zip: None,
            steps: Vec::new(),
            total_payload_bytes: 0,
            errors: vec![format!("Factory directory does not exist: '{}'", dir.display())],
            warnings: Vec::new(),
        };
    }

    let info_path = dir.join("android-info.txt");
    let requirements = if info_path.is_file() {
        match fs::read_to_string(&info_path) {
            Ok(txt) => parse_android_info_txt(&txt),
            Err(e) => {
                warnings.push(format!("Could not read android-info.txt: {e}"));
                AndroidInfoRequirements {
                    board: None,
                    version_bootloader: None,
                    version_baseband: None,
                    raw_requirements: HashMap::new(),
                }
            }
        }
    } else {
        warnings.push("android-info.txt not found at root; board preflight check must be confirmed manually.".to_string());
        AndroidInfoRequirements {
            board: None,
            version_bootloader: None,
            version_baseband: None,
            raw_requirements: HashMap::new(),
        }
    };

    let mut entries: Vec<PathBuf> = match fs::read_dir(dir) {
        Ok(rd) => rd.flatten().map(|e| e.path()).filter(|p| p.is_file()).collect(),
        Err(e) => {
            errors.push(format!("Failed listing directory '{}': {e}", dir.display()));
            Vec::new()
        }
    };
    entries.sort();

    let mut staged: Vec<(u8, FastbootFlashStage, String, PathBuf)> = Vec::new();
    for path in entries {
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        let lower = name.to_ascii_lowercase();
        if lower.starts_with("bootloader-") && lower.ends_with(".img") {
            staged.push((10, FastbootFlashStage::Bootloader, "bootloader".to_string(), path));
        } else if lower.starts_with("radio-") && lower.ends_with(".img") {
            staged.push((20, FastbootFlashStage::Radio, "radio".to_string(), path));
        } else if lower == "super_empty.img" {
            staged.push((30, FastbootFlashStage::SuperEmpty, "super".to_string(), path));
        } else if lower.starts_with("image-") && lower.ends_with(".zip") {
            if nested_image_zip.is_some() {
                errors.push("Multiple nested image archives; select an unambiguous factory bundle.".to_string());
                continue;
            }
            nested_image_zip = Some(path.to_string_lossy().to_string());
            staged.push((90, FastbootFlashStage::NestedArchive, "update_archive".to_string(), path));
        } else if lower.ends_with(".img") {
            let part = lower.trim_end_matches(".img").to_string();
            let priority = match part.as_str() {
                "vbmeta" | "vbmeta_system" | "vbmeta_vendor" => 40,
                "boot" | "init_boot" | "vendor_boot" | "dtbo" => 50,
                "super" => 60,
                _ => 70,
            };
            staged.push((priority, FastbootFlashStage::CorePartition, part, path));
        }
    }

    staged.sort_by(|a, b| a.0.cmp(&b.0).then_with(|| a.2.cmp(&b.2)));

    let mut total_payload_bytes: u64 = 0;
    for (idx, (_prio, stage, partition_name, path)) in staged.into_iter().enumerate() {
        let file_name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or_default()
            .to_string();

        let (size_bytes, sha256_hex) = if compute_hashes {
            match sha256_file(&path) {
                Ok(res) => res,
                Err(e) => {
                    errors.push(e);
                    continue;
                }
            }
        } else {
            match fs::metadata(&path) {
                Ok(m) => (m.len(), String::new()),
                Err(e) => { errors.push(format!("Metadata error for '{}': {e}", path.display())); continue; }
            }
        };

        if size_bytes == 0 {
            errors.push(format!("Empty factory payload: '{file_name}'"));
            continue;
        }
        total_payload_bytes += size_bytes;
        steps.push(FastbootPartitionStep {
            order: idx + 1,
            stage,
            ab_slotted: is_ab_slotted_partition(&partition_name),
            partition_name,
            file_name,
            file_path: path.to_string_lossy().to_string(),
            size_bytes,
            sha256_hex,
        });
    }

    if steps.is_empty() {
        errors.push("No flashable Fastboot images (bootloader, radio, .img, or image-*.zip) found.".to_string());
    }

    let supports_ab_slots = steps.iter().any(|s| s.ab_slotted);

    FastbootFactoryManifest {
        valid: errors.is_empty(),
        bundle_dir: dir.to_string_lossy().to_string(),
        requirements,
        supports_ab_slots,
        nested_image_zip,
        steps,
        total_payload_bytes,
        errors,
        warnings,
    }
}

#[tauri::command]
pub fn fastboot_parse_factory_bundle(
    bundle_directory: String,
    compute_hashes: bool,
) -> Result<FastbootFactoryManifest, String> {
    Ok(parse_fastboot_factory_dir(Path::new(&bundle_directory), compute_hashes))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_android_info_requirements() {
        let info = parse_android_info_txt(
            "# factory info\nrequire board=cheetah\nrequire version-bootloader=cloudripper-1.0\nrequire version-baseband=g5300q\n",
        );
        assert_eq!(info.board.as_deref(), Some("cheetah"));
        assert_eq!(info.version_bootloader.as_deref(), Some("cloudripper-1.0"));
        assert_eq!(info.version_baseband.as_deref(), Some("g5300q"));
    }

    #[test]
    fn rejects_empty_payload_and_ambiguous_nested_archives() {
        let dir = std::env::temp_dir().join(format!("bobfw_fastboot_invalid_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("boot.img"), b"").unwrap();
        fs::write(dir.join("image-a.zip"), b"fixture").unwrap();
        fs::write(dir.join("image-b.zip"), b"fixture").unwrap();
        for hashes in [false, true] {
            let manifest = parse_fastboot_factory_dir(&dir, hashes);
            assert!(!manifest.valid);
            assert!(manifest.errors.iter().any(|e| e.contains("Empty factory payload")));
            assert!(manifest.errors.iter().any(|e| e.contains("Multiple nested image archives")));
        }
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn orders_fastboot_factory_stages_and_computes_sha256() {
        let dir = std::env::temp_dir().join(format!("bobfw_fastboot_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("create temp dir");

        fs::write(dir.join("android-info.txt"), "require board=panther\n").unwrap();
        fs::write(dir.join("bootloader-panther-1.img"), b"boot-loader").unwrap();
        fs::write(dir.join("radio-panther-1.img"), b"radio-fw").unwrap();
        fs::write(dir.join("boot.img"), b"kernel-img").unwrap();
        fs::write(dir.join("image-panther-14.zip"), b"zip-archive").unwrap();

        let manifest = parse_fastboot_factory_dir(&dir, true);
        assert!(manifest.valid);
        assert!(manifest.supports_ab_slots);
        assert_eq!(manifest.requirements.board.as_deref(), Some("panther"));
        assert_eq!(manifest.steps.len(), 4);
        assert_eq!(manifest.steps[0].stage, FastbootFlashStage::Bootloader);
        assert_eq!(manifest.steps[1].stage, FastbootFlashStage::Radio);
        assert_eq!(manifest.steps[2].stage, FastbootFlashStage::CorePartition);
        assert_eq!(manifest.steps[3].stage, FastbootFlashStage::NestedArchive);
        assert_eq!(manifest.steps[0].sha256_hex.len(), 64);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_missing_factory_directory() {
        let dir = std::env::temp_dir().join(format!("bobfw_fastboot_missing_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);

        let manifest = parse_fastboot_factory_dir(&dir, false);
        assert!(!manifest.valid);
        assert!(manifest.steps.is_empty());
        assert!(manifest.errors.iter().any(|e| e.contains("does not exist")));
    }

    #[test]
    fn rejects_directory_without_flashable_images() {
        let dir = std::env::temp_dir().join(format!("bobfw_fastboot_empty_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("create temp dir");
        fs::write(dir.join("android-info.txt"), "require board=panther\n").unwrap();
        fs::write(dir.join("flash-all.sh"), b"#!/bin/sh\n").unwrap();

        let manifest = parse_fastboot_factory_dir(&dir, true);
        assert!(!manifest.valid);
        assert!(manifest.steps.is_empty());
        assert!(manifest.errors.iter().any(|e| e.contains("No flashable Fastboot images")));

        let _ = fs::remove_dir_all(&dir);
    }
}
