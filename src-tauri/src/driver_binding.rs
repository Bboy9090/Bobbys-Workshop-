use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
#[cfg(target_os = "windows")]
use std::process::Command;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DriverBindingRecord {
    pub instance_id: String,
    pub friendly_name: String,
    pub status: String,
    pub class_name: String,
    pub service: Option<String>,
    pub driver_inf: Option<String>,
    pub hardware_ids: Vec<String>,
    pub vendor_id: Option<u16>,
    pub product_id: Option<u16>,
    pub expected_family: String,
    pub physical_device_key: String,
    pub interface_id: Option<String>,
    pub composite_sibling_count: usize,
    pub claim_hardware_id_verified: bool,
    pub claim_match_scope: String,
    pub binding_state: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DriverBindingSnapshot {
    pub schema: String,
    pub created_at_ms: u64,
    pub instance_id: String,
    pub physical_device_key: String,
    pub interface_id: Option<String>,
    pub hardware_ids: Vec<String>,
    pub expected_family: String,
    pub service: Option<String>,
    pub driver_inf: Option<String>,
    pub binding_state: String,
    pub fingerprint: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriverSnapshotResult {
    pub path: String,
    pub snapshot: DriverBindingSnapshot,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriverRollbackPlan {
    pub snapshot_path: String,
    pub exact_device_present: bool,
    pub hardware_identity_matches: bool,
    pub prior_inf_available: bool,
    pub snapshot_fingerprint_valid: bool,
    pub rollback_ready: bool,
    pub prior_inf: Option<String>,
    pub current_inf: Option<String>,
    pub blockers: Vec<String>,
    pub next_steps: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriverCleanupRecommendation {
    pub instance_id: String,
    pub inf_name: String,
    pub disposition: String,
    pub reason: String,
    pub current_claim: bool,
    pub exact_interface_match: bool,
    pub compatibility_score: u32,
    pub matched_hardware_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriverCleanupReport {
    pub instance_id: String,
    pub protected_current_inf: Option<String>,
    pub recommendations: Vec<DriverCleanupRecommendation>,
    pub safe_to_consider_cleanup: bool,
    pub summary: String,
    pub blockers: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriverClaimSample {
    pub sample: usize,
    pub present: bool,
    pub instance_id: Option<String>,
    pub service: Option<String>,
    pub driver_inf: Option<String>,
    pub binding_state: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriverClaimStabilityReport {
    pub requested_instance_id: String,
    pub samples: Vec<DriverClaimSample>,
    pub present_samples: usize,
    pub claim_changes: usize,
    pub disappearance_events: usize,
    pub stable: bool,
    pub summary: String,
    pub recommendations: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriverConflictPlan {
    pub instance_id: String,
    pub expected_family: String,
    pub current_inf: Option<String>,
    pub current_service: Option<String>,
    pub binding_state: String,
    pub composite_interface: Option<String>,
    pub sibling_count: usize,
    pub candidate_count: usize,
    pub exact_interface_candidate_count: usize,
    pub conflict_level: String,
    pub recommended_action: String,
    pub next_steps: Vec<String>,
    pub blockers: Vec<String>,
    pub evidence: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledDriverCandidate {
    pub instance_id: String,
    pub inf_name: String,
    pub inf_path: String,
    pub matched_hardware_ids: Vec<String>,
    pub exact_interface_match: bool,
    pub current_claim: bool,
    pub compatibility_score: u32,
    pub provider: Option<String>,
    pub driver_version: Option<String>,
    pub catalog_file: Option<String>,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriverInfInspection {
    pub instance_id: String,
    pub inf_path: String,
    pub device_hardware_ids: Vec<String>,
    pub inf_hardware_ids: Vec<String>,
    pub matched_hardware_ids: Vec<String>,
    pub compatible: bool,
    pub expected_family: String,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriverRelatchResult {
    pub instance_id: String,
    pub inf_path: String,
    pub snapshot_path: Option<String>,
    pub staged: bool,
    pub released: bool,
    pub rescanned: bool,
    pub verified_claim: bool,
    pub stability_verified: bool,
    pub stability_summary: String,
    pub observed_service: Option<String>,
    pub observed_inf: Option<String>,
    pub detail: String,
    pub evidence: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriverElevationStatus {
    pub required: bool,
    pub elevated: bool,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DriverReleaseResult {
    pub instance_id: String,
    pub released: bool,
    pub rescanned: bool,
    pub detail: String,
    pub evidence: Vec<String>,
}

fn snapshot_fingerprint(snapshot: &DriverBindingSnapshot) -> String {
    let mut hardware_ids = snapshot
        .hardware_ids
        .iter()
        .map(|value| normalize_hardware_id(value))
        .collect::<Vec<_>>();
    hardware_ids.sort();
    hardware_ids.dedup();

    let canonical = [
        snapshot.schema.as_str(),
        &snapshot.created_at_ms.to_string(),
        snapshot.instance_id.trim(),
        snapshot.physical_device_key.trim(),
        snapshot.interface_id.as_deref().unwrap_or(""),
        &hardware_ids.join("\n"),
        snapshot.expected_family.trim(),
        snapshot.service.as_deref().unwrap_or(""),
        snapshot.driver_inf.as_deref().unwrap_or(""),
        snapshot.binding_state.trim(),
    ]
    .join("\n");

    let mut hasher = Sha256::new();
    hasher.update(canonical.as_bytes());
    format!("{:x}", hasher.finalize())
}

fn now_ms() -> u64 {
    use std::time::{SystemTime, UNIX_EPOCH};
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn driver_snapshot_dir() -> std::path::PathBuf {
    dirs::home_dir()
        .unwrap_or_else(|| std::path::PathBuf::from("."))
        .join(".bobfwtools")
        .join("logs")
        .join("driver-snapshots")
}

fn composite_identity(instance_id: &str) -> (String, Option<String>) {
    let upper = instance_id.to_ascii_uppercase();
    if let Some(pos) = upper.find("&MI_") {
        let end = (pos + 6).min(upper.len());
        let interface_id = upper.get(pos + 1..end).map(ToString::to_string);
        let mut key = upper.clone();
        key.replace_range(pos..end, "");
        return (key, interface_id);
    }
    (upper, None)
}

fn interface_specific_ids(values: &[String]) -> Vec<String> {
    values
        .iter()
        .map(|value| normalize_hardware_id(value))
        .filter(|value| value.contains("&MI_"))
        .collect()
}

fn normalize_hardware_id(value: &str) -> String {
    value.trim().trim_matches('"').to_ascii_uppercase()
}

fn inf_metadata_value(text: &str, key: &str) -> Option<String> {
    for raw in text.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with(';') {
            continue;
        }
        let Some((left, right)) = line.split_once('=') else { continue; };
        if left.trim().eq_ignore_ascii_case(key) {
            let value = right.trim().trim_matches('"').trim();
            if !value.is_empty() {
                return Some(value.to_string());
            }
        }
    }
    None
}

fn extract_inf_hardware_ids(text: &str) -> Vec<String> {
    let mut ids = Vec::new();

    for raw in text.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with(';') {
            continue;
        }

        let upper = line.to_ascii_uppercase();
        let mut search_from = 0usize;

        while let Some(relative) = upper[search_from..].find("USB\\") {
            let start = search_from + relative;
            let remainder = &line[start..];
            let end = remainder
                .find(|ch: char| {
                    ch == ',' || ch == ';' || ch.is_whitespace() || ch == '"' || ch == ']'
                })
                .unwrap_or(remainder.len());

            let candidate = remainder[..end].trim();
            let normalized = normalize_hardware_id(candidate);
            if normalized.starts_with("USB\\VID_") || normalized.starts_with("USB\\CLASS_") {
                ids.push(normalized);
            }

            search_from = start + end.max(4);
            if search_from >= line.len() {
                break;
            }
        }
    }

    ids.sort();
    ids.dedup();
    ids
}

fn hardware_id_matches(device_id: &str, inf_id: &str) -> bool {
    let device = normalize_hardware_id(device_id);
    let inf = normalize_hardware_id(inf_id);
    device == inf || device.starts_with(&(inf.clone() + "&"))
}

fn parse_vid_pid(values: &[String]) -> (Option<u16>, Option<u16>) {
    let joined = values.join(" ").to_ascii_uppercase();
    fn extract(joined: &str, marker: &str) -> Option<u16> {
        let pos = joined.find(marker)?;
        let start = pos + marker.len();
        let value = joined.get(start..start + 4)?;
        u16::from_str_radix(value, 16).ok()
    }
    (extract(&joined, "VID_"), extract(&joined, "PID_"))
}

fn expected_family(vendor_id: Option<u16>, product_id: Option<u16>, text: &str) -> &'static str {
    let lower = text.to_ascii_lowercase();
    match (vendor_id, product_id) {
        (Some(0x05ac), Some(0x1227)) => "apple-dfu",
        (Some(0x05ac), Some(0x1281)) => "apple-recovery",
        (Some(0x05ac), Some(0x12a8)) => "apple-mobile-device",
        (Some(0x05ac), _) => "apple-usb",
        (Some(0x05c6), Some(0x9008)) => "qualcomm-qdloader-9008",
        (Some(0x0e8d), Some(0x0003 | 0x2000 | 0x2001)) => "mediatek-vcom-preloader",
        (Some(0x04e8), Some(0x6601)) => "samsung-download",
        (Some(0x04e8), Some(0x685d)) => "samsung-usb",
        (Some(0x18d1), Some(0xd00d)) => "android-fastboot",
        (Some(0x18d1), _) => "google-android",
        (Some(0x04e8), _) => "samsung-android",
        (Some(0x05c6), _) if lower.contains("qualcomm") => "qualcomm-usb",
        (Some(0x0e8d), _) => "mediatek-usb",
        _ => "generic-usb",
    }
}

#[cfg(target_os = "windows")]
fn current_inf_hardware_match(
    driver_inf: Option<&str>,
    hardware_ids: &[String],
) -> (bool, String) {
    let Some(inf_name) = driver_inf.map(str::trim).filter(|value| !value.is_empty()) else {
        return (false, "unavailable".to_string());
    };
    let windows_dir = std::env::var_os("WINDIR")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| std::path::PathBuf::from(r"C:\Windows"));
    let path = windows_dir.join("INF").join(inf_name);
    let Ok(text) = std::fs::read_to_string(&path) else {
        return (false, "inf-unreadable".to_string());
    };
    let inf_ids = extract_inf_hardware_ids(&text);
    if inf_ids.is_empty() {
        return (false, "no-usb-hardware-ids".to_string());
    }

    let device_specific = interface_specific_ids(hardware_ids);
    if !device_specific.is_empty() {
        for device_id in &device_specific {
            for inf_id in &inf_ids {
                let normalized_inf = normalize_hardware_id(inf_id);
                if normalized_inf.contains("&MI_") && hardware_id_matches(device_id, inf_id) {
                    return (true, "exact-interface".to_string());
                }
            }
        }
    }

    for device_id in hardware_ids {
        for inf_id in &inf_ids {
            if hardware_id_matches(device_id, inf_id) {
                return (true, "family-hardware-id".to_string());
            }
        }
    }

    (false, "no-match".to_string())
}

fn binding_assessment(expected: &str, service: Option<&str>, inf: Option<&str>, name: &str) -> (String, String) {
    let evidence = format!(
        "{} {} {}",
        service.unwrap_or_default(),
        inf.unwrap_or_default(),
        name
    )
    .to_ascii_lowercase();

    let matched = match expected {
        "qualcomm-qdloader-9008" | "qualcomm-usb" => {
            ["qcusb", "qcser", "qdloader", "qualcomm"].iter().any(|v| evidence.contains(v))
        }
        "mediatek-vcom-preloader" | "mediatek-usb" => {
            ["mediatek", "mtk", "vcom", "usbser"].iter().any(|v| evidence.contains(v))
        }
        "samsung-download" | "samsung-usb" | "samsung-android" => {
            ["samsung", "ssud", "ssudadb"].iter().any(|v| evidence.contains(v))
        }
        "google-android" => ["winusb", "android", "google"].iter().any(|v| evidence.contains(v)),
        _ => true,
    };

    if matched {
        (
            "matched".to_string(),
            format!("Current Windows claim appears compatible with expected family {expected}."),
        )
    } else {
        (
            "mismatch".to_string(),
            format!(
                "Windows currently claims this device with service/INF evidence that does not match expected family {expected}."
            ),
        )
    }
}

#[cfg(target_os = "windows")]
fn powershell_json(script: &str) -> Result<String, String> {
    let mut cmd = Command::new("powershell");
    cmd.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script]);
    cmd.creation_flags(0x08000000);
    let output = cmd.output().map_err(|e| format!("Failed to launch PowerShell: {e}"))?;
    if !output.status.success() {
        return Err(format!(
            "PowerShell driver query failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

#[cfg(target_os = "windows")]
#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct RawPnpRecord {
    instance_id: String,
    friendly_name: Option<String>,
    status: Option<String>,
    class_name: Option<String>,
    service: Option<String>,
    driver_inf: Option<String>,
    hardware_ids: Option<Vec<String>>,
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub fn driver_binding_scan() -> Result<Vec<DriverBindingRecord>, String> {
    let script = r#"
$ErrorActionPreference='Stop'
$items = Get-PnpDevice -PresentOnly | Where-Object {
  $_.InstanceId -like 'USB*' -or $_.InstanceId -like 'USBSTOR*'
} | ForEach-Object {
  $id=$_.InstanceId
  $service=(Get-PnpDeviceProperty -InstanceId $id -KeyName 'DEVPKEY_Device_Service' -ErrorAction SilentlyContinue).Data
  $inf=(Get-PnpDeviceProperty -InstanceId $id -KeyName 'DEVPKEY_Device_DriverInfPath' -ErrorAction SilentlyContinue).Data
  $hw=(Get-PnpDeviceProperty -InstanceId $id -KeyName 'DEVPKEY_Device_HardwareIds' -ErrorAction SilentlyContinue).Data
  [pscustomobject]@{
    InstanceId=$id
    FriendlyName=$(if ($_.FriendlyName) { $_.FriendlyName } elseif ($_.Name) { $_.Name } else { '' })
    Status=$_.Status
    ClassName=$_.Class
    Service=$service
    DriverInf=$inf
    HardwareIds=@($hw)
  }
}
@($items) | ConvertTo-Json -Depth 5 -Compress
"#;
    let raw = powershell_json(script)?;
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }
    let rows: Vec<RawPnpRecord> = serde_json::from_str(trimmed)
        .map_err(|e| format!("Failed to parse Windows PnP driver evidence: {e}"))?;

    let mut records = rows
        .into_iter()
        .filter_map(|row| {
            let hardware_ids = row.hardware_ids.unwrap_or_default();
            let (vendor_id, product_id) = parse_vid_pid(&hardware_ids);
            let friendly_name = row.friendly_name.unwrap_or_default();
            let expected = expected_family(vendor_id, product_id, &friendly_name).to_string();
            if expected == "generic-usb" {
                return None;
            }
            let (family_state, family_detail) = binding_assessment(
                &expected,
                row.service.as_deref(),
                row.driver_inf.as_deref(),
                &friendly_name,
            );
            let (claim_hardware_id_verified, claim_match_scope) =
                current_inf_hardware_match(row.driver_inf.as_deref(), &hardware_ids);
            let binding_state = if family_state == "matched" && claim_hardware_id_verified {
                "matched".to_string()
            } else {
                "mismatch".to_string()
            };
            let detail = if claim_hardware_id_verified && family_state == "matched" {
                format!(
                    "{family_detail} Current INF also advertises a compatible USB hardware ID ({claim_match_scope})."
                )
            } else if family_state == "matched" {
                format!(
                    "{family_detail} However, BobFWTools could not prove a matching hardware ID inside the currently bound INF ({claim_match_scope})."
                )
            } else {
                family_detail
            };
            let (physical_device_key, interface_id) = composite_identity(&row.instance_id);
            Some(DriverBindingRecord {
                instance_id: row.instance_id,
                friendly_name,
                status: row.status.unwrap_or_default(),
                class_name: row.class_name.unwrap_or_default(),
                service: row.service,
                driver_inf: row.driver_inf,
                hardware_ids,
                vendor_id,
                product_id,
                expected_family: expected,
                physical_device_key,
                interface_id,
                composite_sibling_count: 1,
                claim_hardware_id_verified,
                claim_match_scope,
                binding_state,
                detail,
            })
        })
        .collect::<Vec<_>>();

    let mut counts = std::collections::HashMap::<String, usize>::new();
    for record in &records {
        *counts.entry(record.physical_device_key.clone()).or_insert(0) += 1;
    }
    for record in &mut records {
        record.composite_sibling_count = *counts.get(&record.physical_device_key).unwrap_or(&1);
    }
    Ok(records)
}

#[cfg(not(target_os = "windows"))]
fn map_usb_record_to_host_driver_binding(device: &bootforgeusb::model::DeviceRecord) -> DriverBindingRecord {
    let friendly_name = device
        .product_name
        .clone()
        .or_else(|| device.manufacturer.clone())
        .unwrap_or_else(|| format!("USB {:04X}:{:04X}", device.vendor_id, device.product_id));
    let family = expected_family(Some(device.vendor_id), Some(device.product_id), &friendly_name).to_string();
    let host_service = if cfg!(target_os = "macos") {
        "IOUSBHostDevice"
    } else {
        "usb"
    };
    let detail = if cfg!(target_os = "macos") {
        format!(
            "Observed via macOS IOKit/libusb user-space transport (mode: {}). Windows INF driver binding is not required on macOS.",
            device.mode
        )
    } else {
        format!(
            "Observed via Linux sysfs/libusb transport (mode: {}). Verify udev rules if user-space transport open is denied.",
            device.mode
        )
    };
    DriverBindingRecord {
        instance_id: device.device_uid.clone(),
        friendly_name,
        status: "OK".to_string(),
        class_name: "USB".to_string(),
        service: Some(host_service.to_string()),
        driver_inf: None,
        hardware_ids: vec![format!("USB\\VID_{:04X}&PID_{:04X}", device.vendor_id, device.product_id)],
        vendor_id: Some(device.vendor_id),
        product_id: Some(device.product_id),
        expected_family: family,
        physical_device_key: device.device_uid.clone(),
        interface_id: None,
        composite_sibling_count: 1,
        claim_hardware_id_verified: false,
        claim_match_scope: "host-usb-observation".to_string(),
        binding_state: "host-usb-observed".to_string(),
        detail,
    }
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
pub fn driver_binding_scan() -> Result<Vec<DriverBindingRecord>, String> {
    let devices = bootforgeusb::scan().map_err(|e| format!("USB driver observation scan failed: {e}"))?;
    Ok(devices.iter().map(map_usb_record_to_host_driver_binding).collect())
}

#[cfg(target_os = "windows")]
fn is_process_elevated() -> Result<bool, String> {
    let script = r#"
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
$principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
"#;
    let raw = powershell_json(script)?;
    Ok(raw.trim().eq_ignore_ascii_case("true"))
}

#[cfg(target_os = "windows")]
fn require_elevation(action: &str) -> Result<(), String> {
    if is_process_elevated()? {
        Ok(())
    } else {
        Err(format!(
            "{action} requires Windows administrator elevation. Restart BobFWTools as Administrator, reconnect the device, and refresh Driver Claim Inspector before retrying."
        ))
    }
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub fn driver_binding_elevation_status() -> Result<DriverElevationStatus, String> {
    let elevated = is_process_elevated()?;
    Ok(DriverElevationStatus {
        required: true,
        elevated,
        detail: if elevated {
            "BobFWTools is running with Windows administrator rights required for PnP release/rescan and driver staging.".to_string()
        } else {
            "Driver inspection is available, but PnP mutation is blocked until BobFWTools is restarted as Administrator.".to_string()
        },
    })
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
pub fn driver_binding_elevation_status() -> Result<DriverElevationStatus, String> {
    Ok(DriverElevationStatus {
        required: false,
        elevated: true,
        detail: "Windows administrator elevation is not applicable on this platform.".to_string(),
    })
}

#[cfg(target_os = "windows")]
fn pnputil(args: &[&str], action: &str) -> Result<String, String> {
    let mut cmd = Command::new("pnputil");
    cmd.args(args);
    cmd.creation_flags(0x08000000);
    let output = cmd.output().map_err(|e| format!("Failed to launch pnputil for {action}: {e}"))?;
    let combined = format!(
        "{}{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
    if !output.status.success() {
        return Err(format!("{action} failed: {}", combined.trim()));
    }
    Ok(combined.trim().to_string())
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub fn driver_binding_snapshot(instance_id: String) -> Result<DriverSnapshotResult, String> {
    let instance_id = instance_id.trim().to_string();
    let bindings = driver_binding_scan()?;
    let record = bindings
        .iter()
        .find(|item| item.instance_id.eq_ignore_ascii_case(&instance_id))
        .ok_or_else(|| "Exact Windows USB instance is no longer present; refresh before snapshotting its claim.".to_string())?
        .clone();

    let mut snapshot = DriverBindingSnapshot {
        schema: "com.bobbyblanco.bobfwtools.driver-binding-snapshot.v2".to_string(),
        created_at_ms: now_ms(),
        instance_id: record.instance_id.clone(),
        physical_device_key: record.physical_device_key.clone(),
        interface_id: record.interface_id.clone(),
        hardware_ids: record.hardware_ids.clone(),
        expected_family: record.expected_family.clone(),
        service: record.service.clone(),
        driver_inf: record.driver_inf.clone(),
        binding_state: record.binding_state.clone(),
        fingerprint: String::new(),
    };
    snapshot.fingerprint = snapshot_fingerprint(&snapshot);

    let dir = driver_snapshot_dir();
    std::fs::create_dir_all(&dir)
        .map_err(|e| format!("Failed to create driver snapshot directory {}: {e}", dir.display()))?;
    let safe_interface = snapshot.interface_id.clone().unwrap_or_else(|| "single".to_string()).replace(|ch: char| !ch.is_ascii_alphanumeric(), "_");
    let path = dir.join(format!("driver-{}-{}.json", snapshot.created_at_ms, safe_interface));
    let bytes = serde_json::to_vec_pretty(&snapshot)
        .map_err(|e| format!("Failed to serialize driver snapshot: {e}"))?;
    std::fs::write(&path, bytes)
        .map_err(|e| format!("Failed to write driver snapshot {}: {e}", path.display()))?;

    let _ = crate::audit::record(
        "driver-binding",
        "snapshot",
        "read-only",
        "completed",
        Some(instance_id),
        "Captured exact Windows driver claim before mutation.",
        vec![
            format!("snapshot:{}", path.display()),
            format!("inf:{}", snapshot.driver_inf.as_deref().unwrap_or("<unavailable>")),
            format!("service:{}", snapshot.service.as_deref().unwrap_or("<unavailable>")),
            format!("fingerprint:{}", snapshot.fingerprint),
        ],
    );

    Ok(DriverSnapshotResult {
        path: path.display().to_string(),
        snapshot,
    })
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
pub fn driver_binding_snapshot(_instance_id: String) -> Result<DriverSnapshotResult, String> {
    Err("Driver claim snapshots are Windows-only.".to_string())
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub fn driver_binding_rollback_plan(snapshot_path: String) -> Result<DriverRollbackPlan, String> {
    let path = std::path::PathBuf::from(snapshot_path.trim());
    if !path.is_file() {
        return Err("Driver rollback plan requires an existing BobFWTools snapshot file.".to_string());
    }
    let canonical_dir = std::fs::canonicalize(driver_snapshot_dir())
        .map_err(|e| format!("Failed to resolve driver snapshot directory: {e}"))?;
    let canonical_path = std::fs::canonicalize(&path)
        .map_err(|e| format!("Failed to resolve driver snapshot path {}: {e}", path.display()))?;
    if !canonical_path.starts_with(&canonical_dir) {
        return Err("Rollback snapshots must come from BobFWTools managed driver-snapshots storage.".to_string());
    }

    let snapshot: DriverBindingSnapshot = serde_json::from_slice(
        &std::fs::read(&canonical_path)
            .map_err(|e| format!("Failed to read driver snapshot {}: {e}", canonical_path.display()))?
    ).map_err(|e| format!("Failed to parse driver snapshot: {e}"))?;

    if snapshot.schema != "com.bobbyblanco.bobfwtools.driver-binding-snapshot.v2" {
        return Err("Unsupported driver binding snapshot schema; create a fresh BobFWTools driver snapshot.".to_string());
    }
    let expected_fingerprint = snapshot_fingerprint(&snapshot);
    let snapshot_fingerprint_valid = snapshot.fingerprint == expected_fingerprint;
    if !snapshot_fingerprint_valid {
        return Err("Driver rollback snapshot fingerprint mismatch; the receipt may have been edited or corrupted.".to_string());
    }

    let current = driver_binding_scan()?;
    let original_specific = interface_specific_ids(&snapshot.hardware_ids);
    let found = current.iter().find(|candidate| {
        if !original_specific.is_empty() {
            let candidate_specific = interface_specific_ids(&candidate.hardware_ids);
            candidate_specific.iter().any(|candidate_id| original_specific.iter().any(|original_id| candidate_id == original_id))
        } else {
            candidate.hardware_ids.iter().any(|candidate_id| {
                snapshot.hardware_ids.iter().any(|original_id| normalize_hardware_id(candidate_id) == normalize_hardware_id(original_id))
            })
        }
    });

    let exact_device_present = found.is_some();
    let hardware_identity_matches = found.map(|record| {
        if !original_specific.is_empty() {
            !interface_specific_ids(&record.hardware_ids).iter().all(|id| !original_specific.contains(id))
        } else {
            true
        }
    }).unwrap_or(false);

    let prior_inf_path = snapshot.driver_inf.as_ref().map(|name| {
        let windows_dir = std::env::var_os("WINDIR")
            .map(std::path::PathBuf::from)
            .unwrap_or_else(|| std::path::PathBuf::from(r"C:\Windows"));
        windows_dir.join("INF").join(name)
    });
    let prior_inf_available = prior_inf_path.as_ref().map(|p| p.is_file()).unwrap_or(false);

    let mut blockers = Vec::new();
    if !exact_device_present {
        blockers.push("The snapshotted exact USB interface is not currently present.".to_string());
    }
    if !hardware_identity_matches {
        blockers.push("Current interface hardware identity does not match the snapshot.".to_string());
    }
    if snapshot.driver_inf.is_none() {
        blockers.push("Snapshot did not contain a prior INF claim.".to_string());
    } else if !prior_inf_available {
        blockers.push("The prior INF from the snapshot is no longer available in the Windows INF store.".to_string());
    }

    let rollback_ready = blockers.is_empty();
    let mut next_steps = Vec::new();
    if rollback_ready {
        next_steps.push("Inspect the prior INF against the exact present device hardware IDs.".to_string());
        next_steps.push("Require HARDWARE-ID MATCH VERIFIED before using the standard Stage + relatch exact device workflow.".to_string());
        next_steps.push("Require DRIVER CLAIM VERIFIED after relatch before resuming service operations.".to_string());
    } else {
        next_steps.push("Resolve every blocker before attempting rollback.".to_string());
    }

    Ok(DriverRollbackPlan {
        snapshot_path: canonical_path.display().to_string(),
        exact_device_present,
        hardware_identity_matches,
        prior_inf_available,
        snapshot_fingerprint_valid,
        rollback_ready,
        prior_inf: snapshot.driver_inf,
        current_inf: found.and_then(|record| record.driver_inf.clone()),
        blockers,
        next_steps,
    })
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
pub fn driver_binding_rollback_plan(_snapshot_path: String) -> Result<DriverRollbackPlan, String> {
    Err("Driver rollback planning is Windows-only.".to_string())
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub fn driver_binding_cleanup_report(instance_id: String) -> Result<DriverCleanupReport, String> {
    let instance_id = instance_id.trim().to_string();
    let bindings = driver_binding_scan()?;
    let record = bindings
        .iter()
        .find(|item| item.instance_id.eq_ignore_ascii_case(&instance_id))
        .ok_or_else(|| "Exact Windows USB instance is no longer present; refresh before building a cleanup report.".to_string())?
        .clone();
    let candidates = driver_binding_candidates(instance_id.clone())?;

    let mut blockers = Vec::new();
    if record.binding_state != "matched" {
        blockers.push("Current driver claim is not verified as compatible; do not clean up packages until a correct claim is established.".to_string());
    }
    let exact_count = candidates.iter().filter(|item| item.exact_interface_match).count();
    if exact_count == 0 && record.composite_sibling_count > 1 {
        blockers.push("No exact MI_xx candidate is proven for this composite interface.".to_string());
    }

    let recommendations = candidates
        .iter()
        .map(|candidate| {
            let (disposition, reason) = if candidate.current_claim {
                (
                    "keep-protected".to_string(),
                    "This INF currently owns the exact interface. BobFWTools will never recommend deleting the active claim automatically.".to_string(),
                )
            } else if candidate.exact_interface_match && candidate.compatibility_score >= 100 {
                (
                    "review-competing-exact".to_string(),
                    "This installed INF also advertises the exact interface hardware ID. Review provider/version/source before considering removal.".to_string(),
                )
            } else if candidate.exact_interface_match {
                (
                    "review".to_string(),
                    "This INF has exact-interface evidence but is not the current claim.".to_string(),
                )
            } else {
                (
                    "candidate-for-cleanup-review".to_string(),
                    "This INF only provides a family-level match for this device and is not the current claim. It may be redundant, but removal must be deliberate and separately confirmed.".to_string(),
                )
            };

            DriverCleanupRecommendation {
                instance_id: instance_id.clone(),
                inf_name: candidate.inf_name.clone(),
                disposition,
                reason,
                current_claim: candidate.current_claim,
                exact_interface_match: candidate.exact_interface_match,
                compatibility_score: candidate.compatibility_score,
                matched_hardware_ids: candidate.matched_hardware_ids.clone(),
            }
        })
        .collect::<Vec<_>>();

    let safe_to_consider_cleanup = blockers.is_empty()
        && recommendations.iter().any(|item| item.disposition == "candidate-for-cleanup-review");

    Ok(DriverCleanupReport {
        instance_id,
        protected_current_inf: record.driver_inf,
        recommendations,
        safe_to_consider_cleanup,
        summary: if safe_to_consider_cleanup {
            "Current driver claim is protected and at least one non-current family-level INF can be reviewed as a possible redundant package.".to_string()
        } else {
            "No automatic cleanup is recommended. Resolve blockers or review competing exact-interface candidates first.".to_string()
        },
        blockers,
    })
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
pub fn driver_binding_cleanup_report(_instance_id: String) -> Result<DriverCleanupReport, String> {
    Err("Driver cleanup recommendations are Windows-only.".to_string())
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub fn driver_binding_stability_test(instance_id: String) -> Result<DriverClaimStabilityReport, String> {
    let requested_instance_id = instance_id.trim().to_string();
    if requested_instance_id.is_empty() || !requested_instance_id.to_ascii_uppercase().starts_with("USB") {
        return Err("Driver claim stability test requires an exact USB instance ID.".to_string());
    }

    let initial = driver_binding_scan()?;
    let original = initial
        .iter()
        .find(|item| item.instance_id.eq_ignore_ascii_case(&requested_instance_id))
        .cloned()
        .ok_or_else(|| "Exact Windows USB instance is not present; refresh before running the claim stability test.".to_string())?;

    let original_specific = interface_specific_ids(&original.hardware_ids);
    let original_ids = original.hardware_ids.clone();
    let mut samples = Vec::new();

    for sample in 1..=6 {
        let current = driver_binding_scan().unwrap_or_default();
        let found = current.iter().find(|candidate| {
            if !original_specific.is_empty() {
                let candidate_specific = interface_specific_ids(&candidate.hardware_ids);
                candidate_specific.iter().any(|candidate_id| {
                    original_specific.iter().any(|original_id| candidate_id == original_id)
                })
            } else {
                candidate.hardware_ids.iter().any(|candidate_id| {
                    original_ids.iter().any(|original_id| {
                        normalize_hardware_id(candidate_id) == normalize_hardware_id(original_id)
                    })
                })
            }
        });

        samples.push(DriverClaimSample {
            sample,
            present: found.is_some(),
            instance_id: found.map(|item| item.instance_id.clone()),
            service: found.and_then(|item| item.service.clone()),
            driver_inf: found.and_then(|item| item.driver_inf.clone()),
            binding_state: found.map(|item| item.binding_state.clone()),
        });

        if sample < 6 {
            std::thread::sleep(std::time::Duration::from_millis(650));
        }
    }

    let present_samples = samples.iter().filter(|sample| sample.present).count();
    let disappearance_events = samples.windows(2).filter(|pair| pair[0].present != pair[1].present).count();
    let claim_changes = samples
        .windows(2)
        .filter(|pair| {
            pair[0].service != pair[1].service
                || pair[0].driver_inf != pair[1].driver_inf
                || pair[0].binding_state != pair[1].binding_state
        })
        .count();

    let stable = present_samples == samples.len() && disappearance_events == 0 && claim_changes == 0;
    let mut recommendations = Vec::new();
    if stable {
        recommendations.push("Driver claim stayed stable across all samples. Continue with the matching service workflow.".to_string());
    } else {
        if disappearance_events > 0 {
            recommendations.push("The exact interface disappeared/reappeared during sampling. Check cable/port stability and mode transitions before changing drivers.".to_string());
        }
        if claim_changes > 0 {
            recommendations.push("The Windows service/INF claim changed during sampling. Build a driver conflict resolution plan and inspect installed candidates.".to_string());
        }
        recommendations.push("Do not start firmware writes while the exact interface claim is unstable.".to_string());
    }

    let summary = if stable {
        "Exact Windows USB interface kept the same driver claim across all stability samples.".to_string()
    } else {
        format!(
            "Driver claim instability detected: {claim_changes} claim change(s), {disappearance_events} presence transition(s), {present_samples}/{} samples present.",
            samples.len()
        )
    };

    let evidence = samples.iter().map(|sample| {
        format!(
            "sample={} present={} instance={} service={} inf={} state={}",
            sample.sample,
            sample.present,
            sample.instance_id.as_deref().unwrap_or("<absent>"),
            sample.service.as_deref().unwrap_or("<none>"),
            sample.driver_inf.as_deref().unwrap_or("<none>"),
            sample.binding_state.as_deref().unwrap_or("<none>")
        )
    }).collect::<Vec<_>>();
    let _ = crate::audit::record(
        "driver-binding",
        "claim-stability-test",
        "read-only",
        if stable { "stable" } else { "unstable" },
        Some(requested_instance_id.clone()),
        summary.clone(),
        evidence,
    );

    Ok(DriverClaimStabilityReport {
        requested_instance_id,
        samples,
        present_samples,
        claim_changes,
        disappearance_events,
        stable,
        summary,
        recommendations,
    })
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
pub fn driver_binding_stability_test(_instance_id: String) -> Result<DriverClaimStabilityReport, String> {
    Err("Driver claim stability testing is Windows-only.".to_string())
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub fn driver_binding_conflict_plan(instance_id: String) -> Result<DriverConflictPlan, String> {
    let instance_id = instance_id.trim().to_string();
    let bindings = driver_binding_scan()?;
    let record = bindings
        .iter()
        .find(|item| item.instance_id.eq_ignore_ascii_case(&instance_id))
        .ok_or_else(|| "Exact Windows USB instance is no longer present; refresh before building a conflict plan.".to_string())?
        .clone();

    let candidates = driver_binding_candidates(instance_id.clone())?;
    let exact_interface_candidate_count = candidates.iter().filter(|item| item.exact_interface_match).count();
    let candidate_count = candidates.len();

    let mut blockers = Vec::new();
    let mut next_steps = Vec::new();
    let conflict_level;
    let recommended_action;

    if record.binding_state == "matched" && candidate_count <= 1 {
        conflict_level = "none".to_string();
        recommended_action = "Keep current driver claim".to_string();
        next_steps.push("No relatch is needed. Continue with the matching device workflow.".to_string());
    } else if record.binding_state != "matched" && exact_interface_candidate_count == 1 {
        conflict_level = "actionable-mismatch".to_string();
        recommended_action = "Inspect the single exact-interface candidate, then use verified relatch".to_string();
        next_steps.push("Open the exact-interface candidate and confirm its hardware-ID evidence.".to_string());
        next_steps.push("Run Inspect compatible INF for that package.".to_string());
        next_steps.push("If BobFWTools reports HARDWARE-ID MATCH VERIFIED, use Stage + relatch exact device.".to_string());
        next_steps.push("Require DRIVER CLAIM VERIFIED before continuing to VCOM/QDLoader/Download workflows.".to_string());
    } else if record.binding_state != "matched" && exact_interface_candidate_count == 0 && candidate_count > 0 {
        conflict_level = "ambiguous-family-only".to_string();
        recommended_action = "Do not relatch yet; only family-level candidates are installed".to_string();
        blockers.push("No installed INF proves an exact MI_xx interface match for this device.".to_string());
        next_steps.push("Install or select the OEM/chipset driver package intended for this exact interface.".to_string());
        next_steps.push("Re-run installed candidate scan and require an exact-interface match when the device is composite.".to_string());
    } else if exact_interface_candidate_count > 1 {
        conflict_level = "multiple-exact-candidates".to_string();
        recommended_action = "Review competing exact-interface candidates before changing the claim".to_string();
        blockers.push("Multiple installed INF packages advertise the same exact interface hardware ID.".to_string());
        next_steps.push("Compare the candidate INF names, provider/version evidence, and intended OEM/chipset source.".to_string());
        next_steps.push("Do not delete driver packages automatically. Select the known-good OEM/service package and inspect it first.".to_string());
    } else if candidate_count > 1 {
        conflict_level = "multiple-family-candidates".to_string();
        recommended_action = "Review installed candidate conflict before relatch".to_string();
        blockers.push("Multiple compatible family-level driver packages are installed.".to_string());
        next_steps.push("Prefer an exact interface hardware-ID match over a generic VID/PID family match.".to_string());
        next_steps.push("Use verified relatch only after selecting a compatible INF deliberately.".to_string());
    } else {
        conflict_level = "missing-compatible-driver".to_string();
        recommended_action = "Install the correct OEM/chipset driver package".to_string();
        blockers.push("No installed OEM INF package advertises a compatible hardware ID for this exact device.".to_string());
        next_steps.push("Install the legitimate Samsung, Qualcomm, MediaTek, Google, or OEM driver intended for this mode.".to_string());
        next_steps.push("Reconnect or re-enumerate the device, then rebuild this conflict plan.".to_string());
    }

    let mut evidence = vec![
        format!("expected-family:{}", record.expected_family),
        format!("binding-state:{}", record.binding_state),
        format!("candidate-count:{candidate_count}"),
        format!("exact-interface-candidate-count:{exact_interface_candidate_count}"),
        format!("current-inf:{}", record.driver_inf.as_deref().unwrap_or("<unavailable>")),
        format!("current-service:{}", record.service.as_deref().unwrap_or("<unavailable>")),
    ];
    for candidate in candidates.iter().take(10) {
        evidence.push(format!(
            "candidate:{} score={} exact-interface={} current={} provider={} driverver={}",
            candidate.inf_name,
            candidate.compatibility_score,
            candidate.exact_interface_match,
            candidate.current_claim,
            candidate.provider.as_deref().unwrap_or("<unavailable>"),
            candidate.driver_version.as_deref().unwrap_or("<unavailable>")
        ));
    }

    Ok(DriverConflictPlan {
        instance_id,
        expected_family: record.expected_family,
        current_inf: record.driver_inf,
        current_service: record.service,
        binding_state: record.binding_state,
        composite_interface: record.interface_id,
        sibling_count: record.composite_sibling_count,
        candidate_count,
        exact_interface_candidate_count,
        conflict_level,
        recommended_action,
        next_steps,
        blockers,
        evidence,
    })
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
pub fn driver_binding_conflict_plan(_instance_id: String) -> Result<DriverConflictPlan, String> {
    Err("Driver conflict planning is Windows-only.".to_string())
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub fn driver_binding_candidates(instance_id: String) -> Result<Vec<InstalledDriverCandidate>, String> {
    let instance_id = instance_id.trim().to_string();
    if instance_id.is_empty() || !instance_id.to_ascii_uppercase().starts_with("USB") {
        return Err("Driver candidate scan requires an exact present USB device instance ID.".to_string());
    }

    let current = driver_binding_scan()?;
    let record = current
        .iter()
        .find(|item| item.instance_id.eq_ignore_ascii_case(&instance_id))
        .ok_or_else(|| "Exact Windows USB instance is no longer present; refresh before scanning installed candidates.".to_string())?;

    let windows_dir = std::env::var_os("WINDIR")
        .map(std::path::PathBuf::from)
        .unwrap_or_else(|| std::path::PathBuf::from(r"C:\Windows"));
    let inf_dir = windows_dir.join("INF");
    let entries = std::fs::read_dir(&inf_dir)
        .map_err(|e| format!("Failed to enumerate Windows INF directory {}: {e}", inf_dir.display()))?;

    let original_specific = interface_specific_ids(&record.hardware_ids);
    let mut candidates = Vec::new();

    for entry in entries.flatten() {
        let path = entry.path();
        let Some(name) = path.file_name().and_then(|v| v.to_str()) else { continue; };
        if !name.to_ascii_lowercase().starts_with("oem") || !name.to_ascii_lowercase().ends_with(".inf") {
            continue;
        }
        let Ok(text) = std::fs::read_to_string(&path) else { continue; };
        let inf_ids = extract_inf_hardware_ids(&text);
        if inf_ids.is_empty() {
            continue;
        }

        let mut matches = Vec::new();
        let mut exact_interface_match = false;
        for device_id in &record.hardware_ids {
            for inf_id in &inf_ids {
                if hardware_id_matches(device_id, inf_id) {
                    let normalized_device = normalize_hardware_id(device_id);
                    let normalized_inf = normalize_hardware_id(inf_id);
                    if normalized_inf.contains("&MI_")
                        && original_specific.iter().any(|id| id == &normalized_device)
                    {
                        exact_interface_match = true;
                    }
                    matches.push(format!("{normalized_device} <= {normalized_inf}"));
                }
            }
        }
        matches.sort();
        matches.dedup();
        if matches.is_empty() {
            continue;
        }

        let current_claim = record
            .driver_inf
            .as_deref()
            .map(|value| value.eq_ignore_ascii_case(name))
            .unwrap_or(false);
        let compatibility_score = if exact_interface_match {
            100
        } else if matches.iter().any(|m| m.contains("&REV_")) {
            90
        } else {
            70
        } + if current_claim { 5 } else { 0 };

        candidates.push(InstalledDriverCandidate {
            instance_id: instance_id.clone(),
            inf_name: name.to_string(),
            inf_path: path.display().to_string(),
            matched_hardware_ids: matches,
            exact_interface_match,
            current_claim,
            compatibility_score,
            provider: inf_metadata_value(&text, "Provider"),
            driver_version: inf_metadata_value(&text, "DriverVer"),
            catalog_file: inf_metadata_value(&text, "CatalogFile"),
            detail: if exact_interface_match {
                "Installed INF advertises this exact composite USB interface hardware ID.".to_string()
            } else {
                "Installed INF advertises a compatible USB hardware ID for this device family, but not an interface-specific MI_xx match.".to_string()
            },
        });
    }

    candidates.sort_by(|a, b| {
        b.compatibility_score
            .cmp(&a.compatibility_score)
            .then_with(|| a.inf_name.cmp(&b.inf_name))
    });

    Ok(candidates)
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
pub fn driver_binding_candidates(_instance_id: String) -> Result<Vec<InstalledDriverCandidate>, String> {
    Ok(Vec::new())
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub fn driver_binding_inspect_inf(instance_id: String, inf_path: String) -> Result<DriverInfInspection, String> {
    let instance_id = instance_id.trim().to_string();
    let inf_path = inf_path.trim().to_string();
    if instance_id.is_empty() || !instance_id.to_ascii_uppercase().starts_with("USB") {
        return Err("INF inspection requires an exact present USB device instance ID.".to_string());
    }
    let path = std::path::PathBuf::from(&inf_path);
    if !path.is_file() || path.extension().and_then(|v| v.to_str()).map(|v| !v.eq_ignore_ascii_case("inf")).unwrap_or(true) {
        return Err("Select a readable Windows .inf driver package file.".to_string());
    }

    let current = driver_binding_scan()?;
    let record = current
        .iter()
        .find(|item| item.instance_id.eq_ignore_ascii_case(&instance_id))
        .ok_or_else(|| "Exact Windows USB instance is no longer present; refresh before inspecting a driver.".to_string())?;

    let text = std::fs::read_to_string(&path)
        .map_err(|e| format!("Failed to read selected INF {}: {e}", path.display()))?;
    let inf_hardware_ids = extract_inf_hardware_ids(&text);
    if inf_hardware_ids.is_empty() {
        return Err("Selected INF does not expose USB hardware IDs that BobFWTools can verify.".to_string());
    }

    let mut matched = Vec::new();
    for device_id in &record.hardware_ids {
        for inf_id in &inf_hardware_ids {
            if hardware_id_matches(device_id, inf_id) {
                matched.push(format!("{} <= {}", normalize_hardware_id(device_id), normalize_hardware_id(inf_id)));
            }
        }
    }
    matched.sort();
    matched.dedup();
    let compatible = !matched.is_empty();
    let _ = crate::audit::record(
        "driver-binding",
        "inspect-inf",
        "read-only",
        if compatible { "compatible" } else { "blocked" },
        Some(instance_id.clone()),
        if compatible {
            "Selected INF advertised a hardware ID compatible with the exact present USB device."
        } else {
            "Selected INF did not advertise a hardware ID compatible with the exact present USB device."
        },
        matched.clone(),
    );

    Ok(DriverInfInspection {
        instance_id,
        inf_path: path.display().to_string(),
        device_hardware_ids: record.hardware_ids.clone(),
        inf_hardware_ids,
        matched_hardware_ids: matched.clone(),
        compatible,
        expected_family: record.expected_family.clone(),
        detail: if compatible {
            format!(
                "The selected INF advertises at least one hardware ID compatible with this exact present device. {} verified match(es).",
                matched.len()
            )
        } else {
            "The selected INF does not advertise a compatible hardware ID for this exact device. Relatch is blocked.".to_string()
        },
    })
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
pub fn driver_binding_inspect_inf(_instance_id: String, _inf_path: String) -> Result<DriverInfInspection, String> {
    Err("INF inspection is Windows-only.".to_string())
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub fn driver_binding_stage_and_relatch(
    instance_id: String,
    inf_path: String,
) -> Result<DriverRelatchResult, String> {
    require_elevation("Verified driver staging and relatch")?;
    let inspection = driver_binding_inspect_inf(instance_id.clone(), inf_path.clone())?;
    if !inspection.compatible {
        return Err("Driver relatch blocked: selected INF hardware IDs do not match the exact device.".to_string());
    }

    let before = driver_binding_scan()?;
    let original = before
        .iter()
        .find(|item| item.instance_id.eq_ignore_ascii_case(&instance_id))
        .cloned()
        .ok_or_else(|| "Exact Windows USB instance disappeared before relatch.".to_string())?;

    let snapshot = driver_binding_snapshot(instance_id.clone())
        .map_err(|e| format!("Relatch blocked because pre-change driver snapshot could not be captured: {e}"))?;

    let _ = crate::audit::record(
        "driver-binding",
        "stage-relatch",
        "elevated",
        "started",
        Some(instance_id.clone()),
        "Beginning hardware-ID-verified driver staging and exact-device relatch.",
        inspection.matched_hardware_ids.clone(),
    );

    let staged = pnputil(&["/add-driver", &inspection.inf_path], "pnputil /add-driver")?;
    let remove = pnputil(&["/remove-device", &original.instance_id], "pnputil /remove-device")?;
    let scan = pnputil(&["/scan-devices"], "pnputil /scan-devices")?;

    std::thread::sleep(std::time::Duration::from_millis(1200));
    let after = driver_binding_scan().unwrap_or_default();
    let original_interface_ids = interface_specific_ids(&original.hardware_ids);
    let rebound = if !original_interface_ids.is_empty() {
        after.iter().find(|candidate| {
            let candidate_specific = interface_specific_ids(&candidate.hardware_ids);
            candidate_specific.iter().any(|candidate_id| {
                original_interface_ids.iter().any(|original_id| candidate_id == original_id)
            })
        })
    } else {
        after.iter().find(|candidate| {
            candidate.hardware_ids.iter().any(|candidate_id| {
                original.hardware_ids.iter().any(|original_id| {
                    let a = normalize_hardware_id(candidate_id);
                    let b = normalize_hardware_id(original_id);
                    a == b
                })
            })
        })
    };

    let claim_matched_once = rebound
        .map(|record| record.binding_state == "matched")
        .unwrap_or(false);

    let (stability_verified, stability_summary) = if let Some(record) = rebound {
        match driver_binding_stability_test(record.instance_id.clone()) {
            Ok(report) => (report.stable, report.summary),
            Err(error) => (false, format!("Post-relatch claim stability test failed: {error}")),
        }
    } else {
        (false, "Post-relatch exact interface was not observed for stability verification.".to_string())
    };
    let verified_claim = claim_matched_once && stability_verified;

    let observed_service = rebound.and_then(|record| record.service.clone());
    let observed_inf = rebound.and_then(|record| record.driver_inf.clone());
    let mut evidence = vec![staged, remove, scan];
    evidence.push(format!("claim-matched-once:{claim_matched_once}"));
    evidence.push(format!("stability-verified:{stability_verified}"));
    evidence.push(format!("verified-claim:{verified_claim}"));
    evidence.push(format!("observed-service:{}", observed_service.as_deref().unwrap_or("<unavailable>")));
    evidence.push(format!("observed-inf:{}", observed_inf.as_deref().unwrap_or("<unavailable>")));

    if let Err(error) = crate::audit::record(
        "driver-binding",
        "stage-relatch",
        "elevated",
        if verified_claim { "verified" } else { "completed-unverified" },
        Some(instance_id.clone()),
        if verified_claim {
            "Compatible INF staged and exact device re-enumerated with a verified compatible driver-family claim."
        } else {
            "Compatible INF staged and exact device re-enumerated, but the resulting driver-family claim is not yet verified."
        },
        evidence.clone(),
    ) {
        evidence.push(format!("audit-write-failed:{error}"));
    }

    Ok(DriverRelatchResult {
        instance_id,
        inf_path: inspection.inf_path,
        snapshot_path: Some(snapshot.path.clone()),
        staged: true,
        released: true,
        rescanned: true,
        verified_claim,
        stability_verified,
        stability_summary,
        observed_service,
        observed_inf,
        detail: if verified_claim {
            "Compatible INF was staged, the exact device node was released, Windows re-enumerated it, and BobFWTools verified a compatible driver-family claim that remained stable across the post-relatch sample window.".to_string()
        } else {
            "Compatible INF was staged and the exact device node was re-enumerated, but BobFWTools has not yet verified that the expected driver family claimed it. Refresh driver claims before continuing.".to_string()
        },
        evidence,
    })
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
pub fn driver_binding_stage_and_relatch(
    _instance_id: String,
    _inf_path: String,
) -> Result<DriverRelatchResult, String> {
    Err("Driver staging and relatch is Windows-only.".to_string())
}

#[cfg(target_os = "windows")]
#[tauri::command]
pub fn driver_binding_release_and_rescan(instance_id: String) -> Result<DriverReleaseResult, String> {
    require_elevation("Exact-device release and rescan")?;
    let instance_id = instance_id.trim().to_string();
    if instance_id.is_empty() || !instance_id.to_ascii_uppercase().starts_with("USB") {
        return Err("Driver release requires an exact present USB device instance ID.".to_string());
    }

    let current = driver_binding_scan()?;
    let record = current
        .iter()
        .find(|item| item.instance_id.eq_ignore_ascii_case(&instance_id))
        .ok_or_else(|| "Exact Windows USB instance is no longer present; refresh before releasing it.".to_string())?;

    let _ = crate::audit::record(
        "driver-binding",
        "release-rescan",
        "elevated",
        "started",
        Some(instance_id.clone()),
        "Releasing the exact Windows USB device node without deleting its driver package.",
        vec![
            format!("expected-family:{}", record.expected_family),
            format!("current-inf:{}", record.driver_inf.as_deref().unwrap_or("<unavailable>")),
            format!("current-service:{}", record.service.as_deref().unwrap_or("<unavailable>")),
        ],
    );
    let remove = pnputil(&["/remove-device", &record.instance_id], "pnputil /remove-device")?;
    let scan = pnputil(&["/scan-devices"], "pnputil /scan-devices")?;
    let mut evidence = vec![remove, scan];
    if let Err(error) = crate::audit::record(
        "driver-binding",
        "release-rescan",
        "elevated",
        "completed",
        Some(instance_id.clone()),
        "Exact Windows USB device node released and Plug and Play rescan requested.",
        evidence.clone(),
    ) {
        evidence.push(format!("audit-write-failed:{error}"));
    }

    Ok(DriverReleaseResult {
        instance_id,
        released: true,
        rescanned: true,
        detail: "The exact Windows USB device node was released and Plug and Play was rescanned. No driver package was deleted. Windows will select the best matching installed driver on re-enumeration.".to_string(),
        evidence,
    })
}

#[cfg(not(target_os = "windows"))]
#[tauri::command]
pub fn driver_binding_release_and_rescan(_instance_id: String) -> Result<DriverReleaseResult, String> {
    Err("Driver binding release is Windows-only; macOS/Linux use native USB/libusb access rather than Windows PnP driver claims.".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn snapshot_fingerprint_changes_when_driver_claim_changes() {
        let mut snapshot = DriverBindingSnapshot {
            schema: "com.bobbyblanco.bobfwtools.driver-binding-snapshot.v2".to_string(),
            created_at_ms: 1,
            instance_id: r"USB\VID_05C6&PID_9008\ABC".to_string(),
            physical_device_key: r"USB\VID_05C6&PID_9008\ABC".to_string(),
            interface_id: None,
            hardware_ids: vec![r"USB\VID_05C6&PID_9008".to_string()],
            expected_family: "qualcomm-qdloader-9008".to_string(),
            service: Some("qcusbser".to_string()),
            driver_inf: Some("oem12.inf".to_string()),
            binding_state: "matched".to_string(),
            fingerprint: String::new(),
        };
        let before = snapshot_fingerprint(&snapshot);
        snapshot.driver_inf = Some("oem99.inf".to_string());
        let after = snapshot_fingerprint(&snapshot);
        assert_ne!(before, after);
    }

    #[test]
    fn recognizes_common_service_families() {
        assert_eq!(expected_family(Some(0x05ac), Some(0x1227), ""), "apple-dfu");
        assert_eq!(expected_family(Some(0x05ac), Some(0x1281), ""), "apple-recovery");
        assert_eq!(expected_family(Some(0x05ac), Some(0x12a8), ""), "apple-mobile-device");
        assert_eq!(expected_family(Some(0x18d1), Some(0xd00d), ""), "android-fastboot");
        assert_eq!(expected_family(Some(0x05c6), Some(0x9008), ""), "qualcomm-qdloader-9008");
        assert_eq!(expected_family(Some(0x0e8d), Some(0x2000), ""), "mediatek-vcom-preloader");
        assert_eq!(expected_family(Some(0x04e8), Some(0x685d), ""), "samsung-usb");
        assert_eq!(expected_family(Some(0x04e8), Some(0x6601), ""), "samsung-download");
    }

    #[cfg(not(target_os = "windows"))]
    #[test]
    fn maps_usb_record_to_host_driver_binding_honestly() {
        let record = bootforgeusb::model::DeviceRecord {
            device_uid: "usb-1-2".to_string(),
            vendor_id: 0x05ac,
            product_id: 0x1227,
            manufacturer: Some("Apple Inc.".to_string()),
            product_name: Some("Apple Mobile Device (DFU Mode)".to_string()),
            serial_number: None,
            class: 0,
            subclass: 0,
            protocol: 0,
            bus_number: 1,
            device_address: 2,
            speed: "High".to_string(),
            platform_hint: "ios".to_string(),
            mode: "dfu".to_string(),
            transport: "usb".to_string(),
            evidence_source: "bootforgeusb".to_string(),
        };
        let mapped = map_usb_record_to_host_driver_binding(&record);
        assert_eq!(mapped.expected_family, "apple-dfu");
        assert_eq!(mapped.binding_state, "host-usb-observed");
        assert!(!mapped.claim_hardware_id_verified);
        assert!(mapped.driver_inf.is_none());
        assert_eq!(mapped.hardware_ids, vec!["USB\\VID_05AC&PID_1227"]);
    }

    #[test]
    fn hardware_id_matching_distinguishes_exact_interface_from_family() {
        assert!(hardware_id_matches(
            r"USB\VID_04E8&PID_685D&MI_02",
            r"USB\VID_04E8&PID_685D&MI_02"
        ));
        assert!(hardware_id_matches(
            r"USB\VID_04E8&PID_685D&MI_02",
            r"USB\VID_04E8&PID_685D"
        ));
        assert!(!hardware_id_matches(
            r"USB\VID_04E8&PID_685D&MI_02",
            r"USB\VID_04E8&PID_685D&MI_01"
        ));
    }

    #[test]
    fn parses_usb_hardware_ids() {
        let ids = vec!["USB\\VID_05C6&PID_9008".to_string()];
        assert_eq!(parse_vid_pid(&ids), (Some(0x05c6), Some(0x9008)));
    }

    #[test]
    fn composite_identity_preserves_interface_and_groups_siblings() {
        let (a_key, a_if) = composite_identity(r"USB\VID_18D1&PID_4EE7&MI_01\ABC");
        let (b_key, b_if) = composite_identity(r"USB\VID_18D1&PID_4EE7&MI_02\ABC");
        assert_eq!(a_key, b_key);
        assert_eq!(a_if.as_deref(), Some("MI_01"));
        assert_eq!(b_if.as_deref(), Some("MI_02"));
    }

    #[test]
    fn interface_specific_ids_do_not_collapse_to_generic_vid_pid() {
        let ids = vec![
            r"USB\VID_18D1&PID_4EE7&MI_01".to_string(),
            r"USB\VID_18D1&PID_4EE7".to_string(),
        ];
        let specific = interface_specific_ids(&ids);
        assert_eq!(specific, vec![r"USB\VID_18D1&PID_4EE7&MI_01".to_string()]);
    }

    #[test]
    fn parses_inf_provider_version_and_catalog_metadata() {
        let sample = r#"[Version]
Provider=%ProviderName%
DriverVer=08/21/2025,3.2.1.0
CatalogFile=example.cat"#;
        assert_eq!(inf_metadata_value(sample, "Provider").as_deref(), Some("%ProviderName%"));
        assert_eq!(inf_metadata_value(sample, "DriverVer").as_deref(), Some("08/21/2025,3.2.1.0"));
        assert_eq!(inf_metadata_value(sample, "CatalogFile").as_deref(), Some("example.cat"));
    }

    #[test]
    fn interface_specific_match_is_stricter_than_family_match() {
        let exact = hardware_id_matches(
            r"USB\VID_18D1&PID_4EE7&MI_01",
            r"USB\VID_18D1&PID_4EE7&MI_01",
        );
        let family = hardware_id_matches(
            r"USB\VID_18D1&PID_4EE7&MI_01",
            r"USB\VID_18D1&PID_4EE7",
        );
        assert!(exact);
        assert!(family);
        assert_ne!(
            normalize_hardware_id(r"USB\VID_18D1&PID_4EE7&MI_01"),
            normalize_hardware_id(r"USB\VID_18D1&PID_4EE7")
        );
    }

    #[test]
    fn inf_matching_accepts_more_specific_device_id() {
        assert!(hardware_id_matches(
            "USB\\VID_0E8D&PID_2000&REV_0100",
            "USB\\VID_0E8D&PID_2000"
        ));
        assert!(!hardware_id_matches(
            "USB\\VID_05C6&PID_9008",
            "USB\\VID_0E8D&PID_2000"
        ));
    }

    #[test]
    fn inf_parser_extracts_usb_ids() {
        let sample = r#"Device=Install,USB\VID_05C6&PID_9008
; ignored
Other=Install,USB\VID_0E8D&PID_2000"#;
        let ids = extract_inf_hardware_ids(sample);
        assert!(ids.contains(&"USB\\VID_05C6&PID_9008".to_string()));
        assert!(ids.contains(&"USB\\VID_0E8D&PID_2000".to_string()));
    }

    #[test]
    fn inf_parser_handles_quoted_and_specific_model_lines() {
        let sample = r#"%DeviceDesc%=Install,USB\VID_04E8&PID_685D&REV_0400
%Other%=Install,"USB\VID_18D1&PID_4EE0""#;
        let ids = extract_inf_hardware_ids(sample);
        assert!(ids.contains(&"USB\\VID_04E8&PID_685D&REV_0400".to_string()));
        assert!(ids.contains(&"USB\\VID_18D1&PID_4EE0".to_string()));
    }
}
