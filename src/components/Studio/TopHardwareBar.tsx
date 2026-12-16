import appIconUrl from '../../assets/studio/AppIcon_1024.png';
import type { FrontendBackendHandshake, UsbDeviceRecord } from '../../lib/desktop';
import type { StudioTargetOption } from './types';

type TopHardwareBarProps = {
  subtitle?: string;
  nativeRuntime: boolean;
  refreshing: boolean;
  transferBusy: boolean;
  cableDoctorBusy: boolean;
  registeredCommands: string[] | null;
  manifestError: string | null;
  handshake: FrontendBackendHandshake | null;
  targets: StudioTargetOption[];
  selectedTargetId: string;
  onSelectTarget: (targetId: string) => void;
  onScanAction: () => void;
  onRunCableDoctor: () => void;
  linkGrade: string;
  usbDevices: UsbDeviceRecord[];
  onSelectModuleAnchor: (anchorId: string) => void;
};

function hex4(value: number): string {
  return value.toString(16).padStart(4, '0').toUpperCase();
}

/**
 * Port of Swift `TopHardwareBar` plus conditional Samsung/Apple identity banners.
 */
export function TopHardwareBar({
  subtitle = 'Android connectivity · native USB + MTP',
  nativeRuntime,
  refreshing,
  transferBusy,
  cableDoctorBusy,
  registeredCommands,
  manifestError,
  handshake,
  targets,
  selectedTargetId,
  onSelectTarget,
  onScanAction,
  onRunCableDoctor,
  linkGrade,
  usbDevices,
  onSelectModuleAnchor,
}: TopHardwareBarProps) {
  const normalizedGrade = linkGrade.toUpperCase();
  const gradeTone =
    normalizedGrade === 'EXCELLENT' || normalizedGrade === 'HEALTHY'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
      : normalizedGrade === 'USABLE' || normalizedGrade === 'LIMITED'
        ? 'bg-[#fff3ea] text-[#a33d0d] border-[#a33d0d]/35'
        : 'bg-[#fff6e6] text-[#815000] border-[#ead3a5]';

  const samsungTarget = usbDevices.find(
    (d) => d.vendorId === 0x04e8 || d.platformHint.toLowerCase().includes('samsung'),
  );
  const appleTarget = usbDevices.find(
    (d) => d.vendorId === 0x05ac || d.platformHint.toLowerCase().includes('apple'),
  );

  const scanDisabled =
    !nativeRuntime ||
    refreshing ||
    transferBusy ||
    (registeredCommands === null && manifestError === null);

  return (
    <header className="shrink-0 border-b border-[#d6dfe9] bg-[#f6f7f9] text-[#182435]">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src={appIconUrl}
              alt="BobFWTools"
              className="h-8 w-8 rounded-[7px] border border-[#a33d0d]/35 object-cover"
            />
            <div>
              <h1 className="text-[13.5px] font-bold leading-tight text-[#182435]">BobFWTools</h1>
              <p className="font-mono text-[10px] font-medium text-[#a33d0d]">
                Phoenix Forge · Hardware &amp; Firmware Workbench
              </p>
              <p className="text-[10px] text-[#526278]">{subtitle}</p>
            </div>
          </div>

          <div className="hidden h-7 w-px bg-[#d6dfe9] md:block" aria-hidden="true" />

          <label className="flex items-center gap-1.5 text-xs font-medium text-[#526278]">
            <span>Target:</span>
            <select
              aria-label="Target device"
              value={selectedTargetId}
              onChange={(event) => onSelectTarget(event.target.value)}
              className="w-60 rounded-md border border-[#cdd8e6] bg-white px-2.5 py-1 text-xs font-medium text-[#182435]"
            >
              {targets.length === 0 ? (
                <option value="">No Device Connected</option>
              ) : (
                targets.map((target) => (
                  <option key={target.id} value={target.id}>
                    [{target.transport}] {target.name}
                  </option>
                ))
              )}
            </select>
          </label>

          <div
            className="hidden items-center gap-1.5 text-xs text-[#526278] xl:flex"
            title="Serial COM AT probe has no Windows-native parity backend yet"
          >
            <span className="font-medium">Modem:</span>
            <span className="rounded-md border border-[#ead3a5] bg-[#fff6e6] px-2 py-1 font-mono text-[10.5px] text-[#815000]">
              No COM Modem (Parity Gap)
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onScanAction}
              disabled={scanDisabled}
              title="Scan Bus"
              className="rounded-md bg-[#a33d0d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#8f340a] disabled:opacity-50"
            >
              {refreshing
                ? 'Scanning…'
                : manifestError !== null
                  ? 'Retry capability discovery'
                  : nativeRuntime && registeredCommands === null
                    ? 'Discovering capabilities…'
                    : 'Scan now'}
            </button>

            <button
              type="button"
              onClick={onRunCableDoctor}
              disabled={!nativeRuntime || refreshing || transferBusy || cableDoctorBusy}
              className="rounded-md border border-[#cdd8e6] bg-white px-2.5 py-1.5 text-xs font-medium text-[#182435] hover:bg-[#eef2f7] disabled:opacity-50"
            >
              {cableDoctorBusy ? 'Testing…' : 'Cable Doctor'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-md border px-2 py-1 font-mono text-[10px] font-bold ${gradeTone}`}
          >
            LINK: {normalizedGrade}
          </span>
          <span
            className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
              nativeRuntime
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-[#ead3a5] bg-[#fff6e6] text-[#815000]'
            }`}
          >
            {nativeRuntime ? 'Native desktop core' : 'Browser preview'}
          </span>
          {manifestError !== null ? (
            <span className="rounded-md border border-[#eac0c0] bg-[#fff0f0] px-2 py-1 text-[11px] font-medium text-[#9b2525]">
              Capability discovery failed
            </span>
          ) : (
            <span className="rounded-md border border-[#cdd8e6] bg-white px-2 py-1 font-mono text-[10.5px] text-[#34445a]">
              {handshake?.status === 'ready'
                ? `Handshake · ${handshake.correlation_id}`
                : nativeRuntime
                  ? 'Handshake pending'
                  : 'Native runtime unavailable'}
            </span>
          )}
          {transferBusy && (
            <span className="rounded-md bg-[#fff3ea] px-2 py-1 text-xs font-medium text-[#a33d0d]">
              Transfer running…
            </span>
          )}
        </div>
      </div>

      {samsungTarget && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-emerald-200 bg-emerald-50/80 px-4 py-1.5 text-[11px]">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-bold text-emerald-800">VERIFIED SAMSUNG TARGET</span>
            <span className="font-mono text-[#182435]">
              Model: {samsungTarget.productName || samsungTarget.platformHint}
            </span>
            <span className="font-mono text-[#34445a]">
              VID:PID {hex4(samsungTarget.vendorId)}:{hex4(samsungTarget.productId)}
            </span>
            <span className="font-mono text-[#34445a]">Mode: {samsungTarget.mode}</span>
            <span className="font-mono text-[#34445a]">
              Serial: {samsungTarget.serialNumber || 'USB Descriptor'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onSelectModuleAnchor('samsung-status')}
            className="rounded bg-emerald-700 px-2.5 py-0.5 text-[10.5px] font-semibold text-white hover:bg-emerald-600"
          >
            Open Samsung Workbench
          </button>
        </div>
      )}

      {!samsungTarget && appleTarget && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-indigo-200 bg-indigo-50/80 px-4 py-1.5 text-[11px]">
          <div className="flex flex-wrap items-center gap-4">
            <span className="font-bold text-indigo-800">VERIFIED APPLE TARGET</span>
            <span className="font-mono text-[#182435]">
              Device: {appleTarget.productName || 'Apple iDevice'}
            </span>
            <span className="font-mono text-[#34445a]">Mode: {appleTarget.mode}</span>
            <span className="font-mono text-[#34445a]">
              VID:PID {hex4(appleTarget.vendorId)}:{hex4(appleTarget.productId)}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onSelectModuleAnchor('studio-parity-ledger')}
            className="rounded bg-indigo-700 px-2.5 py-0.5 text-[10.5px] font-semibold text-white hover:bg-indigo-600"
          >
            View Apple Parity Status
          </button>
        </div>
      )}
    </header>
  );
}
