use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

type HmacSha256 = Hmac<Sha256>;

/// File name of the per-install offline-cache signing key inside the app data folder.
const SIGNING_KEY_FILE: &str = "signing.key";
const SIGNING_KEY_BYTES: usize = 32;
const OFFLINE_GRACE_SECONDS: u64 = 30 * 24 * 60 * 60;
const DEFAULT_ACTIVATE_URL: &str = "https://api.lemonsqueezy.com/v1/licenses/activate";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LicenseState {
    pub active: bool,
    pub tier: String,
    pub license_key_masked: String,
    pub instance_id: String,
    pub machine_id: String,
    pub customer_email: String,
    pub verified_at_unix: u64,
    pub signature_hex: String,
}

#[derive(Debug, Deserialize)]
struct LicenseActivateResponse {
    activated: bool,
    error: Option<String>,
    instance: Option<LicenseInstance>,
    meta: Option<LicenseMeta>,
}

#[derive(Debug, Deserialize)]
struct LicenseInstance {
    id: String,
}

#[derive(Debug, Deserialize)]
struct LicenseMeta {
    customer_email: Option<String>,
    variant_name: Option<String>,
}

fn hex_encode(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn hex_decode(text: &str) -> Option<Vec<u8>> {
    if text.len() % 2 != 0 || !text.chars().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    (0..text.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&text[i..i + 2], 16).ok())
        .collect()
}

/// Loads this install's offline-cache signing key, creating it on first use.
///
/// The key is 32 random bytes (from the OS RNG via `uuid` v4) stored in `dir`.
/// Nothing secret is compiled into the binary. A malformed key file is an error,
/// never silently replaced, so a broken key cannot be used to forge a cache.
pub fn load_or_create_signing_key(dir: &Path) -> Result<Vec<u8>, String> {
    let path = dir.join(SIGNING_KEY_FILE);
    if let Ok(existing) = fs::read_to_string(&path) {
        return match hex_decode(existing.trim()) {
            Some(key) if key.len() == SIGNING_KEY_BYTES => Ok(key),
            _ => Err("Licence signing key file is malformed; refusing to use it.".to_string()),
        };
    }

    fs::create_dir_all(dir).map_err(|e| format!("Cannot create licence folder: {e}"))?;
    let mut key = Vec::with_capacity(SIGNING_KEY_BYTES);
    key.extend_from_slice(uuid::Uuid::new_v4().as_bytes());
    key.extend_from_slice(uuid::Uuid::new_v4().as_bytes());

    let mut options = fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options
        .open(&path)
        .map_err(|e| format!("Cannot create licence signing key: {e}"))?;
    file.write_all(hex_encode(&key).as_bytes())
        .map_err(|e| format!("Cannot write licence signing key: {e}"))?;
    Ok(key)
}

fn signing_key() -> Result<Vec<u8>, String> {
    let base = dirs::data_local_dir().ok_or_else(|| "Unable to locate local data directory".to_string())?;
    load_or_create_signing_key(&base.join("com.bobbyblanco.bobfwtools"))
}

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Non-secret identifier for this machine: a SHA-256 of OS, arch and host name.
fn compute_machine_id() -> String {
    let host = std::env::var("HOSTNAME")
        .or_else(|_| std::env::var("COMPUTERNAME"))
        .unwrap_or_else(|_| "unknown-bench".to_string());
    let raw = format!("{}:{}:{}", std::env::consts::OS, std::env::consts::ARCH, host);
    let digest = Sha256::digest(raw.as_bytes());
    hex_encode(&digest[..16])
}

fn sign_state(state: &LicenseState, key: &[u8]) -> String {
    let payload = format!(
        "{}|{}|{}|{}|{}|{}",
        state.active,
        state.tier,
        state.instance_id,
        state.machine_id,
        state.customer_email,
        state.verified_at_unix
    );
    let mut mac = HmacSha256::new_from_slice(key).expect("HMAC accepts any key length");
    mac.update(payload.as_bytes());
    hex_encode(&mac.finalize().into_bytes())
}

fn cache_path() -> Result<PathBuf, String> {
    let base = dirs::data_local_dir().ok_or_else(|| "Unable to locate local data directory".to_string())?;
    let dir = base.join("com.bobbyblanco.bobfwtools");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("license.json"))
}

fn community_default() -> LicenseState {
    let mut state = LicenseState {
        active: false,
        tier: "community".to_string(),
        license_key_masked: String::new(),
        instance_id: String::new(),
        machine_id: compute_machine_id(),
        customer_email: String::new(),
        verified_at_unix: now_unix(),
        signature_hex: String::new(),
    };
    if let Ok(key) = signing_key() {
        state.signature_hex = sign_state(&state, &key);
    }
    state
}

fn validate_cached_state(cached: LicenseState, current_unix: u64, key: &[u8]) -> LicenseState {
    let current_machine = compute_machine_id();
    let expected_sig = sign_state(&cached, key);
    let age = current_unix.saturating_sub(cached.verified_at_unix);
    if cached.active
        && cached.machine_id == current_machine
        && cached.signature_hex == expected_sig
        && age <= OFFLINE_GRACE_SECONDS
    {
        cached
    } else {
        community_default()
    }
}

#[tauri::command]
pub fn license_status() -> LicenseState {
    let Ok(path) = cache_path() else {
        return community_default();
    };
    let Ok(raw) = fs::read_to_string(path) else {
        return community_default();
    };
    let Ok(cached) = serde_json::from_str::<LicenseState>(&raw) else {
        return community_default();
    };
    let Ok(key) = signing_key() else {
        return community_default();
    };
    validate_cached_state(cached, now_unix(), &key)
}

