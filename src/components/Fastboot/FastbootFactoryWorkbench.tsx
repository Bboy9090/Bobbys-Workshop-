import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';

export type FastbootFlashStage =
  | 'bootloader'
  | 'radio'
  | 'super_empty'
  | 'core_partition'
  | 'nested_archive';

export type TargetAbSlot = 'a' | 'b' | 'all';

export interface FastbootPartitionStep {
  order: number;
  stage: FastbootFlashStage;
  partition_name: string;
  ab_slotted: boolean;
  file_name: string;
  file_path: string;
  size_bytes: number;
  sha256_hex: string;
}

export interface AndroidInfoRequirements {
  board: string | null;
  version_bootloader: string | null;
  version_baseband: string | null;
  raw_requirements: Record<string, string>;
}

export interface FastbootFactoryManifest {
  valid: boolean;
  bundle_dir: string;
  requirements: AndroidInfoRequirements;
  supports_ab_slots: boolean;
  nested_image_zip: string | null;
  steps: FastbootPartitionStep[];
  total_payload_bytes: number;
  errors: string[];
  warnings: string[];
}

export interface ConnectedFastbootTarget {
  serial: string;
  product?: string;
  current_slot?: 'a' | 'b' | string;
  version_bootloader?: string;
  version_baseband?: string;
  unlocked?: boolean;
}

