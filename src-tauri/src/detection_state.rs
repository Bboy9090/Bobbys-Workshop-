//! Read-only device observation reconciliation. Production callers must supply actual probe evidence.
//! This module never infers authorization or bootloader readiness from a USB VID/PID.
use serde::{Deserialize, Serialize};
use std::sync::{Mutex, OnceLock};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AdbState { Authorized, Unauthorized, Offline }

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceObservation {
    pub physical_uid: String,
    pub usb_present: bool,
    pub adb: Option<AdbState>,
    pub mtp_verified: bool,
    pub fastboot_verified: bool,
    /// Monotonic generation allocated when a scan starts, not wall-clock time.
    pub generation: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PrimaryState { Detached, UsbOnly, Mtp, AdbAuthorized, AdbUnauthorized, AdbOffline, Fastboot }

/// Authoritative serializable snapshot of a single bound device session.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceSessionSnapshot {
    pub physical_uid: String,
    pub generation: u64,
    pub usb_present: bool,
    pub primary_state: PrimaryState,
    pub adb: Option<AdbState>,
    pub mtp_verified: bool,
    pub fastboot_verified: bool,
}

impl DeviceObservation {
    pub fn primary_state(&self) -> PrimaryState {
        if !self.usb_present { return PrimaryState::Detached; }
        if self.fastboot_verified { return PrimaryState::Fastboot; }
        match self.adb {
            Some(AdbState::Authorized) => PrimaryState::AdbAuthorized,
            Some(AdbState::Unauthorized) => PrimaryState::AdbUnauthorized,
            Some(AdbState::Offline) => PrimaryState::AdbOffline,
            None if self.mtp_verified => PrimaryState::Mtp,
            None => PrimaryState::UsbOnly,
        }
    }

    pub fn to_snapshot(&self) -> DeviceSessionSnapshot {
        DeviceSessionSnapshot {
            physical_uid: self.physical_uid.clone(),
            generation: self.generation,
            usb_present: self.usb_present,
            primary_state: self.primary_state(),
            adb: self.adb,
            mtp_verified: self.mtp_verified,
            fastboot_verified: self.fastboot_verified,
        }
    }
}

/// Reject delayed scan results. A detach observation invalidates older in-flight probes.
pub fn reconcile(current: Option<DeviceObservation>, incoming: DeviceObservation) -> DeviceObservation {
    match current {
        Some(previous) if previous.physical_uid == incoming.physical_uid && previous.generation >= incoming.generation => previous,
        _ => incoming,
    }
}

/// A physical-UID keyed registry. Tokens never reset on reconnect, so an old
/// probe cannot commit into a new attachment epoch of the same USB location.
#[derive(Default)]
pub struct ObservationRegistry {
    entries: std::collections::HashMap<String, DeviceObservation>,
}
impl ObservationRegistry {
    pub fn observe_usb(&mut self, uid: &str, present: bool) -> DeviceObservation {
        let generation = self.entries.get(uid).map_or(1, |old| old.generation.saturating_add(1));
        let observation = DeviceObservation {
            physical_uid: uid.to_owned(), usb_present: present, adb: None,
            mtp_verified: false, fastboot_verified: false, generation,
        };
        self.entries.insert(uid.to_owned(), observation.clone());
        observation
    }
    pub fn commit_probe(&mut self, incoming: DeviceObservation) -> bool {
        match self.entries.get_mut(&incoming.physical_uid) {
            Some(current) if current.usb_present && incoming.usb_present && current.generation == incoming.generation => {
                *current = incoming;
                true
            }
            _ => false,
        }
    }

    pub fn reconcile_observation(&mut self, incoming: DeviceObservation) -> DeviceObservation {
        let uid = incoming.physical_uid.clone();
        let next = reconcile(self.entries.get(&uid).cloned(), incoming);
        self.entries.insert(uid, next.clone());
        next
    }
    pub fn state(&self, uid: &str) -> Option<PrimaryState> {
        self.entries.get(uid).map(DeviceObservation::primary_state)
    }

