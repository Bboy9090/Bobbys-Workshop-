import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';

export type OdinSlot = 'BL' | 'AP' | 'CP' | 'CSC' | 'HOME_CSC' | 'PIT';

export interface TarEntryInfo {
  name: string;
  size_bytes: number;
  data_offset_bytes: number;
  is_sparse_ext4: boolean;
  is_lz4: boolean;
  is_pit: boolean;
}

export interface SamsungSlotPackage {
  slot: OdinSlot;
  file_path: string;
  file_name: string;
  total_size_bytes: number;
  has_md5_footer: boolean;
  md5_verified: boolean;
  expected_md5: string | null;
  computed_md5: string | null;
  tar_payload_bytes: number;
  entries: TarEntryInfo[];
  contains_pit: boolean;
  wipes_userdata: boolean;
}

export interface SamsungManifestValidation {
  valid: boolean;
  model_hint: string | null;
  build_hint: string | null;
  wipes_userdata: boolean;
  has_pit: boolean;
  slots: Partial<Record<OdinSlot, SamsungSlotPackage>>;
  errors: string[];
  warnings: string[];
}

const SLOT_ORDER: { key: OdinSlot; title: string; subtitle: string }[] = [
  { key: 'BL', title: 'BL — Bootloader', subtitle: 'sboot.bin, param, up_param' },
  { key: 'AP', title: 'AP — System & Kernel', subtitle: 'boot, init_boot, vendor_boot, super.img' },
  { key: 'CP', title: 'CP — Modem / Baseband', subtitle: 'modem.bin, modem_debug.bin' },
  { key: 'CSC', title: 'CSC — Carrier + PIT (Wipes Data)', subtitle: 'Repartitions & switches carrier/region CSC' },
  { key: 'HOME_CSC', title: 'HOME_CSC — Carrier Update (Keep Data)', subtitle: 'Updates carrier/region without wiping userdata' },
];

function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

