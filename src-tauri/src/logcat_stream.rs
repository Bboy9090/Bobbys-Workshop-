//! Real ADB-only, read-only logcat streaming with bounded line and lifetime limits.
use std::{process::Stdio, sync::atomic::{AtomicBool, Ordering}, time::{Duration, SystemTime, UNIX_EPOCH}};
use serde::Serialize;
use tauri::{Emitter, Window};
use tokio::{io::AsyncReadExt, process::Command, time::timeout};

static ACTIVE: AtomicBool = AtomicBool::new(false);
static STOP_REQUESTED: AtomicBool = AtomicBool::new(false);
const MAX_LINE_BYTES: usize = 4096;
const MAX_LINES: usize = 1000;
const MAX_DURATION: Duration = Duration::from_secs(60);

struct ActiveGuard;
impl Drop for ActiveGuard { fn drop(&mut self) { ACTIVE.store(false, Ordering::Release); } }

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LogcatEvent { serial: String, line: String, timestamp_ms: u64 }

#[tauri::command]
pub async fn start_bounded_logcat_stream(window: Window, serial: String, max_lines: Option<usize>) -> Result<(), String> {
    if serial.is_empty() || serial.len() > 128 || serial.starts_with('-') || !serial.bytes().all(|b| b.is_ascii_alphanumeric() || b"._:-".contains(&b)) {
        return Err("Invalid ADB serial".into());
    }
    if ACTIVE.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire).is_err() {
        return Err("A logcat stream is already active".into());
    }
    STOP_REQUESTED.store(false, Ordering::Release);
    let guard = ActiveGuard;
    let target = serial.clone();
    let authorized = timeout(Duration::from_secs(5), tokio::task::spawn_blocking(move || {
        super::adb_workflows::adb_scan().map(|devices| devices.into_iter().any(|d| d.serial == target && d.authorized))
    })).await.map_err(|_| "ADB authorization check timed out".to_string())?
      .map_err(|e| e.to_string())??;
    if !authorized { return Err("ADB target is absent or unauthorized".into()); }

    let mut child = Command::new("adb")
        .args(["-s", &serial, "logcat", "-v", "time"])
        .stdout(Stdio::piped()).stderr(Stdio::null())
        .kill_on_drop(true).spawn().map_err(|e| e.to_string())?;
    let mut stdout = child.stdout.take().ok_or("Missing logcat stdout")?;
    let limit = max_lines.unwrap_or(250).clamp(1, MAX_LINES);
    tokio::spawn(async move {
        let _guard = guard;
        let run = async {
            let mut buffer = [0u8; 1024];
            let mut line = Vec::with_capacity(256);
            let mut emitted = 0usize;
            loop {
                if STOP_REQUESTED.load(Ordering::Acquire) { break; }
                let count = match timeout(Duration::from_secs(5), stdout.read(&mut buffer)).await {
                    Ok(Ok(n)) if n > 0 => n,
                    _ => break,
                };
                for byte in &buffer[..count] {
                    if *byte == b'\n' {
                        let text = String::from_utf8_lossy(&line).to_string();
                        line.clear();
                        let timestamp_ms = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64;
                        if window.emit("bobfw://logcat_line", LogcatEvent { serial: serial.clone(), line: text, timestamp_ms }).is_err() { return; }
                        emitted += 1;
                        if emitted >= limit { return; }
                        tokio::time::sleep(Duration::from_millis(5)).await;
                    } else if line.len() < MAX_LINE_BYTES { line.push(*byte); }
                }
            }
        };
        let _ = timeout(MAX_DURATION, run).await;
        let _ = child.kill().await;
        let _ = child.wait().await;
        let _ = window.emit("bobfw://logcat_finished", serial);
    });
    Ok(())
}

#[tauri::command]
pub fn stop_bounded_logcat_stream() { STOP_REQUESTED.store(true, Ordering::Release); }