    pub fn snapshot(&self, uid: &str) -> Option<DeviceSessionSnapshot> {
        self.entries.get(uid).map(DeviceObservation::to_snapshot)
    }

    pub fn all_snapshots(&self) -> Vec<DeviceSessionSnapshot> {
        let mut out: Vec<DeviceSessionSnapshot> = self.entries.values().map(DeviceObservation::to_snapshot).collect();
        out.sort_by(|a, b| a.physical_uid.cmp(&b.physical_uid));
        out
    }

    pub fn validate_epoch(&self, uid: &str, expected_generation: u64) -> Result<DeviceSessionSnapshot, String> {
        let obs = self
            .entries
            .get(uid)
            .ok_or_else(|| format!("Unknown device session UID: {uid}"))?;
        if !obs.usb_present || obs.primary_state() == PrimaryState::Detached {
            return Err(format!("Device session {uid} is detached; reconnect and re-verify before execution."));
        }
        if obs.generation != expected_generation {
            return Err(format!(
                "Stale device session epoch for {uid}: expected generation {expected_generation}, current generation is {}.",
                obs.generation
            ));
        }
        Ok(obs.to_snapshot())
    }

    /// Synchronize USB attachment presence from an authoritative USB scan without
    /// bumping generation or clearing verified transport flags on already-attached devices.
    pub fn sync_usb_presence(&mut self, present_uids: &[String]) {
        let detached_uids: Vec<String> = self
            .entries
            .iter()
            .filter(|(uid, obs)| obs.usb_present && !present_uids.iter().any(|p| p == *uid))
            .map(|(uid, _)| uid.clone())
            .collect();

        for uid in detached_uids {
            self.observe_usb(&uid, false);
        }

        for uid in present_uids {
            let already_present = self.entries.get(uid).map_or(false, |obs| obs.usb_present);
            if !already_present {
                self.observe_usb(uid, true);
            }
        }
    }

    /// Synchronize verified ADB transport states (`adb:<serial>`) into the shared registry.
    pub fn sync_adb_states(&mut self, observations: &[(String, AdbState)]) {
        let active_keys: Vec<(String, AdbState)> = observations
            .iter()
            .map(|(serial, state)| (format!("adb:{serial}"), *state))
            .collect();

        let missing: Vec<String> = self
            .entries
            .iter()
            .filter(|(uid, obs)| {
                uid.starts_with("adb:")
                    && obs.usb_present
                    && !active_keys.iter().any(|(k, _)| k == *uid)
            })
            .map(|(uid, _)| uid.clone())
            .collect();

        for uid in missing {
            self.observe_usb(&uid, false);
        }

        for (key, adb_state) in active_keys {
            let current_matches = self
                .entries
                .get(&key)
                .map_or(false, |obs| obs.usb_present && obs.adb == Some(adb_state));
            if !current_matches {
                let mut next = self.observe_usb(&key, true);
                next.adb = Some(adb_state);
                let _ = self.commit_probe(next);
            }
        }
    }

    /// Synchronize verified Fastboot transport serials (`fastboot:<serial>`) into the shared registry.
    pub fn sync_fastboot_states(&mut self, serials: &[String]) {
        let active_keys: Vec<String> = serials
            .iter()
            .map(|serial| format!("fastboot:{serial}"))
            .collect();

        let missing: Vec<String> = self
            .entries
            .iter()
            .filter(|(uid, obs)| {
                uid.starts_with("fastboot:")
                    && obs.usb_present
                    && !active_keys.iter().any(|k| k == *uid)
            })
            .map(|(uid, _)| uid.clone())
            .collect();

        for uid in missing {
            self.observe_usb(&uid, false);
        }

        for key in active_keys {
            let current_matches = self
                .entries
                .get(&key)
                .map_or(false, |obs| obs.usb_present && obs.fastboot_verified);
            if !current_matches {
                let mut next = self.observe_usb(&key, true);
                next.fastboot_verified = true;
                let _ = self.commit_probe(next);
            }
        }
    }
}

