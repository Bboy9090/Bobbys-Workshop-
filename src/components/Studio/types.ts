export type StudioModuleId =
  | 'matrix-doctor'
  | 'pro-suite'
  | 'samsung'
  | 'multi-brand'
  | 'fastboot'
  | 'developer'
  | 'firmware'
  | 'apple'
  | 'jobs-bridge';

export interface StudioModuleDefinition {
  id: StudioModuleId;
  label: string;
  anchorId: string;
  badge?: string;
}

export const STUDIO_MODULES: StudioModuleDefinition[] = [
  { id: 'matrix-doctor', label: 'Connection Matrix & Doctor', anchorId: 'studio-matrix-doctor' },
  { id: 'pro-suite', label: 'BobFWTools Pro Suite', anchorId: 'studio-parity-ledger', badge: 'Parity' },
  { id: 'samsung', label: 'Samsung Servicing & Odin', anchorId: 'samsung-status' },
  { id: 'multi-brand', label: 'MTK / SPD / EDL & Multi-Brand', anchorId: 'safe-repair-workflows' },
  { id: 'fastboot', label: 'Fastboot & Partitions', anchorId: 'repair-center' },
  { id: 'developer', label: 'Developer Workbench & Logcat', anchorId: 'authorized-workflows' },
  { id: 'firmware', label: 'Firmware & Inventory Ledger', anchorId: 'repair-command-center' },
  { id: 'apple', label: 'Apple / iDevice Recovery', anchorId: 'studio-parity-ledger', badge: 'Parity' },
  { id: 'jobs-bridge', label: 'Audit Jobs, Notes & VM Bridge', anchorId: 'audit-jobs' },
];

export type StudioLogLevel = 'INFO' | 'CMD' | 'OK' | 'WARN' | 'ERR';

export interface StudioLogEntry {
  id: string;
  timestamp: string;
  level: StudioLogLevel;
  message: string;
}

export interface StudioTargetOption {
  id: string;
  label: string;
  transport: 'USB' | 'ADB' | 'MTP' | 'FASTBOOT';
  name: string;
  model: string;
  manufacturer: string;
  serial: string;
  vidPid: string;
  speed: string;
  platformHint: string;
  mode: string;
  evidenceSource: string;
  authorized?: boolean;
  usbUid?: string;
  adbSerial?: string;
}
