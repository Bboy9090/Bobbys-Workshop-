mod support;
use bbw_license_core::{verify_lease, ClockContext, LeaseContext, LeasePayload, LicenseError, DEFAULT_POLICY, MAX_LEASE_SECONDS};
use support::*;
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use ed25519_dalek::{Signer, SigningKey};

const INSTALL: &str = "11111111111111111111111111111111";
const NONCE: &str = "22222222222222222222222222222222";
fn context() -> LeaseContext<'static> {
    LeaseContext { installation_id: INSTALL, expected_nonce: Some(NONCE),
        clock: ClockContext { now: NOW, high_water: NOW }, last_trust_version: 1, allowed_software_features: &["diagnostics", "reports"] }
}
fn lease(k: &SigningKey) -> LeasePayload {
    LeasePayload { version: 1, key_id: payload().key_id, installation_id: INSTALL.into(),
        activation_nonce: NONCE.into(), issued_at: NOW - 10, expires_at: NOW + 600,
        entitlement: token_for(&payload(), k) }
}
fn sign(l: &LeasePayload, k: &SigningKey) -> String {
    let bytes = serde_json::to_vec(l).unwrap();
    format!("bbwlease1.{}.{}", URL_SAFE_NO_PAD.encode(&bytes), URL_SAFE_NO_PAD.encode(k.sign(&bytes).to_bytes()))
}
#[test]
fn accepts_bound_lease_and_offline_recheck() {
    let k = key(1); let trust = active_store(&k);
    let wire = sign(&lease(&k), &k);
    let result = verify_lease(&wire, &trust, &DEFAULT_POLICY, context()).unwrap();
    assert_eq!(result.entitlement.edition, "pro");
    assert_eq!(result.expires_at, NOW + 600);
    assert_eq!(result.next_high_water, NOW);
    assert!(verify_lease(&wire, &trust, &DEFAULT_POLICY, LeaseContext { expected_nonce: None, ..context() }).is_ok());
}
#[test]
fn rejects_wrong_installation_nonce_signature_and_trust_version() {
    let k = key(1); let trust = active_store(&k);
    let wire = sign(&lease(&k), &k);
    for ctx in [
        LeaseContext { installation_id: "33333333333333333333333333333333", ..context() },
        LeaseContext { expected_nonce: Some("33333333333333333333333333333333"), ..context() },
        LeaseContext { last_trust_version: 2, ..context() },
        LeaseContext { allowed_software_features: &["diagnostics"], ..context() },
    ] {
        assert!(verify_lease(&wire, &trust, &DEFAULT_POLICY, ctx).is_err());
    }
    let bad = sign(&lease(&k), &key(2));
    assert_eq!(verify_lease(&bad, &trust, &DEFAULT_POLICY, context()), Err(LicenseError::BadSignature));
    let revoked = store(2, &[(payload().key_id.as_str(), &k, "revoked")]);
    assert!(matches!(verify_lease(&wire, &revoked, &DEFAULT_POLICY, context()), Err(LicenseError::RevokedKey(_))));
}
#[test]
fn rejects_expired_future_rollback_overlong_and_hardware_claims() {
    let k = key(1); let trust = active_store(&k);
    let mut l = lease(&k);
    let wire = sign(&l, &k);
    assert_eq!(verify_lease(&wire, &trust, &DEFAULT_POLICY, LeaseContext {
        clock: ClockContext { now: NOW + 600, high_water: NOW }, ..context()
    }), Err(LicenseError::Expired));
    assert!(matches!(verify_lease(&wire, &trust, &DEFAULT_POLICY, LeaseContext {
        clock: ClockContext { now: NOW - 301, high_water: NOW }, ..context()
    }), Err(LicenseError::ClockRollback { .. })));
    l.issued_at = NOW + 1;
    assert_eq!(verify_lease(&sign(&l, &k), &trust, &DEFAULT_POLICY, context()), Err(LicenseError::NotYetValid));
    l = lease(&k); l.expires_at = l.issued_at + MAX_LEASE_SECONDS + 1;
    assert!(verify_lease(&sign(&l, &k), &trust, &DEFAULT_POLICY, context()).is_err());
    l = lease(&k);
    let mut p = payload(); p.features = vec!["flash".into()];
    l.entitlement = token_for(&p, &k);
    assert!(matches!(verify_lease(&sign(&l, &k), &trust, &DEFAULT_POLICY, context()), Err(LicenseError::ForbiddenFeature(_))));
    let mut p = payload(); p.expires_at = NOW + 10; l.entitlement = token_for(&p, &k);
    assert!(verify_lease(&sign(&l, &k), &trust, &DEFAULT_POLICY, context()).is_err());
}

#[test]
fn verifies_independent_node_generated_fixture() {
    let fixture: serde_json::Value = serde_json::from_str(include_str!("fixtures/lease-wire.json")).unwrap();
    let trust = bbw_license_core::TrustStore::from_json(&serde_json::json!({
        "trust_store_version": 1,
        "keys": [{"key_id": "fixture-only", "public_key": fixture["public_key"], "status": "active"}]
    }).to_string()).unwrap();
    let result = verify_lease(fixture["lease"].as_str().unwrap(), &trust, &DEFAULT_POLICY, context()).unwrap();
    assert_eq!(result.entitlement.license_id, "fixture-lease");
    assert_eq!(result.expires_at, NOW + 600);
}

#[cfg(feature = "issuer")]
#[test]
fn server_issuer_round_trip() {
    let k = key(1); let trust = active_store(&k);
    let wire = bbw_license_core::issuer::issue_lease(&lease(&k), &k).unwrap();
    assert!(verify_lease(&wire, &trust, &DEFAULT_POLICY, context()).is_ok());
}
