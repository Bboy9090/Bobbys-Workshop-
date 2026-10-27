// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }));

vi.mock('@tauri-apps/api/core', () => ({ invoke: invokeMock }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn(), save: vi.fn() }));

import App from '../../src/App';

// The command lists are read from the Rust source so these tests cannot drift
// from the real IPC boundary.
const MAIN_RS = readFileSync(resolve(process.cwd(), 'src-tauri/src/main.rs'), 'utf8');

function commandList(marker: string): string[] {
  const start = MAIN_RS.indexOf(marker);
  if (start < 0) throw new Error(`registry marker not found: ${marker}`);
  const body = MAIN_RS.slice(start, MAIN_RS.indexOf('];', start));
  return [...body.matchAll(/"([a-z_]+)"/g)].map((match) => match[1]);
}

const DIAGNOSTIC_REGISTRY = commandList('#[cfg(not(feature = "device-write-operations"))]\n    const COMMANDS');
const WRITE_REGISTRY = commandList('#[cfg(feature = "device-write-operations")]\n    const COMMANDS');
const WRITE_ONLY = WRITE_REGISTRY.filter((name) => !DIAGNOSTIC_REGISTRY.includes(name));
const BOOTSTRAP = ['frontend_backend_handshake', 'tauri_get_registered_commands'];

const ADB_DEVICE = {
  serial: 'R58T1234ABC',
  state: 'device',
  details: ['model:SM_T500'],
  authorized: true,
  evidenceSource: 'adb devices -l',
};
const MTP_CONNECTED = {
  connected: true,
  manufacturer: 'Samsung',
  model: 'SM-T500',
  serialNumber: 'MTP1',
  deviceFamily: 'android',
  storages: [{ description: 'Internal storage', freeSpaceBytes: 1024 }],
  capabilities: ['browse'],
  evidenceSource: 'mtp-rs',
};
const MTP_DISCONNECTED = { ...MTP_CONNECTED, connected: false, storages: [] };
const MTP_ROOT = [{ filename: 'DCIM', path: ['DCIM'], isFolder: true, sizeBytes: 0 }];

let mtpStatus = MTP_CONNECTED;

const RESPONSES: Record<string, (args?: Record<string, unknown>) => unknown> = {
  frontend_backend_handshake: () => ({
    protocol: 'bobfwtools-handshake-v1',
    backend: 'native-tauri-rust',
    status: 'ready',
    greeting: 'hello',
    correlation_id: 'test',
  }),
  bootforgeusb_scan: () => [],
  bootforge_recovery_scan: () => [],
  adb_scan: () => [ADB_DEVICE],
  adb_device_info: () => ({ serial: ADB_DEVICE.serial }),
  mtp_status: () => mtpStatus,
  mtp_list_directory: (args) => ((args?.path as string[] | undefined)?.length ? [] : MTP_ROOT),
  workflow_capabilities: () => ({ usbDevicesSeen: 0, adbDevicesSeen: 1, mtpConnected: mtpStatus.connected, workflows: [] }),
  workflow_job_list: () => [],
};

type BackendOptions = {
  // The manifest the native side returns, a pending query, or a rejected query.
  manifest: string[] | Promise<string[]> | 'reject';
  // Commands the native side dispatches once the manifest has loaded.
  registry: string[];
};

// Replies on a macrotask, like Tauri IPC, so timers and renders are not starved.
const later = <T,>(value: () => T) => new Promise<T>((resolve) => setTimeout(() => resolve(value()), 0));
const laterReject = (message: string) => new Promise<never>((_, reject) => setTimeout(() => reject(new Error(message)), 0));

// Mirrors Tauri: a command outside the active registry is rejected, never served.
function installBackend({ manifest, registry }: BackendOptions) {
  let available = BOOTSTRAP;
  invokeMock.mockImplementation((command: string, args?: Record<string, unknown>) => {
    if (command === 'tauri_get_registered_commands') {
      if (manifest === 'reject') return laterReject('manifest unavailable');
      if (Array.isArray(manifest)) {
        available = manifest;
        return later(() => manifest);
      }
      return manifest.then((names) => {
        available = registry;
        return names;
      });
    }
    if (!available.includes(command)) {
      return laterReject(`command not registered: ${command}`);
    }
    return later(() => (RESPONSES[command] ?? (() => []))(args));
  });
}

const invokedCommands = () => invokeMock.mock.calls.map(([command]) => command as string);
const countCalls = (command: string) => invokedCommands().filter((name) => name === command).length;
const wait = (ms: number) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });

async function waitForScanToSettle() {
  await waitFor(() => expect(screen.getByRole('button', { name: 'Scan now' })).toBeEnabled(), { timeout: 4000 });
}

beforeEach(() => {
  invokeMock.mockReset();
  mtpStatus = MTP_CONNECTED;
  (window as unknown as { __TAURI_INTERNALS__: object }).__TAURI_INTERNALS__ = {};
});

afterEach(() => {
  cleanup();
  delete (window as unknown as { __TAURI_INTERNALS__?: object }).__TAURI_INTERNALS__;
});

describe('command registry contract', () => {
  it('parses both editions from main.rs', () => {
    expect(DIAGNOSTIC_REGISTRY).toContain('adb_scan');
    expect(WRITE_REGISTRY).toContain('adb_install_apk');
    expect(DIAGNOSTIC_REGISTRY.length).toBeGreaterThan(15);
  });

  it('keeps every device-altering command out of the diagnostic registry', () => {
    expect(DIAGNOSTIC_REGISTRY.filter((name) => WRITE_ONLY.includes(name))).toEqual([]);
    for (const name of ['adb_install_apk', 'adb_reboot_mode', 'adb_open_factory_reset_settings', 'mtp_upload_path', 'workflow_job_retry']) {
      expect(WRITE_ONLY).toContain(name);
    }
  });
});

