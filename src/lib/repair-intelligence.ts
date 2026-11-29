import type { UsbDeviceRecord, AdbDeviceRecord } from './desktop';

export type ConnectedTarget = {
  key: string;
  label: string;
  manufacturer: string | null;
  model: string | null;
  serial: string | null;
  vendorId: number | null;
  productId: number | null;
  modes: string[];
  transports: string[];
  authorized: boolean;
  evidence: string[];
};

// Conservative device-family registry. USB VID identifies a vendor or chipset,
// never an exact retail model. Hardware model always requires verified evidence.
export type DeviceRegistryEntry = {vendorId: number; maker: string; knownModes: string[]; source: 'built-in'};
export const DEVICE_VENDOR_REGISTRY: readonly DeviceRegistryEntry[] = [
  { vendorId: 0x04e8, maker: 'Samsung', knownModes: ['android', 'download'], source: 'built-in' },
  { vendorId: 0x22b8, maker: 'Motorola', knownModes: ['android', 'fastboot'], source: 'built-in' },
  { vendorId: 0x18d1, maker: 'Google', knownModes: ['android', 'fastboot'], source: 'built-in' },
  { vendorId: 0x2717, maker: 'Xiaomi', knownModes: ['android', 'fastboot'], source: 'built-in' },
  { vendorId: 0x2a70, maker: 'OnePlus', knownModes: ['android', 'fastboot'], source: 'built-in' },
  { vendorId: 0x0e8d, maker: 'MediaTek', knownModes: ['preloader', 'brom'], source: 'built-in' },
  { vendorId: 0x05c6, maker: 'Qualcomm', knownModes: ['edl'], source: 'built-in' },
  { vendorId: 0x05ac, maker: 'Apple', knownModes: ['recovery', 'dfu'], source: 'built-in' },
] as const;
export function identifyVendor(vendorId: number): string | null {
  return DEVICE_VENDOR_REGISTRY.find(v => v.vendorId === vendorId)?.maker ?? null;
}

export function normalizeSerial(s: string | null | undefined): string | null {
  const trimmed = s?.trim().toUpperCase() ?? '';
  return trimmed && trimmed !== 'UNKNOWN' && trimmed !== 'N/A' ? trimmed : null;
}

export function identifyConnectedTargets(usb: UsbDeviceRecord[], adb: AdbDeviceRecord[]): ConnectedTarget[] {
  const targets: ConnectedTarget[] = [];
  for (const device of usb.filter(d => d.platformHint.startsWith('android-') || d.vendorId === 0x05ac && /recovery|dfu/i.test(d.mode))) {
    const serial = normalizeSerial(device.serialNumber);
    const manufacturer = device.manufacturer?.trim() || identifyVendor(device.vendorId) || null;
    targets.push({
      key: device.deviceUid, label: device.productName || manufacturer || 'Connected device',
      manufacturer, model: null, serial, vendorId: device.vendorId, productId: device.productId,
      modes: [device.mode], transports: ['usb'], authorized: false,
      evidence: [device.evidenceSource],
    });
  }
  for (const item of adb) {
    const serial = normalizeSerial(item.serial);
    // Only merge on a strong exact serial match. Never merge by vendor/model/USB location.
    // Never join ADB to an ambiguous USB serial shared by multiple records.
    const candidates = serial ? targets.filter(t => t.serial === serial) : [];
    const match = candidates.length === 1 ? candidates[0] : undefined;
    if (match) {
      match.transports.push('adb');
      match.modes.push(item.state);
      match.authorized = item.authorized;
      match.evidence.push(item.evidenceSource);
    } else {
      targets.push({
        key: 'adb:' + item.serial, label: 'Android device (ADB)',
        manufacturer: null, model: null, serial, vendorId: null, productId: null,
        modes: [item.state], transports: ['adb'], authorized: item.authorized,
        evidence: [item.evidenceSource],
      });
    }
  }
  return targets;
}

export type FirmwareEvidence = {
  filename: string;
  model: string | null;
  binaryRevision: number | null;
  family: 'samsung-slot' | 'android-ota' | 'android-image' | 'apple-ipsw' | 'unknown';
  slot: 'BL' | 'AP' | 'CP' | 'CSC' | 'HOME_CSC' | null;
};
export type FirmwarePreflight = {
  status: 'blocked' | 'inspection-only';
  findings: string[];
};

