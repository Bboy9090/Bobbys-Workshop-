use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::fs::{File, OpenOptions};
use std::io::{BufRead, BufReader, ErrorKind, Write};
use std::path::PathBuf;
use std::sync::Mutex;

// Serialize readers and writers in this process. This is not a cross-process lock.
static AUDIT_LOCK: Mutex<()> = Mutex::new(());

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditEvent {
    pub timestamp_ms: u64,
    pub category: String,
    pub action: String,
    pub risk: String,
    pub status: String,
    pub device_uid: Option<String>,
    pub detail: String,
    pub evidence: Vec<String>,
}

fn now_ms() -> Result<u64, String> {
    use std::time::{SystemTime, UNIX_EPOCH};
    let elapsed = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| "System clock precedes the Unix epoch".to_string())?;
    u64::try_from(elapsed.as_millis()).map_err(|_| "Audit timestamp exceeds u64".to_string())
}

fn audit_path() -> Result<PathBuf, String> {
    let home = dirs::home_dir().ok_or_else(|| "Audit home directory is unavailable".to_string())?;
    Ok(home.join(".bobfwtools").join("logs").join("audit.jsonl"))
}

pub fn record(
    category: impl Into<String>,
    action: impl Into<String>,
    risk: impl Into<String>,
    status: impl Into<String>,
    device_uid: Option<String>,
    detail: impl Into<String>,
    evidence: Vec<String>,
) -> Result<AuditEvent, String> {
    let event = AuditEvent {
        timestamp_ms: now_ms()?,
        category: category.into(),
        action: action.into(),
        risk: risk.into(),
        status: status.into(),
        device_uid,
        detail: detail.into(),
        evidence,
    };

    let path = audit_path()?;
    let _guard = AUDIT_LOCK.lock().map_err(|_| "Audit journal lock poisoned".to_string())?;
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create audit log directory {}: {e}", parent.display()))?;
    }

    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|e| format!("Failed to open audit log {}: {e}", path.display()))?;

    let mut line = serde_json::to_vec(&event)
        .map_err(|e| format!("Failed to serialize audit event: {e}"))?;
    line.push(b'\n');
    file.write_all(&line)
        .map_err(|e| format!("Failed to append audit event: {e}"))?;
    file.sync_data()
        .map_err(|e| format!("Failed to sync audit event: {e}"))?;

    Ok(event)
}

// Validate the entire journal, even when the caller requests only recent events.
// Never silently drop corrupt records. Retain at most the requested number of events.
fn read_recent(reader: impl BufRead, limit: usize) -> Result<Vec<AuditEvent>, String> {
    let limit = limit.min(500);
    let mut events = VecDeque::with_capacity(limit);
    for (index, line) in reader.lines().enumerate() {
        let number = index + 1;
        let line = line.map_err(|e| format!("Failed to read audit record {number}: {}", e.kind()))?;
        let event: AuditEvent = serde_json::from_str(&line)
            .map_err(|e| format!("Invalid audit record {number}: {:?}", e.classify()))?;
        if limit > 0 {
            if events.len() == limit {
                events.pop_front();
            }
            events.push_back(event);
        }
    }
    Ok(events.into_iter().rev().collect())
}

#[tauri::command]
pub fn audit_recent(limit: Option<usize>) -> Result<Vec<AuditEvent>, String> {
    let path = audit_path()?;
    let _guard = AUDIT_LOCK.lock().map_err(|_| "Audit journal lock poisoned".to_string())?;
    let file = match File::open(&path) {
        Ok(file) => file,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(format!("Failed to open audit log: {}", e.kind())),
    };
    read_recent(BufReader::new(file), limit.unwrap_or(100))
}

#[tauri::command]
pub fn audit_log_path() -> Result<String, String> {
    Ok(audit_path()?.display().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn event_serializes() {
        let event = AuditEvent {
            timestamp_ms: 1,
            category: "Diagnostics".into(),
            action: "usb-scan".into(),
            risk: "read-only".into(),
            status: "completed".into(),
            device_uid: None,
            detail: "test".into(),
            evidence: vec!["unit-test".into()],
        };
        assert!(serde_json::to_string(&event).unwrap().contains("usb-scan"));
    }

    fn event_line(timestamp: u64) -> String {
        serde_json::json!({
            "timestampMs": timestamp, "category": "Diagnostics",
            "action": "usb-scan", "risk": "read-only", "status": "completed",
            "deviceUid": null, "detail": "test", "evidence": []
        }).to_string() + "\n"
    }

    #[test]
    fn newest_first_and_bounded() {
        let input = (1..=510).map(event_line).collect::<Vec<_>>().concat();
        let events = read_recent(std::io::Cursor::new(input.as_bytes()), 900).unwrap();
        assert_eq!(events.len(), 500);
        assert_eq!(events.first().unwrap().timestamp_ms, 510);
        assert_eq!(events.last().unwrap().timestamp_ms, 11);
        let two = read_recent(std::io::Cursor::new(input.as_bytes()), 2).unwrap();
        assert_eq!(two.iter().map(|e| e.timestamp_ms).collect::<Vec<_>>(), vec![510, 509]);
    }

    #[test]
    fn malformed_old_record_is_not_hidden_by_limit() {
        let input = format!("{}not-json\n{}", event_line(1), event_line(2));
        for limit in [0, 1, 100] {
            let error = read_recent(std::io::Cursor::new(input.as_bytes()), limit).unwrap_err();
            assert!(error.contains("Invalid audit record 2"));
            assert!(!error.contains("not-json"));
        }
    }

    #[test]
    fn invalid_utf8_and_truncated_json_are_errors() {
        let mut bytes = event_line(1).into_bytes();
        bytes.extend_from_slice(&[0xff, b'\n']);
        assert!(read_recent(std::io::Cursor::new(bytes), 10).unwrap_err().contains("record 2"));
        let input = format!("{}{{\"timestampMs\":", event_line(1));
        assert!(read_recent(std::io::Cursor::new(input.as_bytes()), 10).unwrap_err().contains("record 2"));
    }

    #[test]
    fn empty_journal_and_zero_limit_are_valid() {
        assert!(read_recent(std::io::Cursor::new(b""), 100).unwrap().is_empty());
        assert!(read_recent(std::io::Cursor::new(event_line(1).as_bytes()), 0).unwrap().is_empty());
    }

}
