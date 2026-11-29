//! Deterministic, entirely offline PIT-query orchestration simulation.
//! No USB/ADB/Odin handles, packets, or device commands are used here.
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Scenario { Success, Timeout, Disconnect, Cancelled, StaleSession }

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SimulationResult {
    pub simulated: bool,
    pub transport_not_opened: bool,
    pub no_usb_write_attempted: bool,
    pub outcome: &'static str,
    pub query_verified_on_hardware: bool,
}

pub fn simulate(scenario: Scenario) -> SimulationResult {
    let outcome = match scenario {
        Scenario::Success => "simulated_success",
        Scenario::Timeout => "timeout_injected",
        Scenario::Disconnect => "disconnect_injected",
        Scenario::Cancelled => "cancelled",
        Scenario::StaleSession => "stale_session_rejected",
    };
    SimulationResult {
        simulated: true,
        transport_not_opened: true,
        no_usb_write_attempted: true,
        outcome,
        query_verified_on_hardware: false,
    }
}

#[tauri::command]
pub fn simulate_samsung_pit_query(scenario: Scenario) -> SimulationResult {
    simulate(scenario)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn all_scenarios_remain_offline_and_fail_closed() {
        for scenario in [Scenario::Success, Scenario::Timeout, Scenario::Disconnect, Scenario::Cancelled, Scenario::StaleSession] {
            let result = simulate(scenario);
            assert!(result.simulated && result.transport_not_opened && result.no_usb_write_attempted);
            assert!(!result.query_verified_on_hardware);
        }
    }
    #[test]
    fn failure_outcomes_are_distinct() {
        assert_eq!(simulate(Scenario::Timeout).outcome, "timeout_injected");
        assert_eq!(simulate(Scenario::Disconnect).outcome, "disconnect_injected");
        assert_eq!(simulate(Scenario::Cancelled).outcome, "cancelled");
        assert_eq!(simulate(Scenario::StaleSession).outcome, "stale_session_rejected");
    }
}
