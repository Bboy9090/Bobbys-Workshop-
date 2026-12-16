// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  open: vi.fn(),
  save: vi.fn(),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: mocks.open, save: mocks.save }));
vi.mock('../../src/components/RepairCommandCenter', () => ({ default: () => null }));
vi.mock('../../src/components/SamsungDownloadStatus', () => ({ SamsungDownloadStatus: () => null }));
vi.mock('../../src/components/OperatorTimeline', () => ({ default: () => null }));
vi.mock('../../src/components/AuditLedger', () => ({ default: () => null }));
vi.mock('../../src/components/RecoverySafetyTools', () => ({ default: () => null }));
vi.mock('../../src/components/FirehoseDryRun', () => ({ default: () => null }));
vi.mock('../../src/components/QualificationDossier', () => ({ default: () => null }));
vi.mock('../../src/components/QualifiedFlashConsole', () => ({ default: () => null }));
vi.mock('../../src/components/DeviceModeGuide', () => ({ DeviceModeGuide: () => null }));

import App from '../../src/App';

const mainSource = readFileSync(process.cwd() + '/src-tauri/src/main.rs', 'utf8');
const match = mainSource.match(
  /fn tauri_get_registered_commands\(\).*?let mut commands = vec!\[(?<common>.*?)\];/s,
);
const COMMON_COMMANDS = [...(match?.groups?.common ?? '').matchAll(/"([A-Za-z_][A-Za-z0-9_]*)"/g)].map(
  (m) => m[1],
);

beforeEach(() => {
  Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
  Object.defineProperty(Element.prototype, 'scrollIntoView', { value: vi.fn(), configurable: true });
  mocks.invoke.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Native Mac Studio port on Windows Tauri', () => {
  it('renders Mac Studio light workspace, 9 sidebar modules, parity gaps, and detection -> details -> diagnosis workflow', async () => {
    const sampleUsb = {
      deviceUid: 'usb:04e8:6860:bus1:addr2',
      vendorId: 0x04e8,
      productId: 0x6860,
      manufacturer: 'Samsung',
      productName: 'Galaxy S23 Ultra',
      serialNumber: 'R5CW10TEST9',
      busNumber: 1,
      deviceAddress: 2,
      speed: 'High',
      platformHint: 'android-samsung',
      mode: 'mtp',
      evidenceSource: 'rusb-descriptor',
    };

    mocks.invoke.mockImplementation((command: string) => {
      switch (command) {
        case 'tauri_get_registered_commands':
          return Promise.resolve(COMMON_COMMANDS);
        case 'frontend_backend_handshake':
          return Promise.resolve({
            protocol: 'bobfwtools-handshake-v1',
            backend: 'native-tauri-rust',
            status: 'ready',
            greeting: 'ready',
            correlation_id: 'studio-test-id',
          });
        case 'bootforgeusb_scan':
          return Promise.resolve([sampleUsb]);
        case 'bootforge_recovery_scan':
        case 'adb_scan':
        case 'fastboot_mode_devices':
        case 'workflow_job_list':
          return Promise.resolve([]);
        case 'mtp_status':
          return Promise.resolve({
            connected: false,
            targetId: '',
            manufacturer: '',
            model: '',
            serialNumber: '',
            deviceFamily: 'none',
            storages: [],
            capabilities: [],
            evidenceSource: 'test:none',
          });
        case 'workflow_capabilities':
          return Promise.resolve({
            usbDevicesSeen: 1,
            adbDevicesSeen: 0,
            mtpConnected: false,
            workflows: [],
          });
        case 'workstation_readiness':
          return Promise.resolve({
            os: 'windows',
            architecture: 'x86_64',
            workspaceRoot: 'C:\\Users\\test\\.bobfwtools',
            workspacePaths: [],
            tools: [
              { id: 'adb', present: true, requiredForCoreAndroidService: true, detail: 'ok' },
              { id: 'fastboot', present: false, requiredForCoreAndroidService: true, detail: 'missing' },
              { id: 'heimdall', present: false, requiredForCoreAndroidService: false, detail: 'missing' },
            ],
            drivers: [],
            driverStoreProbeAvailable: true,
            readyForDiagnostics: true,
            readyForAndroidService: false,
            blockers: [],
          });
        case 'firmware_library_scan':
          return Promise.resolve({ root: '', entries: [], vendorCounts: {}, artifactCounts: {}, blockedCount: 0, bundles: [], warnings: [] });
        case 'diagnose_phone':
          return Promise.resolve({
            usbDevicesSeen: 1,
            androidUsbDevicesSeen: 1,
            adbDevicesSeen: 0,
            authorizedAdbDevices: 0,
            mtpConnected: false,
            fastbootPresent: false,
            connectionGrade: 'usable',
            connectionSummary: 'Samsung MTP descriptor observed',
            selectedAdbSerial: null,
            usbConnections: [sampleUsb],
            device: {
              manufacturer: 'Samsung',
              model: 'SM-S918U1',
              serial: 'R5CW10TEST9',
              androidVersion: null,
              sdk: null,
              securityPatch: null,
              bootloader: null,
              verifiedBootState: null,
              batterySummary: null,
            },
            availableWorkflows: [],
            blockedWorkflows: [],
            findings: [],
            evidence: [{ source: 'rusb-descriptor', detail: '04E8:6860' }],
          });
        default:
          return Promise.resolve(null);
      }
    });

    render(<App />);

    expect(await screen.findByText('BOBFWTOOLS HARDWARE WORKBENCH')).toBeTruthy();
    expect(screen.getByText('Device Intake Hub')).toBeTruthy();
    expect(screen.getByText('TOOLS & PORTS')).toBeTruthy();
    expect(screen.getByText('Apple / iDevice Recovery')).toBeTruthy();
    expect(screen.getByText('WINDOWS 11 PARITY GAPS (EXPLICITLY LOGGED · NO FAKE CONTROLS)')).toBeTruthy();
    expect(screen.getByText('Execution Logs')).toBeTruthy();
    expect(screen.getByText('Telemetry Visualizer')).toBeTruthy();
    expect(screen.getByText('Live Dual Monitor')).toBeTruthy();

    // Detection -> Device Details -> Diagnosis
    const openDetails = await screen.findByRole('button', { name: 'Open Device Details' });
    fireEvent.click(openDetails);
    expect(screen.getByLabelText('Selected Device Details')).toBeTruthy();
    expect(screen.getByText('DEVICE DETAILS INSPECTOR')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Run Diagnosis on Target' }));
    await waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith('diagnose_phone'));
  });
});
