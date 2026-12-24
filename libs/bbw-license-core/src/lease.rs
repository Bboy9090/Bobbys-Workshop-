//! Installation-bound offline lease around an existing verified bbwlic1 entitlement.
//! No device authority is granted by a lease.
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use ed25519_dalek::Signature;
use serde::{Deserialize, Serialize};

use crate::{verify_token, ClockContext, LicenseError, LicensePolicy, TrustStore, VerifiedLicense};

pub const LEASE_PREFIX: &str = "bbwlease1";
pub const MAX_LEASE_SECONDS: u64 = 30 * 24 * 60 * 60;
const MAX_LEASE_BYTES: usize = 8192;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LeasePayload {
    pub version: u64,
    pub key_id: String,
    pub installation_id: String,
    pub activation_nonce: String,
    pub issued_at: u64,
    pub expires_at: u64,
    pub entitlement: String,
}

fn valid_identifier(value: &str) -> bool {
    value.len() == 32 && value.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

impl LeasePayload {
    pub(crate) fn validate(&self) -> Result<(), LicenseError> {
        if self.version != 1 {
            return Err(LicenseError::UnsupportedVersion(self.version));
        }
        if !valid_identifier(&self.installation_id) || !valid_identifier(&self.activation_nonce) {
            return Err(LicenseError::Malformed("invalid installation ID or activation nonce"));
        }
        if self.issued_at >= self.expires_at
            || self.expires_at - self.issued_at > MAX_LEASE_SECONDS {
            return Err(LicenseError::Malformed("invalid lease lifetime"));
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Copy)]
pub struct LeaseContext<'a> {
    pub installation_id: &'a str,
    /// Required at activation/renewal; None only when revalidating the saved lease offline.
    pub expected_nonce: Option<&'a str>,
    pub clock: ClockContext,
    pub last_trust_version: u64,
    /// Explicit build-specific allowlist; no license may add capabilities to it.
    pub allowed_software_features: &'a [&'a str],
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct VerifiedLease {
    pub entitlement: VerifiedLicense,
    pub expires_at: u64,
    pub next_high_water: u64,
    pub trust_version: u64,
}

pub fn verify_lease(
    wire: &str,
    trust: &TrustStore,
    policy: &LicensePolicy,
    context: LeaseContext<'_>,
) -> Result<VerifiedLease, LicenseError> {
    if wire.len() > MAX_LEASE_BYTES {
        return Err(LicenseError::Malformed("lease too large"));
    }
    let mut parts = wire.split('.');
    let (Some(LEASE_PREFIX), Some(payload), Some(sig), None) =
        (parts.next(), parts.next(), parts.next(), parts.next()) else {
            return Err(LicenseError::Malformed("invalid lease format"));
        };
    let bytes = URL_SAFE_NO_PAD.decode(payload)
        .map_err(|_| LicenseError::Malformed("invalid lease encoding"))?;
    let signature = URL_SAFE_NO_PAD.decode(sig)
        .map_err(|_| LicenseError::Malformed("invalid lease signature encoding"))?;
    let signature = Signature::from_slice(&signature)
        .map_err(|_| LicenseError::Malformed("invalid lease signature length"))?;
    let lease: LeasePayload = serde_json::from_slice(&bytes)
        .map_err(|_| LicenseError::Malformed("invalid lease schema"))?;
    if serde_json::to_vec(&lease).map_err(|_| LicenseError::Malformed("invalid lease schema"))? != bytes {
        return Err(LicenseError::NonCanonicalPayload);
    }
    lease.validate()?;
    trust.require_not_rolled_back(context.last_trust_version)?;
    let key = trust.lookup(&lease.key_id)?;
    key.verifying_key.verify_strict(&bytes, &signature)
        .map_err(|_| LicenseError::BadSignature)?;
    if lease.installation_id != context.installation_id {
        return Err(LicenseError::Malformed("lease installation mismatch"));
    }
    if context.expected_nonce.is_some_and(|nonce| nonce != lease.activation_nonce) {
        return Err(LicenseError::Malformed("lease activation nonce mismatch"));
    }
    // A tolerated backwards clock step cannot extend a lease beyond the last observed time.
    let clock = ClockContext {
        now: context.clock.now.max(context.clock.high_water),
        high_water: context.clock.high_water,
    };
    if context.clock.high_water > context.clock.now.saturating_add(crate::ROLLBACK_TOLERANCE_SECS) {
        return Err(LicenseError::ClockRollback {
            observed: context.clock.now, high_water: context.clock.high_water,
        });
    }
    if lease.issued_at > context.clock.now {
        return Err(LicenseError::NotYetValid);
    }
    if clock.now >= lease.expires_at {
        return Err(LicenseError::Expired);
    }
    let entitlement = verify_token(&lease.entitlement, trust, policy, clock)?;
    if entitlement.key_id != lease.key_id || lease.expires_at > entitlement.expires_at {
        return Err(LicenseError::Malformed("lease entitlement binding mismatch"));
    }
    if let Some(feature) = entitlement.features.iter().find(|f| !context.allowed_software_features.contains(&f.as_str())) {
        return Err(LicenseError::UnknownFeature(feature.clone()));
    }
    Ok(VerifiedLease {
        entitlement, expires_at: lease.expires_at,
        next_high_water: clock.now, trust_version: trust.version(),
    })
}