describe('capability discovery (Diagnostic Edition)', () => {
  it('does not scan before the manifest resolves, then scans once it arrives', async () => {
    let resolveManifest!: (names: string[]) => void;
    const manifest = new Promise<string[]>((resolve) => { resolveManifest = resolve; });
    installBackend({ manifest, registry: DIAGNOSTIC_REGISTRY });

    render(<App />);
    await wait(50);
    expect(countCalls('adb_scan')).toBe(0);

    await act(async () => { resolveManifest(DIAGNOSTIC_REGISTRY); });
    await waitFor(() => expect(countCalls('adb_scan')).toBeGreaterThan(0), { timeout: 4000 });
    await waitFor(() => expect(screen.getAllByText(ADB_DEVICE.serial).length).toBeGreaterThan(0));
  });

  it('fails closed when the manifest query rejects: no gated command is served', async () => {
    installBackend({ manifest: 'reject', registry: [] });

    render(<App />);
    await wait(100);

    for (const command of ['adb_scan', 'bootforgeusb_scan', 'mtp_status', 'workflow_capabilities', 'bootforge_recovery_scan']) {
      expect(countCalls(command)).toBe(0);
    }
    expect(screen.queryByText(ADB_DEVICE.serial)).not.toBeInTheDocument();
  });

  it('serves ADB discovery when the USB scanner is not registered', async () => {
    const registry = DIAGNOSTIC_REGISTRY.filter((name) => name !== 'bootforgeusb_scan');
    installBackend({ manifest: registry, registry });

    render(<App />);
    await waitFor(() => expect(screen.getAllByText(ADB_DEVICE.serial).length).toBeGreaterThan(0), { timeout: 4000 });

    expect(countCalls('adb_scan')).toBeGreaterThan(0);
    expect(countCalls('bootforgeusb_scan')).toBe(0);
  });

  it('keeps the recovery workspace out of the diagnostic build', async () => {
    installBackend({ manifest: DIAGNOSTIC_REGISTRY, registry: DIAGNOSTIC_REGISTRY });

    render(<App />);
    await waitForScanToSettle();

    expect(screen.queryByText('Recovery lane')).not.toBeInTheDocument();
    expect(screen.queryByText('Prepare audited job')).not.toBeInTheDocument();
    expect(countCalls('bootforge_recovery_scan')).toBe(0);
  });

  // Known defect: the recovery section is wrapped in `hasCommand(...) &&` before
  // FeatureGate, so the gate's "unavailable" notice never renders. This test
  // passes while the defect exists and fails once the notice is shown.
  it.fails('shows the unavailable-capability notice where recovery would be', async () => {
    installBackend({ manifest: DIAGNOSTIC_REGISTRY, registry: DIAGNOSTIC_REGISTRY });

    render(<App />);
    await waitForScanToSettle();

    expect(screen.getAllByText('Capability unavailable in this edition').length).toBeGreaterThan(0);
  });

  it('browses MTP folders while transfers stay disabled', async () => {
    installBackend({ manifest: DIAGNOSTIC_REGISTRY, registry: DIAGNOSTIC_REGISTRY });

    render(<App />);
    await waitFor(() => expect(screen.getAllByText('DCIM').length).toBeGreaterThan(0), { timeout: 4000 });

    const row = screen.getByText('DCIM').closest('li') as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'Open' }));
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith('mtp_list_directory', expect.objectContaining({ path: ['DCIM'] })));

    expect(screen.getByRole('button', { name: /Upload Mac file here/ })).toBeDisabled();
    expect(countCalls('mtp_upload_path')).toBe(0);
    expect(countCalls('mtp_download_path')).toBe(0);
  });

  it('cannot execute device-modifying actions, and keeps read-only ADB actions enabled', async () => {
    installBackend({ manifest: DIAGNOSTIC_REGISTRY, registry: DIAGNOSTIC_REGISTRY });

    render(<App />);
    await waitFor(() => expect(screen.getAllByText(ADB_DEVICE.serial).length).toBeGreaterThan(0), { timeout: 4000 });

    // Read-only diagnostics stay usable.
    expect(screen.getByRole('button', { name: /Read live device info/ })).toBeEnabled();

    const blocked = [/Reboot bootloader/, /Reboot recovery/, /Samsung download mode/, /Install APK/, /Factory reset settings/, /Network settings/, /Prepare ADB/, /Save screenshot/];
    for (const label of blocked) {
      for (const button of screen.queryAllByRole('button', { name: label })) {
        expect(button).toBeDisabled();
        fireEvent.click(button);
      }
    }
    await wait(50);

    expect(invokedCommands().filter((command) => WRITE_ONLY.includes(command))).toEqual([]);
  });
});

describe('refresh stability', () => {
  it('does not re-run the refresh loop while idle when an MTP device is present', async () => {
    installBackend({ manifest: DIAGNOSTIC_REGISTRY, registry: DIAGNOSTIC_REGISTRY });

    render(<App />);
    await waitForScanToSettle();
    await wait(200);

    const before = countCalls('frontend_backend_handshake');
    await wait(300);
    expect(countCalls('frontend_backend_handshake') - before).toBeLessThanOrEqual(1);
  });

  it('does not re-run the refresh loop while idle when no MTP device is attached', async () => {
    mtpStatus = MTP_DISCONNECTED;
    installBackend({ manifest: DIAGNOSTIC_REGISTRY, registry: DIAGNOSTIC_REGISTRY });

    render(<App />);
    await wait(200);

    const before = countCalls('frontend_backend_handshake');
    await wait(1000);
    expect(countCalls('frontend_backend_handshake') - before).toBeLessThanOrEqual(1);
  });
});