export function OdinSlotWorkbench({
  onBundleReady,
}: {
  onBundleReady?: (validation: SamsungManifestValidation) => void;
}) {
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [verifyMd5, setVerifyMd5] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [validation, setValidation] = useState<SamsungManifestValidation | null>(null);
  const [wipeAcknowledged, setWipeAcknowledged] = useState<boolean>(false);
  const [expandedSlot, setExpandedSlot] = useState<OdinSlot | null>('AP');

  async function inspectPaths(paths: string[], checkMd5 = verifyMd5) {
    if (paths.length === 0) return;
    setLoading(true);
    setWipeAcknowledged(false);
    try {
      const res = await invoke<SamsungManifestValidation>('samsung_parse_bundle_slots', {
        directoryOrFiles: paths,
        verifyMd5: checkMd5,
      });
      setValidation(res);
      if (res.valid && onBundleReady) {
        onBundleReady(res);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleSelectFolder() {
    const picked = await open({
      directory: true,
      multiple: false,
      title: 'Select Extracted Samsung Firmware Folder',
    });
    if (typeof picked === 'string') {
      const next = [picked];
      setSelectedPaths(next);
      await inspectPaths(next);
    }
  }

  async function handleSelectFiles() {
    const picked = await open({
      directory: false,
      multiple: true,
      title: 'Select BL / AP / CP / CSC / HOME_CSC Archives',
      filters: [{ name: 'Samsung Odin Packages', extensions: ['md5', 'tar', 'pit'] }],
    });
    if (Array.isArray(picked) && picked.length > 0) {
      setSelectedPaths(picked);
      await inspectPaths(picked);
    }
  }

  function handleRemoveSlot(slotToRemove: OdinSlot) {
    if (!validation) return;
    const remaining = Object.values(validation.slots)
      .filter((pkg): pkg is SamsungSlotPackage => Boolean(pkg) && pkg.slot !== slotToRemove)
      .map((pkg) => pkg.file_path);
    setSelectedPaths(remaining);
    if (remaining.length === 0) {
      setValidation(null);
    } else {
      void inspectPaths(remaining);
    }
  }

  const canStageBundle =
    Boolean(validation?.valid) && (!validation?.wipes_userdata || wipeAcknowledged);

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-6 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-bold text-white">Samsung Multi-Slot Odin Package Inspector</h2>
          <p className="mt-1 text-xs text-slate-400">
            Load a firmware folder or pick individual BL, AP, CP, and CSC / HOME_CSC archives to verify MD5 trailers,
            partition headers, and PIT repartition flags.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={verifyMd5}
              onChange={(e) => {
                setVerifyMd5(e.target.checked);
                if (selectedPaths.length > 0) void inspectPaths(selectedPaths, e.target.checked);
              }}
              className="rounded border-slate-700 bg-slate-950 text-amber-500"
            />
            Verify .tar.md5 Checksums
          </label>
          <button
            type="button"
            onClick={handleSelectFolder}
            disabled={loading}
            className="rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
          >
            {loading ? 'Inspecting...' : 'Load Firmware Folder'}
          </button>
          <button
            type="button"
            onClick={handleSelectFiles}
            disabled={loading}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:border-slate-500 disabled:opacity-50"
          >
            Pick Slot Files
          </button>
        </div>
      </div>

      {validation && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950 px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <span>
              Model Prefix: <strong className="font-mono text-amber-400">{validation.model_hint ?? 'Unknown'}</strong>
            </span>
            <span>
              AP Build: <strong className="font-mono text-slate-200">{validation.build_hint ?? 'Not loaded'}</strong>
            </span>
            <span>
              Data Mode:{' '}
              <strong className={validation.wipes_userdata ? 'text-red-400' : 'text-emerald-400'}>
                {validation.wipes_userdata ? 'FULL REPARTITION / WIPE (CSC/PIT)' : 'PRESERVE USERDATA (HOME_CSC)'}
              </strong>
            </span>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 font-semibold ${
              validation.valid
                ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                : 'border border-red-500/30 bg-red-500/15 text-red-300'
            }`}
          >
            {validation.valid ? 'BUNDLE VALIDATED' : 'VALIDATION ERRORS'}
          </span>
        </div>
      )}

      {validation?.errors.map((err) => (
        <div key={err} role="alert" className="mt-3 rounded-lg border-l-4 border-red-500 bg-red-950/40 px-4 py-2.5 text-xs text-red-200">
          <strong>Error:</strong> {err}
        </div>
      ))}

      {validation?.warnings.map((warn) => (
        <div key={warn} className="mt-3 rounded-lg border-l-4 border-amber-500 bg-amber-950/30 px-4 py-2.5 text-xs text-amber-200">
          <strong>Notice:</strong> {warn}
        </div>
      ))}

      <div className="mt-5 space-y-3">
        {SLOT_ORDER.map(({ key, title, subtitle }) => {
          const pkg = validation?.slots[key];
          const isExpanded = expandedSlot === key && Boolean(pkg);
          return (
            <div
              key={key}
              className={`rounded-lg border transition ${
                pkg ? 'border-slate-700 bg-slate-950' : 'border-slate-800/70 bg-slate-950/40'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="flex items-center gap-3">
                  <span
                    className={`inline-flex w-20 justify-center rounded px-2 py-1 font-mono text-xs font-bold ${
                      pkg ? 'border border-amber-500/30 bg-amber-500/20 text-amber-300' : 'bg-slate-800 text-slate-500'
                    }`}
                  >
                    {key}
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-white">{pkg ? pkg.file_name : title}</div>
                    <div className="text-xs text-slate-400">
                      {pkg ? `${formatBytes(pkg.total_size_bytes)} • ${pkg.entries.length} partition image(s)` : subtitle}
                    </div>
                  </div>
                </div>
                {pkg && (
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                        pkg.md5_verified ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {pkg.has_md5_footer ? (pkg.md5_verified ? 'MD5 OK' : 'MD5 UNVERIFIED') : 'RAW TAR'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setExpandedSlot(isExpanded ? null : key)}
                      className="rounded border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
                    >
                      {isExpanded ? 'Hide Partitions' : 'Partitions'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveSlot(key)}
                      className="rounded px-2 py-1 text-xs text-slate-400 hover:text-red-400"
                      title="Remove slot from bundle"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>

              {isExpanded && pkg && (
                <div className="border-t border-slate-800 px-4 py-3">
                  <table className="w-full text-left text-xs text-slate-300">
                    <thead>
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-1.5">Partition Image</th>
                        <th className="py-1.5">Size</th>
                        <th className="py-1.5">Format Flags</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pkg.entries.map((entry) => (
                        <tr key={entry.name} className="border-b border-slate-900">
                          <td className="py-1.5 font-mono text-amber-200">{entry.name}</td>
                          <td className="py-1.5">{formatBytes(entry.size_bytes)}</td>
                          <td className="space-x-1.5 py-1.5">
                            {entry.is_lz4 && <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-300">LZ4</span>}
                            {entry.is_sparse_ext4 && (
                              <span className="rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] text-purple-300">SPARSE EXT4</span>
                            )}
                            {entry.is_pit && (
                              <span className="rounded bg-red-500/15 px-1.5 py-0.5 text-[10px] text-red-300">PIT TABLE</span>
                            )}
                            {!entry.is_lz4 && !entry.is_sparse_ext4 && !entry.is_pit && (
                              <span className="text-slate-500">RAW BINARY</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {validation && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 pt-4">
          {validation.wipes_userdata ? (
            <label className="flex cursor-pointer items-center gap-2 text-xs text-red-300">
              <input
                type="checkbox"
                checked={wipeAcknowledged}
                onChange={(e) => setWipeAcknowledged(e.target.checked)}
                className="rounded border-red-500 bg-slate-950 text-red-500"
              />
              I confirm customer backup is complete and authorize full PIT/CSC userdata erasure.
            </label>
          ) : (
            <span className="text-xs text-emerald-400">Safe carrier/region mode: userdata partition will be preserved.</span>
          )}
          <button
            type="button"
            disabled={!canStageBundle}
            onClick={() => validation && onBundleReady?.(validation)}
            className="rounded-lg bg-amber-500 px-5 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Stage Validated Samsung Service Bundle
          </button>
        </div>
      )}
    </section>
  );
}
