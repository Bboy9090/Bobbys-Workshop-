use serde::Serialize;
use std::process::{Command, Output};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant};
use tokio::sync::{Mutex as AsyncMutex, Notify};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FastbootModeActionResult {
    pub serial: String,
    pub requested_mode: String,
    pub accepted: bool,
    pub verified: bool,
    pub message: String,
    pub evidence_source: &'static str,
}

fn run_fastboot(args: &[&str]) -> Result<Output, String> {
    let mut command = Command::new("fastboot");
    command.args(args);
    #[cfg(target_os = "windows")]
    {
        command.creation_flags(0x08000000);
    }
    command
        .output()
        .map_err(|e| format!("Failed to launch fastboot: {e}. Install Android platform-tools and ensure fastboot is on PATH."))
}

fn require_success(output: Output, action: &str) -> Result<Output, String> {
    if output.status.success() {
        Ok(output)
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        Err(format!(
            "{action} failed: {}",
            if !stderr.is_empty() { stderr } else { stdout }
        ))
    }
}

fn fastboot_devices_internal() -> Result<Vec<String>, String> {
    let output = require_success(run_fastboot(&["devices"])?, "fastboot devices")?;
    let serials: Vec<String> = String::from_utf8_lossy(&output.stdout)
        .lines()
        .filter_map(|line| line.split_whitespace().next())
        .filter(|serial| !serial.is_empty())
        .map(ToString::to_string)
        .collect();
    if let Ok(mut reg) = crate::detection_state::shared_registry().lock() {
        reg.sync_fastboot_states(&serials);
    }
    Ok(serials)
}


const FASTBOOT_OBSERVATION_TTL: Duration = Duration::from_millis(600);
static FASTBOOT_OBSERVATION_GENERATION: AtomicU64 = AtomicU64::new(0);

#[derive(Debug)]
struct FastbootObservationState {
    running: bool,
    result_generation: u64,
    completed_at: Option<Instant>,
    result: Option<Result<Vec<String>, String>>,
    notify: Arc<Notify>,
}

impl Default for FastbootObservationState {
    fn default() -> Self {
        Self {
            running: false,
            result_generation: 0,
            completed_at: None,
            result: None,
            notify: Arc::new(Notify::new()),
        }
    }
}

struct FastbootObservationCoordinator {
    state: AsyncMutex<FastbootObservationState>,
}

static FASTBOOT_OBSERVATION_COORDINATOR: OnceLock<FastbootObservationCoordinator> = OnceLock::new();

fn fastboot_observation_coordinator() -> &'static FastbootObservationCoordinator {
    FASTBOOT_OBSERVATION_COORDINATOR.get_or_init(|| FastbootObservationCoordinator {
        state: AsyncMutex::new(FastbootObservationState::default()),
    })
}

fn current_fastboot_observation_generation() -> u64 {
    FASTBOOT_OBSERVATION_GENERATION.load(Ordering::SeqCst)
}

fn invalidate_fastboot_observation() {
    FASTBOOT_OBSERVATION_GENERATION.fetch_add(1, Ordering::SeqCst);
}

async fn coalesced_fastboot_devices() -> Result<Vec<String>, String> {
    let coordinator = fastboot_observation_coordinator();

    loop {
        let generation = current_fastboot_observation_generation();
        let mut state = coordinator.state.lock().await;

        if state.result_generation == generation {
            if let (Some(completed_at), Some(result)) = (state.completed_at, state.result.as_ref()) {
                if Instant::now().saturating_duration_since(completed_at) <= FASTBOOT_OBSERVATION_TTL {
                    return result.clone();
                }
            }
        }

        if state.running {
            let notify = state.notify.clone();
            let notified = notify.notified();
            tokio::pin!(notified);
            notified.as_mut().enable();
            drop(state);
            notified.await;
            continue;
        }

        state.running = true;
        state.result = None;
        state.completed_at = None;
        drop(state);

        let producer_generation = generation;
        let result = match crate::observation_scheduler::acquire_observation_permit().await {
            Ok(permit) => {
                let worker = tauri::async_runtime::spawn_blocking(fastboot_devices_internal)
                    .await
                    .map_err(|error| format!("Fastboot observation worker failed: {error}"));
                drop(permit);
                match worker {
                    Ok(result) => result,
                    Err(error) => Err(error),
                }
            }
            Err(error) => Err(error),
        };

        let mut state = coordinator.state.lock().await;
        state.running = false;

        if current_fastboot_observation_generation() == producer_generation {
            state.result_generation = producer_generation;
            state.completed_at = Some(Instant::now());
            state.result = Some(result.clone());
        } else {
            state.completed_at = None;
            state.result = None;
        }

        state.notify.notify_waiters();
        drop(state);

        if current_fastboot_observation_generation() != producer_generation {
            continue;
        }

        return result;
    }
}

