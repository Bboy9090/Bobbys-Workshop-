import type { AdbDeviceRecord, UsbDeviceRecord } from '../lib/desktop';
import { identifyConnectedTargets } from '../lib/repair-intelligence';
import { summarizeTransports } from '../state/device-session';

export function ConnectionMatrix({ usb, adb, mtpConnected }: {usb:UsbDeviceRecord[]; adb:AdbDeviceRecord[]; mtpConnected:boolean}) {
  const targets = identifyConnectedTargets(usb,adb);
  const summary = summarizeTransports(usb,adb,mtpConnected);
  const canBindMtp = mtpConnected && targets.length === 1 && targets[0].transports.includes('usb');
  return <section className="bob-glass mb-5 rounded-xl border p-4" aria-label="Connection matrix">
    <h2 className="text-sm font-bold text-white">Connection Matrix</h2>
    <p className="mt-1 text-xs text-slate-400">Each device retains its transport evidence. MTP is only associated with one device when the connection is unambiguous.</p>
    {targets.length === 0 ? <p className="mt-3 text-xs text-slate-500">No recognized repair device · USB {summary.usb} · MTP {summary.mtp} · ADB {summary.adb}</p> :
      <div className="mt-3 space-y-2">{targets.map(target => <div key={target.key} className="rounded border border-slate-700 bg-slate-950/50 p-3">
        <div className="mb-2 flex flex-wrap justify-between gap-2"><strong className="text-sm text-white">{target.label}</strong><span className="font-mono text-[11px] text-slate-400">{target.serial ?? 'Serial not disclosed'}</span></div>
        <div className="grid grid-cols-3 gap-2 text-xs">
          <span>USB: {target.transports.includes('usb') ? 'Connected' : 'Not linked'}</span>
          <span>MTP: {canBindMtp ? 'Active' : 'Not linked'}</span>
          <span>ADB: {target.transports.includes('adb') ? target.authorized ? 'Authorized' : 'Unauthorized / offline' : 'Unavailable'}</span>
        </div>
        <div className="mt-2 text-[11px] text-slate-500">{target.modes.join(' / ')} · {target.evidence.join(' · ')}</div>
      </div>)}</div>}
    {mtpConnected && !canBindMtp && <p className="mt-2 text-xs text-amber-300">An MTP session is active, but its identity is not uniquely tied to one of the USB devices. Actions requiring a device-specific MTP target remain unbound.</p>}
  </section>;
}
