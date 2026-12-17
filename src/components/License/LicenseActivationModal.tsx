import React, { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';

export interface LicenseState {
  active: boolean;
  tier: 'community' | 'bench_pro' | 'shop_floor';
  license_key_masked: string;
  instance_id: string;
  machine_id: string;
  customer_email: string;
  verified_at_unix: number;
}

export function LicenseActivationModal({
  open,
  onClose,
  onActivated,
}: {
  open: boolean;
  onClose: () => void;
  onActivated: (state: LicenseState) => void;
}) {
  const [keyInput, setKeyInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const state = await invoke<LicenseState>('license_activate', { licenseKey: keyInput });
      onActivated(state);
      onClose();
    } catch (err) {
      setError(typeof err === 'string' ? err : 'Activation failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-xl border border-slate-700 bg-slate-900 p-6 text-slate-100 shadow-2xl"
      >
        <h2 className="text-lg font-bold text-white">Activate BobFWTools License</h2>
        <p className="mt-1 text-xs text-slate-400">
          Unlocks Qualified Fastboot Flash, Samsung service bundles, EDL 9008 enrollment, and Driver Binding rollback
          with 30-day offline bench caching.
        </p>
        <label className="mt-4 block text-xs font-semibold uppercase tracking-wider text-slate-400">
          License Key
          <input
            type="text"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder="XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX"
            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-amber-300 focus:border-amber-500 focus:outline-none"
            required
          />
        </label>
        {error && (
          <p className="mt-3 rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">{error}</p>
        )}
        <div className="mt-5 flex items-center justify-between gap-3">
          <a
            href="https://bobfwtools.com/#pricing"
            target="_blank"
            rel="noreferrer"
            className="text-xs font-semibold text-amber-400 hover:underline"
          >
            Need a key? Get Bench Pro &rarr;
          </a>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded-lg px-3 py-2 text-xs text-slate-300 hover:text-white">
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              {submitting ? 'Activating...' : 'Activate Key'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