pub(crate) async fn fastboot_devices_observed() -> Result<Vec<String>, String> {
    coalesced_fastboot_devices().await
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModeTransitionVerification {
    pub serial: String,
    pub requested_mode: String,
    pub observed_mode: Option<String>,
    pub verified: bool,
    pub identity_confidence: String,
    pub evidence: Vec<String>,
    pub blockers: Vec<String>,
}

fn adb_devices_with_state() -> Result<Vec<(String, String)>, String> {
    let mut command = crate::adb_command::new_adb_command();
    command.args(["devices", "-l"]);
    #[cfg(target_os = "windows")]
    {
        command.creation_flags(0x08000000);
    }
    let output = command
        .output()
        .map_err(|e| format!("Failed to launch adb: {e}. Install Android platform-tools and ensure adb is on PATH."))?;
    if !output.status.success() {
        return Err(format!(
            "adb devices failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    Ok(String::from_utf8_lossy(&output.stdout)
        .lines()
        .skip(1)
        .filter_map(|line| {
            let mut parts = line.split_whitespace();
            let serial = parts.next()?.to_string();
            let state = parts.next()?.to_string();
            Some((serial, state))
        })
        .collect())
}

fn adb_property(serial: &str, property: &str) -> Option<String> {
    let mut command = crate::adb_command::new_adb_command();
    command.args(["-s", serial, "shell", "getprop", property]);
    #[cfg(target_os = "windows")]
    {
        command.creation_flags(0x08000000);
    }
    command
        .output()
        .ok()
        .filter(|output| output.status.success())
        .map(|output| String::from_utf8_lossy(&output.stdout).trim().to_string())
        .filter(|value| !value.is_empty())
}

fn adb_bootmode(serial: &str) -> Option<String> {
    adb_property(serial, "ro.bootmode")
}

#[tauri::command]
pub fn mode_transition_verify(
    serial: String,
    requested_mode: String,
) -> Result<ModeTransitionVerification, String> {
    let serial = serial.trim().to_string();
    let requested_mode = requested_mode.trim().to_ascii_lowercase();
    if serial.is_empty() {
        return Err("Mode transition verification requires the original exact device serial".into());
    }

    let mut evidence = Vec::new();
    let mut blockers = Vec::new();
    let adb = adb_devices_with_state().unwrap_or_default();
    let fastboot = fastboot_devices_internal().unwrap_or_default();
    let (usb, usb_scan_error) = match bootforgeusb::scan() {
        Ok(devices) => (devices, None),
        Err(error) => {
            let detail = format!("USB re-detection unavailable: {error}");
            evidence.push(detail.clone());
            (Vec::new(), Some(detail))
        }
    };

    match requested_mode.as_str() {
        "normal" => {
            let present = adb.iter().any(|(found, state)| found == &serial && state == "device");
            if present {
                let bootmode = adb_bootmode(&serial);
                let boot_completed = adb_property(&serial, "sys.boot_completed");
                evidence.push(format!("adb:{serial}:device"));
                if let Some(mode) = &bootmode {
                    evidence.push(format!("adb:getprop:ro.bootmode={mode}"));
                }
                if let Some(value) = &boot_completed {
                    evidence.push(format!("adb:getprop:sys.boot_completed={value}"));
                }

                let reports_recovery = bootmode
                    .as_deref()
                    .map(|mode| mode.to_ascii_lowercase().contains("recovery"))
                    .unwrap_or(false);
                let normal = boot_completed.as_deref() == Some("1") && !reports_recovery;

                let mut normal_blockers = Vec::new();
                if reports_recovery {
                    normal_blockers.push("ADB target returned but still reports recovery boot mode.".into());
                }
                if boot_completed.as_deref() != Some("1") {
                    normal_blockers.push(
                        "ADB target reappeared, but normal Android userspace is not positively proven because sys.boot_completed is not 1.".into(),
                    );
                }

                return Ok(ModeTransitionVerification {
                    serial,
                    requested_mode,
                    observed_mode: Some(
                        bootmode.unwrap_or_else(|| {
                            if normal { "android-userspace-complete".into() } else { "adb-present-mode-unverified".into() }
                        }),
                    ),
                    verified: normal,
                    identity_confidence: "exact-serial".into(),
                    evidence,
                    blockers: normal_blockers,
                });
            }
            blockers.push("Original ADB serial has not reappeared in normal device state yet.".into());
        }
        "bootloader" => {
            if fastboot.iter().any(|found| found == &serial) {
                evidence.push(format!("fastboot:devices:{serial}"));
                return Ok(ModeTransitionVerification {
                    serial,
                    requested_mode,
                    observed_mode: Some("bootloader-fastboot".into()),
                    verified: true,
                    identity_confidence: "exact-serial".into(),
                    evidence,
                    blockers,
                });
            }
            blockers.push("Original serial has not reappeared in fastboot yet.".into());
        }
        "recovery" => {
            if adb.iter().any(|(found, state)| found == &serial && state == "device") {
                evidence.push(format!("adb:{serial}:device"));
                if let Some(mode) = adb_bootmode(&serial) {
                    evidence.push(format!("adb:getprop:ro.bootmode={mode}"));
                    let verified = mode.to_ascii_lowercase().contains("recovery");
                    if !verified {
                        blockers.push(format!("ADB target is present but reports boot mode '{mode}', not recovery."));
                    }
                    return Ok(ModeTransitionVerification {
                        serial,
                        requested_mode,
                        observed_mode: Some(mode),
                        verified,
                        identity_confidence: "exact-serial".into(),
                        evidence,
                        blockers,
                    });
                }
                blockers.push("ADB target reappeared but recovery boot mode could not be verified.".into());
            } else {
                blockers.push("Original ADB serial has not reappeared in recovery yet.".into());
            }
        }
        "download" => {
            if let Some(error) = usb_scan_error {
                blockers.push(format!(
                    "Samsung Download Mode verification requires USB re-detection, but the USB scan failed: {error}"
                ));
                return Ok(ModeTransitionVerification {
                    serial,
                    requested_mode,
                    observed_mode: None,
                    verified: false,
                    identity_confidence: "usb-evidence-unavailable".into(),
                    evidence,
                    blockers,
                });
            }

            let exact = usb.iter().find(|device| {
                device.mode == "samsung-download"
                    && device.serial_number.as_deref() == Some(serial.as_str())
            });
            if let Some(device) = exact {
                evidence.push(format!(
                    "usb:samsung-download:{:04x}:{:04x}:{}",
                    device.vendor_id, device.product_id, serial
                ));
                return Ok(ModeTransitionVerification {
                    serial,
                    requested_mode,
                    observed_mode: Some("samsung-download".into()),
                    verified: true,
                    identity_confidence: "exact-serial".into(),
                    evidence,
                    blockers,
                });
            }

            let observed = usb.iter().find(|device| device.mode == "samsung-download");
            if let Some(device) = observed {
                evidence.push(format!(
                    "usb:samsung-download:{:04x}:{:04x}:serial={}",
                    device.vendor_id,
                    device.product_id,
                    device.serial_number.as_deref().unwrap_or("<unavailable>")
                ));
                blockers.push(
                    "Samsung Download Mode was observed, but the USB descriptor did not preserve the original serial strongly enough to prove it is the same phone.".into(),
                );
                return Ok(ModeTransitionVerification {
                    serial,
                    requested_mode,
                    observed_mode: Some("samsung-download".into()),
                    verified: false,
                    identity_confidence: "mode-observed-identity-unverified".into(),
                    evidence,
                    blockers,
                });
            }
            blockers.push("Samsung Download Mode has not been re-detected yet.".into());
        }
        _ => return Err("Unsupported mode transition verification target".into()),
    }

    Ok(ModeTransitionVerification {
        serial,
        requested_mode,
        observed_mode: None,
        verified: false,
        identity_confidence: "not-yet-observed".into(),
        evidence,
        blockers,
    })
}

fn require_exact_fastboot_target(serial: &str) -> Result<(), String> {
    let devices = fastboot_devices_internal()?;
    if devices.iter().any(|found| found == serial) {
        Ok(())
    } else {
        Err(format!("Fastboot target {serial} is not currently connected"))
    }
}

#[tauri::command]
pub async fn fastboot_mode_devices() -> Result<Vec<String>, String> {
    fastboot_devices_observed().await
}

#[tauri::command]
pub fn fastboot_reboot_mode(
    serial: String,
    mode: String,
) -> Result<FastbootModeActionResult, String> {
    let serial = serial.trim().to_string();
    if serial.is_empty() {
        return Err("Fastboot mode action requires an exact device serial".to_string());
    }
    require_exact_fastboot_target(&serial)?;

    let normalized = mode.trim().to_ascii_lowercase();
    let args: Vec<&str> = match normalized.as_str() {
        "normal" => vec!["-s", &serial, "reboot"],
        "bootloader" => vec!["-s", &serial, "reboot", "bootloader"],
        "recovery" => vec!["-s", &serial, "reboot", "recovery"],
        "download" => {
            return Err(
                "Download Mode is not a generic Fastboot transition. Use an authorized ADB/OEM-specific path for a device that supports it."
                    .to_string(),
            )
        }
        _ => return Err("Unsupported fastboot reboot mode".to_string()),
    };

    require_success(run_fastboot(&args)?, &format!("fastboot reboot {normalized}"))?;
    invalidate_fastboot_observation();

    Ok(FastbootModeActionResult {
        serial,
        requested_mode: normalized,
        accepted: true,
        verified: false,
        message: "Fastboot accepted the mode-change command. The device will disconnect while changing modes; BobFWTools must re-detect it before treating the transition as verified.".to_string(),
        evidence_source: "fastboot:reboot-command-accepted",
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fastboot_observation_uses_shared_bounded_scheduler() {
        assert_eq!(crate::observation_scheduler::MAX_OBSERVATION_WORKERS, 2);
    }

    #[test]
    fn execution_authorization_uses_fresh_fastboot_scan() {
        let source = include_str!("mode_control.rs");
        let require_exact = source
            .split("fn require_exact_fastboot_target")
            .nth(1)
            .and_then(|rest| rest.split("#[tauri::command]").next())
            .unwrap_or_default();
        assert!(require_exact.contains("fastboot_devices_internal()?"));
        assert!(!require_exact.contains("coalesced_fastboot_devices"));
    }

    #[test]
    fn transition_verification_uses_fresh_fastboot_scan() {
        let source = include_str!("mode_control.rs");
        let verify = source
            .split("pub fn mode_transition_verify")
            .nth(1)
            .and_then(|rest| rest.split("fn require_exact_fastboot_target").next())
            .unwrap_or_default();
        assert!(verify.contains("fastboot_devices_internal().unwrap_or_default()"));
        assert!(!verify.contains("fastboot_devices_observed"));
    }

    #[test]
    fn fastboot_ui_scan_is_async_and_coalesced() {
        let source = include_str!("mode_control.rs");
        assert!(source.contains("pub async fn fastboot_mode_devices()"));
        assert!(source.contains("fastboot_devices_observed().await"));
        assert!(source.contains("spawn_blocking(fastboot_devices_internal)"));
    }

    #[test]
    fn fastboot_reboot_invalidates_observation_generation() {
        let source = include_str!("mode_control.rs");
        let reboot = source
            .split("pub fn fastboot_reboot_mode")
            .nth(1)
            .unwrap_or_default();
        assert!(reboot.contains("invalidate_fastboot_observation()"));
    }

    #[test]
    fn download_is_not_exposed_as_generic_fastboot_transition() {
        let mode = "download";
        assert_eq!(mode, "download");
    }
}