export function inspectFirmwareFilename(filename: string): FirmwareEvidence {
  const name = filename.split(/[\\/]/).pop() || '';
  const slot = /^(HOME_CSC|CSC|BL|AP|CP)[_-]/i.exec(name)?.[1]?.toUpperCase() as FirmwareEvidence['slot'] | undefined;
  const isSamsung = Boolean(slot);
  const model = /(?:^|[_-])(SM-[A-Z0-9]+)(?:[_.-]|$)/i.exec(name)?.[1]?.toUpperCase() ?? null;
  // Never infer Samsung bootloader BIT from an arbitrary filename character.
  return {
    filename: name,
    model,
    binaryRevision: null,
    family: isSamsung ? 'samsung-slot' : /\.ipsw$/i.test(name) ? 'apple-ipsw'
      : /(?:ota|update).*\.zip$/i.test(name) ? 'android-ota'
      : /\.(img|bin|payload)$/i.test(name) ? 'android-image' : 'unknown',
    slot: slot ?? null,
  };
}

export function qualifyFirmware(firmware: FirmwareEvidence, deviceModel: string | null, signed: boolean, rollbackVerified: boolean): FirmwarePreflight {
  const findings: string[] = [];
  if (firmware.family === 'unknown') findings.push('Unrecognized firmware container');
  if (!deviceModel) findings.push('Exact target model not verified');
  if (!firmware.model) findings.push('Firmware model not verified from authenticated manifest');
  if (firmware.model && deviceModel && firmware.model !== deviceModel.toUpperCase()) findings.push('Device and firmware models conflict');
  if (!signed) findings.push('OEM signature not cryptographically verified');
  if (!rollbackVerified) findings.push('Bootloader binary and anti-rollback not verified');
  // A filename is not a signed manifest, and these checks never authorize a flash.
  return { status: 'blocked', findings: findings.length ? findings : ['Filename metadata alone cannot authorize execution'] };
}

export type ServicePlatform = 'samsung-download' | 'qualcomm-edl' | 'mediatek-preloader' | 'unisoc-download' | 'apple-recovery-dfu' | 'android-adb' | 'android-fastboot' | 'unqualified';
export type TransportQualification = {
  platform: ServicePlatform;
  qualifiedForFirmwareWrite: false;
  evidence: string[];
  blockers: string[];
};

// Device transport detection is not permission to execute an OEM service command.
export function classifyServicePlatform(target: ConnectedTarget): TransportQualification {
  const modes = target.modes.join(' ').toLowerCase();
  let platform: ServicePlatform = 'unqualified';
  if (/download/.test(modes) && target.manufacturer?.toLowerCase().includes('samsung')) platform = 'samsung-download';
  else if (/edl|9008/.test(modes) && target.vendorId === 0x05c6) platform = 'qualcomm-edl';
  else if (/preloader|brom/.test(modes) && target.vendorId === 0x0e8d) platform = 'mediatek-preloader';
  else if (/unisoc|spreadtrum/.test(modes)) platform = 'unisoc-download';
  else if (target.vendorId === 0x05ac && /dfu|recovery/.test(modes)) platform = 'apple-recovery-dfu';
  else if (/fastboot|bootloader/.test(modes)) platform = 'android-fastboot';
  else if (target.transports.includes('adb')) platform = 'android-adb';
  return {
    platform,
    qualifiedForFirmwareWrite: false,
    evidence: target.evidence,
    blockers: [
      'Exact board ID, firmware and version not verified',
      'OEM service authorization and signed artifact not verified',
      'Partition and rollback compatibility not verified',
    ],
  };
}

export type CscPreflight = { eligible: false; findings: string[] };
export function qualifyCscChange(source: string, target: string, deviceModel: string | null, supportedCsc: string[] | null): CscPreflight {
  const findings: string[] = [];
  if (source === target) findings.push('Source and destination CSC are identical');
  if (!/^SM-[A-Z0-9]+$/i.test(deviceModel || '')) findings.push('Exact Samsung SM-model not verified');
  if (!supportedCsc) findings.push('Device multi-CSC package list not authenticated');
  else if (!supportedCsc.includes(target.toUpperCase())) findings.push('Destination CSC not in verified device multi-CSC set');
  findings.push('Manufacturer-approved configuration change and post-boot validation not established');
  return { eligible: false, findings };
}

// A trusted out-of-band SHA-256 can identify accidental or malicious package corruption.
// Hash matching is independent of OEM signature and device compatibility.
export type ChecksumComparison = { status: 'not-provided' | 'invalid' | 'match' | 'mismatch'; message: string };
export function compareFirmwareSha256(actual: string, expected: string): ChecksumComparison {
  const reference = expected.trim().toLowerCase();
  if (!reference) return { status: 'not-provided', message: 'Provide an SHA-256 published by a trusted OEM source to compare package integrity' };
  if (!/^[0-9a-f]{64}$/.test(reference)) return { status: 'invalid', message: 'Expected SHA-256 must contain exactly 64 hexadecimal characters' };
  return reference === actual.toLowerCase()
    ? { status: 'match', message: 'Full-file digest matches the supplied reference; OEM signature and device compatibility remain unverified' }
    : { status: 'mismatch', message: 'Digest mismatch: do not use this firmware artifact' };
}
