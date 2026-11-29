import type { AdbDeviceRecord, UsbDeviceRecord, WorkflowJobRecord } from '../lib/desktop';

export function isRetryTargetOnline(job: Pick<WorkflowJobRecord, 'serial'>, adb: AdbDeviceRecord[]): boolean {
  return !!job.serial && adb.some(device => device.serial === job.serial && device.authorized);
}

export function summarizeTransports(usb: UsbDeviceRecord[], adb: AdbDeviceRecord[], mtpConnected: boolean) {
  return {
    usb: usb.length ? 'Connected' : 'Disconnected',
    mtp: mtpConnected ? 'Active' : 'Inactive',
    adb: adb.some(device => device.authorized) ? 'Authorized' : adb.length ? 'Unauthorized / unavailable' : 'Unavailable',
  };
}
