use md5::{Digest, Md5};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{BufReader, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum OdinSlot {
    Bl,
    Ap,
    Cp,
    Csc,
    HomeCsc,
    Pit,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TarEntryInfo {
    pub name: String,
    pub size_bytes: u64,
    pub data_offset_bytes: u64,
    pub is_sparse_ext4: bool,
    pub is_lz4: bool,
    pub is_pit: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SamsungSlotPackage {
    pub slot: OdinSlot,
    pub file_path: String,
    pub file_name: String,
    pub total_size_bytes: u64,
    pub has_md5_footer: bool,
    pub md5_verified: bool,
    pub expected_md5: Option<String>,
    pub computed_md5: Option<String>,
    pub tar_payload_bytes: u64,
    pub entries: Vec<TarEntryInfo>,
    pub contains_pit: bool,
    pub wipes_userdata: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SamsungManifestValidation {
    pub valid: bool,
    pub model_hint: Option<String>,
    pub build_hint: Option<String>,
    pub wipes_userdata: bool,
    pub has_pit: bool,
    pub slots: HashMap<OdinSlot, SamsungSlotPackage>,
    pub errors: Vec<String>,
    pub warnings: Vec<String>,
}

/// Classifies a Samsung firmware filename into its Odin slot.
pub fn classify_samsung_slot(file_name: &str) -> Option<OdinSlot> {
    let upper = file_name.to_ascii_uppercase();
    if upper.ends_with(".PIT") {
        return Some(OdinSlot::Pit);
    }
    let is_archive = upper.ends_with(".TAR.MD5") || upper.ends_with(".TAR");
    if !is_archive {
        return None;
    }
    if upper.starts_with("HOME_CSC_") {
        Some(OdinSlot::HomeCsc)
    } else if upper.starts_with("CSC_") {
        Some(OdinSlot::Csc)
    } else if upper.starts_with("BL_") {
        Some(OdinSlot::Bl)
    } else if upper.starts_with("AP_") {
        Some(OdinSlot::Ap)
    } else if upper.starts_with("CP_") {
        Some(OdinSlot::Cp)
    } else {
        None
    }
}

/// Extracts model and PDA/CSC build tokens from standard Samsung naming:
/// e.g. AP_S918U1UEU2BWK4_S918U1OYM2BWK4_MQB73456789_REV00_user_low_ship.tar.md5
fn extract_naming_hints(file_name: &str) -> (Option<String>, Option<String>) {
    let stem = file_name
        .trim_end_matches(".md5")
        .trim_end_matches(".MD5")
        .trim_end_matches(".tar")
        .trim_end_matches(".TAR");
    let parts: Vec<&str> = stem.split('_').collect();
    if parts.len() >= 2 && parts[1].len() >= 8 {
        let build = parts[1].to_string();
        let model_prefix: String = build.chars().take(6).collect();
        (Some(model_prefix), Some(build))
    } else {
        (None, None)
    }
}

/// Parses the optional trailing `<32-hex-md5> <filename>\n` footer on `.tar.md5` files.
/// Returns `(tar_payload_len, Option<expected_md5_hex>)`.
fn locate_md5_footer(file: &mut File, total_len: u64) -> Result<(u64, Option<String>), String> {
    if total_len < 1024 {
        return Err("Archive is smaller than minimum 1024-byte TAR block.".to_string());
    }
    let tail_window = total_len.min(512);
    file.seek(SeekFrom::End(-(tail_window as i64)))
        .map_err(|e| format!("Failed seeking tail window: {e}"))?;
    let mut tail = vec![0u8; tail_window as usize];
    file.read_exact(&mut tail)
        .map_err(|e| format!("Failed reading tail window: {e}"))?;

    let trimmed_end = tail
        .iter()
        .rposition(|&b| b != b'\n' && b != b'\r' && b != 0)
        .map(|idx| idx + 1)
        .unwrap_or(0);

    if trimmed_end >= 34 {
        let line_start = tail[..trimmed_end]
            .iter()
            .rposition(|&b| b == 0 || b == b'\n')
            .map(|idx| idx + 1)
            .unwrap_or(0);
        if let Ok(line) = std::str::from_utf8(&tail[line_start..trimmed_end]) {
            let mut tokens = line.split_whitespace();
            if let (Some(hash_candidate), Some(_archived_name)) = (tokens.next(), tokens.next()) {
                if hash_candidate.len() == 32 && hash_candidate.chars().all(|c| c.is_ascii_hexdigit())
                {
                    let footer_bytes = (tail.len() - line_start) as u64;
                    let tar_len = total_len.saturating_sub(footer_bytes);
                    return Ok((tar_len, Some(hash_candidate.to_ascii_lowercase())));
                }
            }
        }
    }
    Ok((total_len, None))
}

/// Streams the TAR payload to verify its MD5 digest without buffering the whole file in memory.
fn compute_stream_md5(file: &mut File, byte_len: u64) -> Result<String, String> {
    file.seek(SeekFrom::Start(0))
        .map_err(|e| format!("Seek failed before MD5 hash: {e}"))?;
    let mut reader = BufReader::with_capacity(1024 * 1024, file.take(byte_len));
    let mut hasher = Md5::new();
    let mut buf = [0u8; 65536];
    loop {
        let n = reader
            .read(&mut buf)
            .map_err(|e| format!("Read error during MD5 verification: {e}"))?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

/// Parses 512-byte UStar TAR headers across `tar_payload_bytes` to inventory partitions and magic bytes.
fn parse_tar_entries(file: &mut File, tar_payload_bytes: u64) -> Result<Vec<TarEntryInfo>, String> {
    let mut entries = Vec::new();
    let mut offset: u64 = 0;
    let mut header = [0u8; 512];

    while offset + 512 <= tar_payload_bytes {
        file.seek(SeekFrom::Start(offset))
            .map_err(|e| format!("TAR seek failed at {offset}: {e}"))?;
        file.read_exact(&mut header)
            .map_err(|e| format!("TAR header read failed at {offset}: {e}"))?;

        if header.iter().all(|&b| b == 0) {
            break;
        }

        let stored = std::str::from_utf8(&header[148..156])
            .map_err(|_| "Invalid TAR checksum field".to_string())?
            .trim_matches(|c: char| c == '\0' || c.is_ascii_whitespace());
        let expected = u32::from_str_radix(stored, 8)
            .map_err(|_| "Invalid TAR checksum field".to_string())?;
        let actual: u32 = header.iter().enumerate()
            .map(|(i, &b)| if (148..156).contains(&i) { 32 } else { u32::from(b) })
            .sum();
        if expected != actual {
            return Err(format!("TAR header checksum mismatch at offset {offset}"));
        }
        let raw_name = &header[0..100];
        let name_end = raw_name.iter().position(|&b| b == 0).unwrap_or(100);
        let name = String::from_utf8_lossy(&raw_name[..name_end]).trim().to_string();

        let raw_prefix = &header[345..500];
        let prefix_end = raw_prefix.iter().position(|&b| b == 0).unwrap_or(0);
        let full_name = if prefix_end > 0 {
            let prefix = String::from_utf8_lossy(&raw_prefix[..prefix_end]).trim().to_string();
            format!("{prefix}/{name}")
        } else {
            name
        };

        let raw_size = &header[124..136];
        let size_str = String::from_utf8_lossy(raw_size)
            .trim_matches(|c: char| c == '\0' || c.is_ascii_whitespace())
            .to_string();
        let entry_size = u64::from_str_radix(&size_str, 8)
            .map_err(|_| format!("Invalid octal TAR size '{size_str}' for entry '{full_name}'"))?;

        let data_offset = offset + 512;
        if data_offset + entry_size > tar_payload_bytes {
            return Err(format!(
                "Truncated TAR entry '{full_name}': ends at {}, payload is {tar_payload_bytes}",
                data_offset + entry_size
            ));
        }

        let mut magic = [0u8; 4];
        if entry_size >= 4 {
            file.seek(SeekFrom::Start(data_offset))
                .map_err(|e| format!("Magic peek seek failed: {e}"))?;
            file.read_exact(&mut magic)
                .map_err(|e| format!("Magic peek read failed: {e}"))?;
        }

        let is_sparse_ext4 = magic == [0x3A, 0xFF, 0x26, 0xED];
        let is_lz4 = magic == [0x04, 0x22, 0x4D, 0x18];
        let is_pit = full_name.to_ascii_lowercase().ends_with(".pit")
            || magic == [0x76, 0x98, 0x34, 0x12];

        let typeflag = header[156];
        if (typeflag == b'0' || typeflag == 0) && !full_name.is_empty() {
            entries.push(TarEntryInfo {
                name: full_name,
                size_bytes: entry_size,
                data_offset_bytes: data_offset,
                is_sparse_ext4,
                is_lz4,
                is_pit,
            });
        }

        let padded_data = entry_size.div_ceil(512) * 512;
        offset = data_offset + padded_data;
    }

    Ok(entries)
}

/// Inspects a single `.tar` / `.tar.md5` (or standalone `.pit`) file and optionally verifies its MD5 footer.
pub fn inspect_samsung_slot_file(path: &Path, verify_md5: bool) -> Result<SamsungSlotPackage, String> {
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "Invalid UTF-8 file name".to_string())?
        .to_string();

    let slot = classify_samsung_slot(&file_name)
        .ok_or_else(|| format!("Unrecognized Samsung slot prefix for '{file_name}'"))?;

    let mut file = File::open(path).map_err(|e| format!("Failed opening '{file_name}': {e}"))?;
    let total_size_bytes = file
        .metadata()
        .map_err(|e| format!("Failed reading metadata for '{file_name}': {e}"))?
        .len();

    if slot == OdinSlot::Pit {
        return Ok(SamsungSlotPackage {
            slot,
            file_path: path.to_string_lossy().to_string(),
            file_name: file_name.clone(),
            total_size_bytes,
            has_md5_footer: false,
            md5_verified: false,
            expected_md5: None,
            computed_md5: None,
            tar_payload_bytes: total_size_bytes,
            entries: vec![TarEntryInfo {
                name: file_name,
                size_bytes: total_size_bytes,
                data_offset_bytes: 0,
                is_sparse_ext4: false,
                is_lz4: false,
                is_pit: true,
            }],
            contains_pit: true,
            wipes_userdata: true,
        });
    }

    let (tar_payload_bytes, expected_md5) = locate_md5_footer(&mut file, total_size_bytes)?;
    let has_md5_footer = expected_md5.is_some();
    if file_name.to_ascii_lowercase().ends_with(".tar.md5") && !has_md5_footer {
        return Err(format!("Missing or malformed MD5 footer in '{file_name}'"));
    }

    let (computed_md5, md5_verified) = if verify_md5 {
        if let Some(ref expected) = expected_md5 {
            let actual = compute_stream_md5(&mut file, tar_payload_bytes)?;
            let ok = actual == *expected;
            (Some(actual), ok)
        } else {
            (None, false)
        }
    } else {
        (None, false)
    };

    let entries = parse_tar_entries(&mut file, tar_payload_bytes)?;
    let contains_pit = entries.iter().any(|e| e.is_pit);
    let wipes_userdata = slot == OdinSlot::Csc || contains_pit;

    Ok(SamsungSlotPackage {
        slot,
        file_path: path.to_string_lossy().to_string(),
        file_name,
        total_size_bytes,
        has_md5_footer,
        md5_verified,
        expected_md5,
        computed_md5,
        tar_payload_bytes,
        entries,
        contains_pit,
        wipes_userdata,
    })
}

/// Validates a complete directory or explicit file list of Samsung Odin packages (BL, AP, CP, CSC/HOME_CSC).
pub fn validate_samsung_bundle(paths: &[PathBuf], verify_md5: bool) -> SamsungManifestValidation {
    let mut slots: HashMap<OdinSlot, SamsungSlotPackage> = HashMap::new();
    let mut errors = Vec::new();
    let mut warnings = Vec::new();
    let mut model_hint: Option<String> = None;
    let mut build_hint: Option<String> = None;

    for path in paths {
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        let Some(slot) = classify_samsung_slot(name) else {
            continue;
        };

        if slots.contains_key(&slot) {
            errors.push(format!("Duplicate archive detected for slot {:?}: '{name}'", slot));
            continue;
        }

        match inspect_samsung_slot_file(path, verify_md5) {
            Ok(pkg) => {
                if pkg.has_md5_footer && verify_md5 && !pkg.md5_verified {
                    errors.push(format!(
                        "MD5 mismatch in '{}': expected {:?}, got {:?}",
                        pkg.file_name, pkg.expected_md5, pkg.computed_md5
                    ));
                } else if !pkg.has_md5_footer && slot != OdinSlot::Pit {
                    warnings.push(format!(
                        "'{}' has no embedded .tar.md5 checksum footer; integrity cannot be verified against trailer.",
                        pkg.file_name
                    ));
                }

                if pkg.entries.is_empty() {
                    errors.push(format!("Archive '{}' contains zero valid partition entries.", pkg.file_name));
                }

                let (m_hint, b_hint) = extract_naming_hints(&pkg.file_name);
                if let Some(ref m) = m_hint {
                    if let Some(ref existing_m) = model_hint {
                        if existing_m != m {
                            errors.push(format!(
                                "Cross-model firmware mismatch: '{}' ({m}) conflicts with existing model prefix '{existing_m}'.",
                                pkg.file_name
                            ));
                        }
                    } else {
                        model_hint = Some(m.clone());
                    }
                }
                if build_hint.is_none() && slot == OdinSlot::Ap {
                    build_hint = b_hint;
                }

                slots.insert(slot, pkg);
            }
            Err(e) => errors.push(e),
        }
    }

    if slots.contains_key(&OdinSlot::Csc) && slots.contains_key(&OdinSlot::HomeCsc) {
        errors.push(
            "Conflicting CSC packages: select either CSC (clean factory wipe + repartition) or HOME_CSC (preserve userdata), not both."
                .to_string(),
        );
    }

    if !slots.contains_key(&OdinSlot::Ap) {
        warnings.push("AP (system/boot) slot is missing; partial/single-slot service bundle only.".to_string());
    }

    let has_pit = slots.values().any(|s| s.contains_pit);
    let wipes_userdata = slots.values().any(|s| s.wipes_userdata);

    if wipes_userdata {
        warnings.push(
            "Selected CSC/PIT package will repartition and wipe user data on the target device."
                .to_string(),
        );
    }

    SamsungManifestValidation {
        valid: errors.is_empty() && !slots.is_empty(),
        model_hint,
        build_hint,
        wipes_userdata,
        has_pit,
        slots,
        errors,
        warnings,
    }
}

#[tauri::command]
pub fn samsung_parse_bundle_slots(
    directory_or_files: Vec<String>,
    verify_md5: bool,
) -> Result<SamsungManifestValidation, String> {
    let mut expanded_paths = Vec::new();
    for raw in directory_or_files {
        let p = PathBuf::from(&raw);
        if p.is_dir() {
            let entries =
                fs::read_dir(&p).map_err(|e| format!("Failed reading directory '{raw}': {e}"))?;
            for entry in entries.flatten() {
                expanded_paths.push(entry.path());
            }
        } else if p.is_file() {
            expanded_paths.push(p);
        } else {
            return Err(format!("Path does not exist: '{raw}'"));
        }
    }
    Ok(validate_samsung_bundle(&expanded_paths, verify_md5))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn build_tar_entry(name: &str, payload: &[u8]) -> Vec<u8> {
        let mut header = [0u8; 512];
        let name_bytes = name.as_bytes();
        let copy_len = name_bytes.len().min(100);
        header[..copy_len].copy_from_slice(&name_bytes[..copy_len]);
        header[100..107].copy_from_slice(b"0000644");
        let size_octal = format!("{:011o}\0", payload.len());
        header[124..136].copy_from_slice(size_octal.as_bytes());
        header[156] = b'0';
        header[257..263].copy_from_slice(b"ustar\0");
        header[263..265].copy_from_slice(b"00");
        header[148..156].copy_from_slice(b"        ");
        let chksum: u32 = header.iter().map(|&b| b as u32).sum();
        let chksum_str = format!("{:06o}\0 ", chksum);
        header[148..156].copy_from_slice(chksum_str.as_bytes());

        let mut out = Vec::with_capacity(512 + payload.len() + 1024);
        out.extend_from_slice(&header);
        out.extend_from_slice(payload);
        let rem = payload.len() % 512;
        if rem != 0 {
            out.extend(std::iter::repeat_n(0u8, 512 - rem));
        }
        out
    }

    fn write_tar_md5_fixture(
        dir: &Path,
        file_name: &str,
        entries: &[(&str, &[u8])],
        append_valid_md5: bool,
    ) -> PathBuf {
        let mut tar_bytes = Vec::new();
        for (name, data) in entries {
            tar_bytes.extend_from_slice(&build_tar_entry(name, data));
        }
        tar_bytes.extend(std::iter::repeat_n(0u8, 1024));

        let path = dir.join(file_name);
        let mut file = File::create(&path).expect("create fixture");
        file.write_all(&tar_bytes).expect("write tar payload");

        if append_valid_md5 {
            let mut hasher = Md5::new();
            hasher.update(&tar_bytes);
            let digest = format!("{:x}", hasher.finalize());
            let base_tar_name = file_name.trim_end_matches(".md5");
            let footer = format!("{digest}  {base_tar_name}\n");
            file.write_all(footer.as_bytes()).expect("write md5 footer");
        }
        path
    }

    fn temp_fixture_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("bobfw_samsung_test_{}_{}", label, std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("create temp test dir");
        dir
    }

    #[test]
    fn classifies_all_samsung_slot_prefixes() {
        assert_eq!(classify_samsung_slot("BL_S918U1UEU2BWK4.tar.md5"), Some(OdinSlot::Bl));
        assert_eq!(classify_samsung_slot("AP_S918U1UEU2BWK4.tar.md5"), Some(OdinSlot::Ap));
        assert_eq!(classify_samsung_slot("CP_S918U1UEU2BWK4.tar.md5"), Some(OdinSlot::Cp));
        assert_eq!(classify_samsung_slot("CSC_OMC_OYM_S918U1OYM2BWK4.tar.md5"), Some(OdinSlot::Csc));
        assert_eq!(classify_samsung_slot("HOME_CSC_OMC_OYM_S918U1OYM2BWK4.tar.md5"), Some(OdinSlot::HomeCsc));
        assert_eq!(classify_samsung_slot("DM3Q_EUR_OPENX.pit"), Some(OdinSlot::Pit));
        assert_eq!(classify_samsung_slot("README.txt"), None);
    }

    #[test]
    fn validates_complete_four_slot_home_csc_bundle_without_wipe() {
        let dir = temp_fixture_dir("valid_home_csc");
        let sparse_super = [0x3A, 0xFF, 0x26, 0xED, 0x01, 0x00, 0x00, 0x00];
        let lz4_boot = [0x04, 0x22, 0x4D, 0x18, 0x60, 0x40, 0x82, 0x00];

        let bl = write_tar_md5_fixture(&dir, "BL_S918U1UEU2BWK4.tar.md5", &[("sboot.bin.lz4", &lz4_boot)], true);
        let ap = write_tar_md5_fixture(
            &dir,
            "AP_S918U1UEU2BWK4.tar.md5",
            &[("boot.img.lz4", &lz4_boot), ("super.img", &sparse_super)],
            true,
        );
        let cp = write_tar_md5_fixture(&dir, "CP_S918U1UEU2BWK4.tar.md5", &[("modem.bin.lz4", &lz4_boot)], true);
        let home_csc = write_tar_md5_fixture(
            &dir,
            "HOME_CSC_S918U1OYM2BWK4.tar.md5",
            &[("optics.img.lz4", &lz4_boot), ("prism.img.lz4", &lz4_boot)],
            true,
        );

        let result = validate_samsung_bundle(&[bl, ap, cp, home_csc], true);
        assert!(result.valid, "Expected valid bundle, got errors: {:?}", result.errors);
        assert_eq!(result.model_hint.as_deref(), Some("S918U1"));
        assert_eq!(result.build_hint.as_deref(), Some("S918U1UEU2BWK4"));
        assert!(!result.wipes_userdata, "HOME_CSC bundle must not flag userdata wipe");
        assert!(!result.has_pit);
        assert_eq!(result.slots.len(), 4);

        let ap_pkg = result.slots.get(&OdinSlot::Ap).expect("AP slot present");
        assert!(ap_pkg.md5_verified);
        assert_eq!(ap_pkg.entries.len(), 2);
        assert!(ap_pkg.entries[0].is_lz4);
        assert!(ap_pkg.entries[1].is_sparse_ext4);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_bad_tar_header_and_missing_md5_footer() {
        let dir = temp_fixture_dir("malformed_header_and_footer");
        let missing = write_tar_md5_fixture(&dir, "AP_S918U1UEU2BWK4.tar.md5", &[("boot.img", b"sample")], false);
        assert!(inspect_samsung_slot_file(&missing, true).is_err());
        let plain = write_tar_md5_fixture(&dir, "AP_S918U1UEU2BWK4.tar", &[("boot.img", b"sample")], false);
        assert!(!inspect_samsung_slot_file(&plain, false).unwrap().md5_verified);
        let mut bytes = fs::read(&plain).unwrap();
        bytes[0] ^= 1;
        fs::write(&plain, bytes).unwrap();
        assert!(inspect_samsung_slot_file(&plain, false).unwrap_err().contains("checksum mismatch"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_corrupted_md5_footer() {
        let dir = temp_fixture_dir("bad_md5");
        let path = dir.join("CP_T227UUEU1AWA1.tar.md5");
        let mut tar_bytes = build_tar_entry("modem.bin", b"dummy-modem-bytes");
        tar_bytes.extend(std::iter::repeat_n(0u8, 1024));

        let mut file = File::create(&path).expect("create file");
        file.write_all(&tar_bytes).expect("write tar");
        file.write_all(b"00000000000000000000000000000000  CP_T227UUEU1AWA1.tar\n")
            .expect("write bogus md5");

        let result = validate_samsung_bundle(&[path], true);
        assert!(!result.valid);
        assert!(result.errors.iter().any(|e| e.contains("MD5 mismatch")));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_conflicting_csc_and_home_csc_in_same_bundle() {
        let dir = temp_fixture_dir("csc_conflict");
        let csc = write_tar_md5_fixture(
            &dir,
            "CSC_S918U1OYM2BWK4.tar.md5",
            &[("DM3Q.pit", &[0x76, 0x98, 0x34, 0x12, 0x00, 0x00, 0x00, 0x00])],
            true,
        );
        let home_csc = write_tar_md5_fixture(
            &dir,
            "HOME_CSC_S918U1OYM2BWK4.tar.md5",
            &[("cache.img", b"cache-data")],
            true,
        );

        let result = validate_samsung_bundle(&[csc, home_csc], true);
        assert!(!result.valid);
        assert!(result.errors.iter().any(|e| e.contains("Conflicting CSC packages")));
        assert!(result.has_pit);
        assert!(result.wipes_userdata);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_cross_model_firmware_mixing() {
        let dir = temp_fixture_dir("model_mismatch");
        let bl = write_tar_md5_fixture(&dir, "BL_S918U1UEU2BWK4.tar.md5", &[("sboot.bin", b"sboot")], true);
        let ap = write_tar_md5_fixture(&dir, "AP_G998BXXU5DVH3.tar.md5", &[("boot.img", b"boot")], true);

        let result = validate_samsung_bundle(&[bl, ap], true);
        assert!(!result.valid);
        assert!(result.errors.iter().any(|e| e.contains("Cross-model firmware mismatch")));

        let _ = fs::remove_dir_all(&dir);
    }
}
