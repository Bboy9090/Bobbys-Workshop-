import { describe, expect, it } from 'vitest';
import { describeUsbScan, type UsbScanStatusInput } from '../src/lib/usbScanStatus';

const complete: UsbScanStatusInput = { nativeRuntime: true, manifest: 'ready', commandAvailable: true, scanState: 'complete', deviceCount: 2 };

describe('USB observation truthfulness', () => {
  it.each([
    [{ nativeRuntime: false }, 'browser preview'],
    [{ manifest: 'pending' }, 'Discovering native capabilities'],
    [{ manifest: 'failed' }, 'capability discovery failed'],
    [{ commandAvailable: false }, 'command unavailable'],
    [{ scanState: 'idle' }, 'has not completed'],
    [{ scanState: 'scanning' }, 'state is pending'],
    [{ scanState: 'failed' }, 'state is unverified'],
    [{ deviceCount: -1 }, 'Invalid USB scan result'],
    [{ deviceCount: NaN }, 'Invalid USB scan result'],
    [{ deviceCount: 1.5 }, 'Invalid USB scan result'],
    [{ deviceCount: Infinity }, 'Invalid USB scan result'],
  ] as [Partial<UsbScanStatusInput>, string][])('does not display stale or invalid device results: %j', (patch, message) => {
    const result = describeUsbScan({ ...complete, ...patch });
    expect(result.showDevices).toBe(false);
    expect(result.message).toContain(message);
    expect(result.message).not.toContain('No USB device observed');
  });
  it('distinguishes a completed empty scan from an unverified scan', () => {
    const result = describeUsbScan({ ...complete, deviceCount: 0 });
    expect(result.showDevices).toBe(false);
    expect(result.message).toContain('No USB device observed in the last completed scan');
  });
  it('only displays devices from a completed available native scan', () => {
    expect(describeUsbScan(complete)).toEqual({ message: '2 USB device signals observed in the last completed scan.', showDevices: true });
    expect(describeUsbScan({ ...complete, deviceCount: 1 })).toEqual({ message: '1 USB device signal observed in the last completed scan.', showDevices: true });
  });
});
