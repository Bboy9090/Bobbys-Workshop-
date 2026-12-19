use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

type HmacSha256 = Hmac<Sha256>;

const CACHE_SIGNING_SECRET: &[u8] = b"bobfwtools-v5-offline-cache-guard-86NUJ8M3B8";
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

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn compute_machine_id() -> String {
    let host = std::env::var("HOSTNAME")
        .or_else(|_| std::env::var("COMPUTERNAME"))
        .unwrap_or_else(|_| "unknown-bench".to_string());
    let raw = format!("{}:{}:{}", std::env::consts::OS, std::env::consts::ARCH, host);
    let mut mac = HmacSha256::new_from_slice(CACHE_SIGNING_SECRET).expect("valid HMAC key");
    mac.update(raw.as_bytes());
    let digest = mac.finalize().into_bytes();
    hex_encode(&digest[..16])
}

fn sign_state(state: &LicenseState) -> String {
    let payload = format!(
        "{}|{}|{}|{}|{}|{}",
        state.active,
        state.tier,
        state.instance_id,
        state.machine_id,
        state.customer_email,
        state.verified_at_unix
    );
    let mut mac = HmacSha256::new_from_slice(CACHE_SIGNING_SECRET).expect("valid HMAC key");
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
    state.signature_hex = sign_state(&state);
    state
}

pub fn validate_cached_state(cached: LicenseState, current_unix: u64) -> LicenseState {
    let current_machine = compute_machine_id();
    let expected_sig = sign_state(&cached);
    let age = current_unix.saturating_sub(cached.verified_at_unix);
    if cached.active
        && cached.machine_id == current_machine
        && cached.signature_hex == expected_sig
        && cached.verified_at_unix <= current_unix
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
    validate_cached_state(cached, now_unix())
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
    state.signature_hex = sign_state(&state);

    let path = cache_path()?;
    let json = serde_json::to_string_pretty(&state).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| e.to_string())?;
    Ok(state)
}

#[tauri::command]
pub fn license_deactivate() -> Result<LicenseState, String> {
    let path = cache_path()?;
    match fs::remove_file(path) {
        Ok(()) => {},
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {},
        Err(e) => return Err(format!("Unable to remove local license: {e}")),
    }
    Ok(community_default())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validate_cached_state_accepts_valid_and_rejects_tampered_or_expired() {
        let now = 1_750_000_000u64;
        let mut valid = LicenseState {
            active: true,
            tier: "bench_pro".to_string(),
            license_key_masked: "****-****-****-1234".to_string(),
            instance_id: "inst-1".to_string(),
            machine_id: compute_machine_id(),
            customer_email: "tech@bench.local".to_string(),
            verified_at_unix: now,
            signature_hex: String::new(),
        };
        valid.signature_hex = sign_state(&valid);

        let accepted = validate_cached_state(valid.clone(), now + 3600);
        assert!(accepted.active);
        assert_eq!(accepted.tier, "bench_pro");

        let mut tampered = valid.clone();
        tampered.tier = "shop_floor".to_string();
        let rejected_tamper = validate_cached_state(tampered, now + 3600);
        assert!(!rejected_tamper.active);
        assert_eq!(rejected_tamper.tier, "community");

        assert!(!validate_cached_state(valid.clone(), now - 1).active);
        let rejected_expired = validate_cached_state(valid, now + OFFLINE_GRACE_SECONDS + 1);
        assert!(!rejected_expired.active);
    }
}