static SHARED_REGISTRY: OnceLock<Mutex<ObservationRegistry>> = OnceLock::new();

pub fn shared_registry() -> &'static Mutex<ObservationRegistry> {
    SHARED_REGISTRY.get_or_init(|| Mutex::new(ObservationRegistry::default()))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn observation(generation: u64) -> DeviceObservation {
        DeviceObservation { physical_uid: "usb-location-1".into(), usb_present: true, adb: None, mtp_verified: false, fastboot_verified: false, generation }
    }
    #[test] fn usb_does_not_grant_authorization() { assert_eq!(observation(1).primary_state(), PrimaryState::UsbOnly); }
    #[test] fn unauthorized_blocks_authorized_state() { let mut x=observation(1); x.adb=Some(AdbState::Unauthorized); assert_eq!(x.primary_state(), PrimaryState::AdbUnauthorized); }
    #[test] fn mtp_can_coexist_with_adb() { let mut x=observation(1); x.mtp_verified=true; x.adb=Some(AdbState::Authorized); assert_eq!(x.primary_state(), PrimaryState::AdbAuthorized); assert!(x.mtp_verified); }
    #[test] fn fastboot_requires_verified_probe() { let mut x=observation(1); x.fastboot_verified=true; assert_eq!(x.primary_state(), PrimaryState::Fastboot); }
    #[test] fn late_probe_cannot_resurrect_detached_device() { let old=observation(1); let mut detached=observation(2); detached.usb_present=false; let state=reconcile(Some(detached.clone()),old); assert_eq!(state.primary_state(),PrimaryState::Detached); }
    #[test] fn newer_observation_replaces_older() { let mut newer=observation(3); newer.adb=Some(AdbState::Offline); assert_eq!(reconcile(Some(observation(2)),newer).primary_state(),PrimaryState::AdbOffline); }
    #[test] fn duplicate_generation_is_ignored() { let previous=observation(4); let mut duplicate=observation(4); duplicate.fastboot_verified=true; assert_eq!(reconcile(Some(previous),duplicate).primary_state(),PrimaryState::UsbOnly); }
}

#[cfg(test)]
mod registry_integration_tests {
    use super::*;
    #[test]
    fn late_probe_cannot_resurrect_after_disconnect_and_reconnect() {
        let mut registry = ObservationRegistry::default();
        let first = registry.observe_usb("port-1", true);
        registry.observe_usb("port-1", false);
        assert!(!registry.commit_probe(first.clone()));
        assert_eq!(registry.state("port-1"), Some(PrimaryState::Detached));
        let second = registry.observe_usb("port-1", true);
        assert!(second.generation > first.generation);
        let mut stale = first;
        stale.adb = Some(AdbState::Authorized);
        assert!(!registry.commit_probe(stale));
        assert_eq!(registry.state("port-1"), Some(PrimaryState::UsbOnly));
        let mut fresh = second;
        fresh.adb = Some(AdbState::Unauthorized);
        assert!(registry.commit_probe(fresh));
        assert_eq!(registry.state("port-1"), Some(PrimaryState::AdbUnauthorized));
    }
    #[test]
    fn detached_probe_is_never_accepted_as_authorization() {
        let mut registry = ObservationRegistry::default();
        let mut candidate = registry.observe_usb("port-2", true);
        candidate.usb_present = false;
        assert!(!registry.commit_probe(candidate));
    }

    #[test]
    fn multi_device_sessions_are_strictly_isolated() {
        let mut registry = ObservationRegistry::default();
        let mut dev_a = registry.observe_usb("usb-port-a", true);
        let mut dev_b = registry.observe_usb("usb-port-b", true);

        dev_a.adb = Some(AdbState::Authorized);
        dev_b.adb = Some(AdbState::Unauthorized);
        dev_b.fastboot_verified = false;

        assert!(registry.commit_probe(dev_a.clone()));
        assert!(registry.commit_probe(dev_b.clone()));

        assert_eq!(registry.state("usb-port-a"), Some(PrimaryState::AdbAuthorized));
        assert_eq!(registry.state("usb-port-b"), Some(PrimaryState::AdbUnauthorized));

        // Detaching A never disturbs B's session or generation
        registry.observe_usb("usb-port-a", false);
        assert_eq!(registry.state("usb-port-a"), Some(PrimaryState::Detached));
        assert_eq!(registry.state("usb-port-b"), Some(PrimaryState::AdbUnauthorized));
        assert!(registry.validate_epoch("usb-port-b", dev_b.generation).is_ok());
    }

