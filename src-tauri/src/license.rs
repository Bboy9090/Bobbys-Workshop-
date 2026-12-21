use serde::Serialize;

// Commercial licensing qualification is incomplete: the server-side provider seat
// checks and bbwlease1 verifier are not connected to an authenticated issuer and a
// production trust store in this desktop. Never substitute a client-known cache MAC,
// a provider activation response, or a variant name for an issuer-signed entitlement.
const ACTIVATION_UNAVAILABLE: &str =
    "Commercial license activation is unavailable until issuer-signed leases are qualified. No activation request was sent.";
const DEACTIVATION_UNAVAILABLE: &str =
    "Commercial license deactivation is unavailable until provider seat release is qualified. Existing local license data was retained.";

#[derive(Debug, Clone, Serialize)]
pub struct LicenseState {
    pub active: bool,
    pub tier: String,
    pub license_key_masked: String,
    pub instance_id: String,
    pub machine_id: String,
    pub customer_email: String,
    pub verified_at_unix: u64,
    pub signature_hex: String,
    pub commercial_activation_available: bool,
}

#[tauri::command]
pub fn license_status() -> LicenseState {
    // Deliberately do not load, migrate, overwrite, or remove legacy license.json.
    // Retain its lineage for a reviewed migration, but it is not paid authority.
    LicenseState {
        active: false,
        tier: "community".to_string(),
        license_key_masked: String::new(),
        instance_id: String::new(),
        machine_id: String::new(),
        customer_email: String::new(),
        verified_at_unix: 0,
        signature_hex: String::new(),
        commercial_activation_available: false,
    }
}

#[tauri::command]
pub async fn license_activate(license_key: String) -> Result<LicenseState, String> {
    // Keep the existing IPC argument contract, but do not transmit, log, or persist
    // the supplied key while an authenticated issuer path is absent.
    drop(license_key);
    Err(ACTIVATION_UNAVAILABLE.to_string())
}

#[tauri::command]
pub fn license_deactivate() -> Result<LicenseState, String> {
    // Deleting a cache does not prove that a paid provider seat was released.
    // Preserve existing data for later reconciliation; never report deactivation.
    Err(DEACTIVATION_UNAVAILABLE.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unqualified_desktop_never_reports_a_verified_entitlement() {
        let state = serde_json::to_value(license_status()).unwrap();
        assert_eq!(state["active"], false);
        assert_eq!(state["tier"], "community");
        assert_eq!(state["commercial_activation_available"], false);
        assert_eq!(state["verified_at_unix"], 0);
        for field in ["license_key_masked", "instance_id", "machine_id", "customer_email", "signature_hex"] {
            assert_eq!(state[field], "", "unexpected authority data in {field}");
        }
    }

    #[test]
    fn activation_denies_even_a_well_formed_fixture_key_without_issuer() {
        let fixture = "fixture-only-test-license";
        for input in ["", fixture] {
            let err = tauri::async_runtime::block_on(license_activate(input.to_string())).unwrap_err();
            assert_eq!(err, ACTIVATION_UNAVAILABLE);
            assert!(!err.contains(fixture));
        }
    }

    #[test]
    fn deactivation_does_not_claim_provider_seat_release() {
        assert_eq!(license_deactivate().unwrap_err(), DEACTIVATION_UNAVAILABLE);
    }
}
