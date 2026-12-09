export type UsbScanState = 'idle' | 'scanning' | 'complete' | 'failed';

export type UsbScanStatusInput = {
  nativeRuntime: boolean;
  manifest: 'pending' | 'failed' | 'ready';
  commandAvailable: boolean;
  scanState: UsbScanState;
  deviceCount: number;
};

export function describeUsbScan(input: UsbScanStatusInput): { message: string; showDevices: boolean } {
  const status = (message: string, showDevices = false) => ({ message, showDevices });
  if (!input.nativeRuntime) return status('USB detection unavailable in browser preview.');
  if (input.manifest === 'failed') return status('Native capability discovery failed. USB state is unverified. Retry capability discovery.');
  if (input.manifest === 'pending') return status('Discovering native capabilities. USB state is unverified.');
  if (!input.commandAvailable) return status('USB scan command unavailable in this build.');
  if (input.scanState === 'failed') return status('USB scan failed. Current device state is unverified.');
  if (input.scanState === 'idle') return status('USB scan has not completed yet.');
  if (input.scanState === 'scanning') return status('Scanning USB connections. Current device state is pending.');
  if (!Number.isSafeInteger(input.deviceCount) || input.deviceCount < 0) return status('Invalid USB scan result. Device state is unverified.');
  if (input.deviceCount === 0) return status('No USB device observed in the last completed scan. Connect the phone directly or through a data-capable USB hub.');
  return status(`${input.deviceCount} USB device signal${input.deviceCount === 1 ? '' : 's'} observed in the last completed scan.`, true);
}
