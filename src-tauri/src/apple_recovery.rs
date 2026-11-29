use serde::Serialize;
use std::process::Command;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppleRecoveryTriggerResult {
    pub udid: String,
    pub requested: bool,
    pub message: String,
}

#[tauri::command]
pub fn apple_enter_recovery() -> Result<AppleRecoveryTriggerResult, String> {
    // Do not select an arbitrary device when several are attached.
    let detected = Command::new("idevice_id").arg("-l").output()
        .map_err(|e| format!("Apple USB utility unavailable: {e}"))?;
    if !detected.status.success() {
        return Err("Cannot enumerate paired Apple devices over USB".into());
    }
    let found = String::from_utf8_lossy(&detected.stdout);
    let udids: Vec<&str> = found.lines().map(str::trim).filter(|v| !v.is_empty()).collect();
    if udids.len() != 1 {
        return Err(format!("Exactly one accessible Apple device is required (found {}). Confirm USB pairing/trust before triggering Recovery.", udids.len()));
    }
    let udid = udids[0];
    if udid.len() > 80 || !udid.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err("Apple device identifier was invalid".into());
    }
    let result = Command::new("ideviceenterrecovery").arg(udid).output()
        .map_err(|e| format!("Recovery utility unavailable: {e}"))?;
    if !result.status.success() {
        return Err(format!("Recovery request failed: {}", String::from_utf8_lossy(&result.stderr).trim()));
    }
    Ok(AppleRecoveryTriggerResult {
        udid: udid.to_owned(), requested: true,
        message: "Recovery request sent. Re-scan USB to verify that the device actually entered Recovery Mode.".into(),
    })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppleRecoveryInspection {
    pub mode: String,
    pub identity: Vec<String>,
    pub recovery_detected: bool,
    pub update_available_in_finder: bool,
    pub restore_available_in_finder: bool,
    pub message: String,
}

#[tauri::command]
pub fn apple_inspect_recovery() -> Result<AppleRecoveryInspection, String> {
    let mode = Command::new("irecovery").arg("-m").output()
        .map_err(|e| format!("Recovery inspection utility unavailable: {e}"))?;
    if !mode.status.success() {
        return Err(format!("Cannot confirm a Recovery/DFU session: {}", String::from_utf8_lossy(&mode.stderr).trim()));
    }
    let observed = String::from_utf8_lossy(&mode.stdout).trim().to_string();
    let is_recovery = observed.to_ascii_lowercase().contains("recovery");
    let is_dfu = observed.to_ascii_lowercase().contains("dfu");
    if !is_recovery && !is_dfu {
        return Err(format!("Recovery or DFU mode not confirmed: {observed}"));
    }
    let detail = Command::new("irecovery").arg("-q").output()
        .map_err(|e| format!("Cannot read Apple recovery identity: {e}"))?;
    let identity = if detail.status.success() {
        String::from_utf8_lossy(&detail.stdout).lines()
            .filter(|line| ["ECID:", "PRODUCT:", "MODEL:", "CPID:", "BDID:", "MODE:"].iter().any(|key| line.trim_start().starts_with(key)))
            .take(12).map(str::to_owned).collect()
    } else { Vec::new() };
    Ok(AppleRecoveryInspection {
        mode: observed,
        identity,
        recovery_detected: is_recovery,
        update_available_in_finder: is_recovery,
        restore_available_in_finder: is_recovery,
        message: if is_recovery {
            "Recovery mode detected. Finder provides Update (attempt to keep data) and Restore (erases data). No restore has been started.".into()
        } else {
            "DFU mode detected. Use Apple's supported Finder restore interface; no restore has been started.".into()
        },
    })
}

#[tauri::command]
pub fn apple_open_restore_assistant() -> Result<String, String> {
    let inspection = apple_inspect_recovery()?;
    let status = Command::new("open").arg("-a").arg("Finder").output()
        .map_err(|e| format!("Cannot open Finder: {e}"))?;
    if !status.status.success() {
        return Err("macOS could not open Finder for device restore".into());
    }
    Ok(format!("Finder opened. Current device mode: {}. Select the iPhone in Finder's sidebar, then choose Update to try preserving data or Restore to erase and reinstall iOS. No operation has been initiated.", inspection.mode))
}