    #[test]
    fn validate_epoch_rejects_stale_and_detached_and_wrong_device() {
        let mut registry = ObservationRegistry::default();
        let epoch1 = registry.observe_usb("usb-port-x", true);
        assert!(registry.validate_epoch("usb-port-x", epoch1.generation).is_ok());
        assert!(registry.validate_epoch("usb-port-unknown", epoch1.generation).is_err());

        // Disconnect and reconnect advances generation and invalidates epoch1
        registry.observe_usb("usb-port-x", false);
        assert!(registry.validate_epoch("usb-port-x", epoch1.generation).is_err());

        let epoch2 = registry.observe_usb("usb-port-x", true);
        assert!(epoch2.generation > epoch1.generation);
        assert!(registry.validate_epoch("usb-port-x", epoch1.generation).is_err());
        assert!(registry.validate_epoch("usb-port-x", epoch2.generation).is_ok());
    }

    #[test]
    fn sync_usb_presence_preserves_existing_epoch_and_detaches_missing() {
        let mut registry = ObservationRegistry::default();
        let mut dev_a = registry.observe_usb("uid-a", true);
        dev_a.adb = Some(AdbState::Authorized);
        assert!(registry.commit_probe(dev_a.clone()));

        // Rescan with uid-a still present + uid-b newly attached
        registry.sync_usb_presence(&["uid-a".to_string(), "uid-b".to_string()]);
        assert_eq!(registry.state("uid-a"), Some(PrimaryState::AdbAuthorized));
        assert!(registry.validate_epoch("uid-a", dev_a.generation).is_ok());
        assert_eq!(registry.state("uid-b"), Some(PrimaryState::UsbOnly));

        // Rescan with uid-a removed
        registry.sync_usb_presence(&["uid-b".to_string()]);
        assert_eq!(registry.state("uid-a"), Some(PrimaryState::Detached));
        assert!(registry.validate_epoch("uid-a", dev_a.generation).is_err());
        assert_eq!(registry.state("uid-b"), Some(PrimaryState::UsbOnly));
    }

    #[test]
    fn sync_adb_and_fastboot_states_track_authorization_and_detachment() {
        let mut registry = ObservationRegistry::default();
        registry.sync_adb_states(&[
            ("SER1".to_string(), AdbState::Unauthorized),
            ("SER2".to_string(), AdbState::Authorized),
        ]);
        assert_eq!(registry.state("adb:SER1"), Some(PrimaryState::AdbUnauthorized));
        assert_eq!(registry.state("adb:SER2"), Some(PrimaryState::AdbAuthorized));

        // Authorization upgrade on SER1 advances epoch and transitions state
        let ser1_prev_gen = registry.snapshot("adb:SER1").unwrap().generation;
        registry.sync_adb_states(&[
            ("SER1".to_string(), AdbState::Authorized),
            ("SER2".to_string(), AdbState::Authorized),
        ]);
        assert_eq!(registry.state("adb:SER1"), Some(PrimaryState::AdbAuthorized));
        assert!(registry.validate_epoch("adb:SER1", ser1_prev_gen).is_err());

        // Fastboot sync
        registry.sync_fastboot_states(&["FB1".to_string()]);
        assert_eq!(registry.state("fastboot:FB1"), Some(PrimaryState::Fastboot));

        // Detach fastboot
        registry.sync_fastboot_states(&[]);
        assert_eq!(registry.state("fastboot:FB1"), Some(PrimaryState::Detached));
    }
}