export interface StagedFastbootPlan {
  manifest: FastbootFactoryManifest;
  targetSlot: TargetAbSlot;
  resolvedSteps: {
    order: number;
    stage: FastbootFlashStage;
    target_partition: string;
    file_path: string;
    sha256_hex: string;
  }[];
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function stageBadge(stage: FastbootFlashStage): { label: string; className: string } {
  switch (stage) {
    case 'bootloader':
      return { label: 'BOOTLOADER', className: 'border-red-500/30 bg-red-500/15 text-red-300' };
    case 'radio':
      return { label: 'RADIO / MODEM', className: 'border-purple-500/30 bg-purple-500/15 text-purple-300' };
    case 'super_empty':
      return { label: 'SUPER LAYOUT', className: 'border-sky-500/30 bg-sky-500/15 text-sky-300' };
    case 'nested_archive':
      return { label: 'IMAGE ZIP', className: 'border-amber-500/30 bg-amber-500/15 text-amber-300' };
    default:
      return { label: 'CORE IMAGE', className: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300' };
  }
}

export function FastbootFactoryWorkbench({
  connectedDevice,
  onStagePlan,
}: {
  connectedDevice?: ConnectedFastbootTarget | null;
  onStagePlan?: (plan: StagedFastbootPlan) => void;
}) {
  const [bundleDir, setBundleDir] = useState<string>('');
  const [computeHashes, setComputeHashes] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const [manifest, setManifest] = useState<FastbootFactoryManifest | null>(null);
  const [targetSlot, setTargetSlot] = useState<TargetAbSlot>('a');
  const [overrideBoardMismatch, setOverrideBoardMismatch] = useState<boolean>(false);

  async function parseDirectory(dirPath: string, withHashes = computeHashes) {
    if (!dirPath) return;
    setLoading(true);
    setOverrideBoardMismatch(false);
    try {
      const res = await invoke<FastbootFactoryManifest>('fastboot_parse_factory_bundle', {
        bundleDirectory: dirPath,
        computeHashes: withHashes,
      });
      setManifest(res);
      if (connectedDevice?.current_slot === 'b') {
        setTargetSlot('b');
      } else {
        setTargetSlot('a');
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleSelectFactoryFolder() {
    const picked = await open({
      directory: true,
      multiple: false,
      title: 'Select Extracted Fastboot Factory Image Directory',
    });
    if (typeof picked === 'string') {
      setBundleDir(picked);
      await parseDirectory(picked);
    }
  }

  const requiredBoard = manifest?.requirements.board?.trim().toLowerCase() ?? null;
  const detectedProduct = connectedDevice?.product?.trim().toLowerCase() ?? null;
  const boardCheckState: 'match' | 'mismatch' | 'unverified' = !requiredBoard
    ? 'unverified'
    : !detectedProduct
      ? 'unverified'
      : requiredBoard.split('|').includes(detectedProduct)
        ? 'match'
        : 'mismatch';

  const resolvedSteps =
    manifest?.steps.map((step) => {
      let targetPartition = step.partition_name;
      if (step.ab_slotted && step.stage !== 'nested_archive') {
        targetPartition =
          targetSlot === 'all' ? `${step.partition_name}_a + _b` : `${step.partition_name}_${targetSlot}`;
      }
      return {
        order: step.order,
        stage: step.stage,
        target_partition: targetPartition,
        file_path: step.file_path,
        sha256_hex: step.sha256_hex,
      };
    }) ?? [];

  const canStage =
    Boolean(manifest?.valid) && (boardCheckState !== 'mismatch' || overrideBoardMismatch);

  function handleStageClick() {
    if (!manifest || !canStage) return;
    onStagePlan?.({
      manifest,
      targetSlot,
      resolvedSteps,
    });
  }

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-6 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-bold text-white">A/B Fastboot Factory Image Workbench</h2>
          <p className="mt-1 text-xs text-slate-400">
            Inspect extracted factory firmware folders, validate <code className="text-slate-300">android-info.txt</code>{' '}
            board constraints, verify SHA-256 digests, and target slot A or slot B.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={computeHashes}
              onChange={(e) => {
                setComputeHashes(e.target.checked);
                if (bundleDir) void parseDirectory(bundleDir, e.target.checked);
              }}
              className="rounded border-slate-700 bg-slate-950 text-amber-500"
            />
            Compute SHA-256 Digests
          </label>
          <button
            type="button"
            onClick={handleSelectFactoryFolder}
            disabled={loading}
            className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
          >
            {loading ? 'Scanning Images...' : 'Select Factory Folder'}
          </button>
        </div>
      </div>

      {manifest && (
        <div className="mt-4 grid gap-4 rounded-xl border border-slate-800 bg-slate-950 p-4 md:grid-cols-2">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Board &amp; Bootloader Preflight
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                  boardCheckState === 'match'
                    ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                    : boardCheckState === 'mismatch'
                      ? 'border-red-500/30 bg-red-500/15 text-red-300'
                      : 'border-amber-500/30 bg-amber-500/15 text-amber-300'
                }`}
              >
                {boardCheckState === 'match'
                  ? 'BOARD MATCHED'
                  : boardCheckState === 'mismatch'
                    ? 'BOARD MISMATCH'
                    : 'AWAITING DEVICE / INFO'}
              </span>
            </div>
            <div className="mt-2.5 space-y-1 text-xs text-slate-300">
              <div>
                Required Board (<code className="text-slate-400">android-info.txt</code>):{' '}
                <strong className="font-mono text-amber-300">{manifest.requirements.board ?? 'Not specified'}</strong>
              </div>
              <div>
                Connected Fastboot Product:{' '}
                <strong className="font-mono text-white">{connectedDevice?.product ?? 'No Fastboot target bound'}</strong>
                {connectedDevice?.current_slot && (
                  <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-emerald-300">
                    active: _{connectedDevice.current_slot}
                  </span>
                )}
              </div>
              {manifest.requirements.version_bootloader && (
                <div>
                  Min Bootloader: <code className="text-slate-200">{manifest.requirements.version_bootloader}</code>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col justify-between border-t border-slate-800 pt-3 md:border-l md:border-t-0 md:pl-4 md:pt-0">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Target A/B Partition Slot
              </span>
              <p className="mt-1 text-xs text-slate-400">
                {manifest.supports_ab_slots
                  ? 'Select which slot receives slotted partitions (boot, init_boot, vendor_boot, vbmeta, dtbo).'
                  : 'Single-slot / non-A/B partition layout detected.'}
              </p>
            </div>
            <div className="mt-3 inline-flex rounded-lg border border-slate-800 bg-slate-900 p-1">
              {(
                [
                  { id: 'a', label: 'Slot A (_a)' },
                  { id: 'b', label: 'Slot B (_b)' },
                  { id: 'all', label: 'Both Slots (_a + _b)' },
                ] as { id: TargetAbSlot; label: string }[]
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  disabled={!manifest.supports_ab_slots && option.id !== 'a'}
                  onClick={() => setTargetSlot(option.id)}
                  className={`flex-1 rounded-md px-3 py-1.5 font-mono text-xs font-semibold transition ${
                    targetSlot === option.id
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-white disabled:opacity-35'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {manifest?.errors.map((err) => (
        <div key={err} role="alert" className="mt-3 rounded-lg border-l-4 border-red-500 bg-red-950/40 px-4 py-2.5 text-xs text-red-200">
          <strong>Error:</strong> {err}
        </div>
      ))}

      {manifest?.warnings.map((warn) => (
        <div key={warn} className="mt-3 rounded-lg border-l-4 border-amber-500 bg-amber-950/30 px-4 py-2.5 text-xs text-amber-200">
          <strong>Notice:</strong> {warn}
        </div>
      ))}

      {boardCheckState === 'mismatch' && (
        <div role="alert" className="mt-3 rounded-lg border border-red-500/40 bg-red-950/40 p-3 text-xs text-red-200">
          <p>
            <strong>Board Mismatch Blocked:</strong> Firmware expects board{' '}
            <code className="font-bold text-white">{manifest?.requirements.board}</code>, but connected device reported{' '}
            <code className="font-bold text-white">{connectedDevice?.product}</code>.
          </p>
          <label className="mt-2 flex cursor-pointer items-center gap-2 text-red-100">
            <input
              type="checkbox"
              checked={overrideBoardMismatch}
              onChange={(e) => setOverrideBoardMismatch(e.target.checked)}
              className="rounded border-red-400 bg-slate-950"
            />
            Override board mismatch guard (advanced bench use only)
          </label>
        </div>
      )}

      {manifest && manifest.steps.length > 0 && (
        <div className="mt-5 overflow-x-auto rounded-lg border border-slate-800">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950 text-slate-400">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">Stage</th>
                <th className="px-3 py-2">Target Partition</th>
                <th className="px-3 py-2">File</th>
                <th className="px-3 py-2">Size</th>
                <th className="px-3 py-2">SHA-256</th>
              </tr>
            </thead>
            <tbody>
              {manifest.steps.map((step, i) => {
                const badge = stageBadge(step.stage);
                const resolved = resolvedSteps[i];
                return (
                  <tr key={`${step.order}-${step.file_name}`} className="border-t border-slate-800 bg-slate-950/50">
                    <td className="px-3 py-2 font-mono text-slate-400">{step.order}</td>
                    <td className="px-3 py-2">
                      <span className={`rounded border px-2 py-0.5 text-[10px] font-bold ${badge.className}`}>
                        {badge.label}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-amber-300">{resolved?.target_partition}</td>
                    <td className="px-3 py-2 font-mono text-slate-200">{step.file_name}</td>
                    <td className="px-3 py-2">{formatBytes(step.size_bytes)}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-400">
                      {step.sha256_hex ? `${step.sha256_hex.slice(0, 16)}…` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {manifest && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 pt-4 text-xs">
          <span className="text-slate-400">
            Total Payload: <strong className="text-white">{formatBytes(manifest.total_payload_bytes)}</strong> •{' '}
            {manifest.steps.length} step(s)
          </span>
          <button
            type="button"
            disabled={!canStage}
            onClick={handleStageClick}
            className="rounded-lg bg-amber-500 px-5 py-2.5 font-bold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Stage Ordered Fastboot Flash Plan
          </button>
        </div>
      )}
    </section>
  );
}
