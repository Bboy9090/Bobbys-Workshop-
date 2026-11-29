import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';

type Scenario = 'success' | 'timeout' | 'disconnect' | 'cancelled' | 'stale_session';
type SimulationResult = {
  simulated: boolean;
  transportNotOpened: boolean;
  noUsbWriteAttempted: boolean;
  outcome: string;
  queryVerifiedOnHardware: boolean;
};

export function SamsungPitSimulationPanel() {
  const [scenario, setScenario] = useState<Scenario>('success');
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const response = await invoke<SimulationResult>('simulate_samsung_pit_query', { scenario });
      if (!response.simulated || !response.transportNotOpened || !response.noUsbWriteAttempted || response.queryVerifiedOnHardware) {
        throw new Error('Simulation safety contract violated');
      }
      setResult(response);
    } catch (cause) {
      setError(String(cause));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Offline Samsung PIT simulation" className="rounded border border-slate-700 bg-slate-900 p-4 space-y-3">
      <h2 className="text-sm font-semibold">Samsung PIT workflow — offline simulation</h2>
      <p className="text-xs text-slate-400">No USB connection, handshake, PIT request, or firmware write occurs. This does not verify device compatibility.</p>
      <label className="block text-xs" htmlFor="pit-scenario">Injected scenario</label>
      <select id="pit-scenario" className="rounded bg-slate-800 p-2 text-sm" value={scenario} onChange={event => setScenario(event.target.value as Scenario)} disabled={busy}>
        <option value="success">Simulated success</option>
        <option value="timeout">Timeout</option>
        <option value="disconnect">Disconnect</option>
        <option value="cancelled">Cancellation</option>
        <option value="stale_session">Stale session</option>
      </select>
      <button type="button" onClick={() => void run()} disabled={busy} className="ml-3 rounded bg-cyan-700 px-3 py-2 text-xs text-white disabled:opacity-50">{busy ? 'Simulating…' : 'Run offline simulation'}</button>
      {result && <p role="status" className="text-xs text-cyan-300">Outcome: {result.outcome}. Transport unopened; USB writes: zero; hardware verification: none.</p>}
      {error && <p role="alert" className="text-xs text-rose-400">{error}</p>}
    </section>
  );
}