#[tauri::command]
pub async fn license_activate(license_key: String) -> Result<LicenseState, String> {
    let trimmed = license_key.trim();
    if trimmed.is_empty() {
        return Err("License key cannot be empty.".to_string());
    }

    let activate_url = std::env::var("BOBFW_LICENSE_ACTIVATE_URL")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_ACTIVATE_URL.to_string());

    let machine_id = compute_machine_id();
    let client = reqwest::Client::new();
    let resp = client
        .post(&activate_url)
        .header("Accept", "application/json")
        .form(&[
            ("license_key", trimmed),
            ("instance_name", machine_id.as_str()),
        ])
        .send()
        .await
        .map_err(|e| format!("Network error contacting licensing server: {e}"))?;

    let body: LicenseActivateResponse = resp
        .json()
        .await
        .map_err(|e| format!("Invalid response from licensing server: {e}"))?;

    if !body.activated {
        return Err(body.error.unwrap_or_else(|| "License activation rejected.".to_string()));
    }

    let instance_id = body
        .instance
        .map(|i| i.id)
        .ok_or_else(|| "Missing instance ID in activation response.".to_string())?;
    let meta = body.meta.unwrap_or(LicenseMeta {
        customer_email: None,
        variant_name: None,
    });
    let variant_lower = meta.variant_name.unwrap_or_default().to_lowercase();
    let tier = if variant_lower.contains("shop") {
        "shop_floor"
    } else {
        "bench_pro"
    };
    let suffix: String = trimmed
        .chars()
        .rev()
        .take(4)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect();

    let mut state = LicenseState {
        active: true,
        tier: tier.to_string(),
        license_key_masked: format!("****-****-****-{suffix}"),
        instance_id,
        machine_id,
        customer_email: meta.customer_email.unwrap_or_default(),
        verified_at_unix: now_unix(),
        signature_hex: String::new(),
    };
    let key = signing_key()?;
    state.signature_hex = sign_state(&state, &key);

    let path = cache_path()?;
    let json = serde_json::to_string_pretty(&state).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| e.to_string())?;
    Ok(state)
}

#[tauri::command]
pub fn license_deactivate() -> Result<LicenseState, String> {
    if let Ok(path) = cache_path() {
        let _ = fs::remove_file(path);
    }
    Ok(community_default())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("bobfw_license_{}_{}", label, std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    fn signed_state(key: &[u8], now: u64) -> LicenseState {
        let mut state = LicenseState {
            active: true,
            tier: "bench_pro".to_string(),
            license_key_masked: "****-****-****-1234".to_string(),
            instance_id: "inst-1".to_string(),
            machine_id: compute_machine_id(),
            customer_email: "tech@bench.local".to_string(),
            verified_at_unix: now,
            signature_hex: String::new(),
        };
        state.signature_hex = sign_state(&state, key);
        state
    }

    #[test]
    fn validate_cached_state_accepts_valid_and_rejects_tampered_or_expired() {
        let dir = temp_dir("validate");
        let key = load_or_create_signing_key(&dir).expect("create key");
        let now = 1_750_000_000u64;
        let valid = signed_state(&key, now);

        let accepted = validate_cached_state(valid.clone(), now + 3600, &key);
        assert!(accepted.active);
        assert_eq!(accepted.tier, "bench_pro");

        let mut tampered = valid.clone();
        tampered.tier = "shop_floor".to_string();
        let rejected_tamper = validate_cached_state(tampered, now + 3600, &key);
        assert!(!rejected_tamper.active);
        assert_eq!(rejected_tamper.tier, "community");

        let rejected_expired = validate_cached_state(valid, now + OFFLINE_GRACE_SECONDS + 1, &key);
        assert!(!rejected_expired.active);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn cache_signed_by_one_install_is_rejected_by_another() {
        let dir_a = temp_dir("install_a");
        let dir_b = temp_dir("install_b");
        let key_a = load_or_create_signing_key(&dir_a).expect("key a");
        let key_b = load_or_create_signing_key(&dir_b).expect("key b");
        assert_ne!(key_a, key_b, "each install must get its own random key");

        let now = 1_750_000_000u64;
        let from_a = signed_state(&key_a, now);
        assert!(validate_cached_state(from_a.clone(), now, &key_a).active);
        assert!(!validate_cached_state(from_a, now, &key_b).active);

        let _ = fs::remove_dir_all(&dir_a);
        let _ = fs::remove_dir_all(&dir_b);
    }

    #[test]
    fn signing_key_is_persisted_and_reused() {
        let dir = temp_dir("persist");
        let first = load_or_create_signing_key(&dir).expect("first load");
        let second = load_or_create_signing_key(&dir).expect("second load");
        assert_eq!(first.len(), SIGNING_KEY_BYTES);
        assert_eq!(first, second);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn malformed_signing_key_is_refused_not_replaced() {
        let dir = temp_dir("malformed");
        fs::create_dir_all(&dir).expect("create dir");
        fs::write(dir.join(SIGNING_KEY_FILE), "not-a-valid-key").expect("write bad key");

        assert!(load_or_create_signing_key(&dir).is_err());
        assert_eq!(fs::read_to_string(dir.join(SIGNING_KEY_FILE)).unwrap(), "not-a-valid-key");

        let _ = fs::remove_dir_all(&dir);
    }
}
