import appIconUrl from '../../assets/studio/AppIcon_1024.png';
import splashHeroUrl from '../../assets/studio/SplashHero.png';
import type {
  AdbDeviceRecord,
  AdbModeCapabilities,
  MtpStatus,
  UsbDeviceRecord,
} from '../../lib/desktop';
import type { StudioTargetOption } from './types';

type StudioOverviewPanelProps = {
  nativeRuntime: boolean;
  refreshing: boolean;
  diagnosing: boolean;
  cableDoctorBusy: boolean;
  targets: StudioTargetOption[];
  selectedTarget: StudioTargetOption | null;
  onSelectTarget: (targetId: string) => void;
  detailsOpen: boolean;
  onToggleDetails: (open: boolean) => void;
  onScanBus: () => void;
  onRunDiagnosis: () => void;
  onRunCableDoctor: () => void;
  linkGrade: string;
  usbDevices: UsbDeviceRecord[];
  adbDevices: AdbDeviceRecord[];
  adbModeCapabilities: Record<string, AdbModeCapabilities>;
  fastbootModeDevices: string[];
  mtp: MtpStatus | null;
  mtpConnected: boolean;
};

function TransportPill({
  title,
  active,
  detail,
}: {
  title: string;
  active: boolean;
  detail: string;
}) {
  return (
    <div
      className={`rounded-md border px-2.5 py-1.5 ${
        active ? 'border-emerald-300 bg-emerald-50/70' : 'border-[#d6dfe9] bg-white'
      }`}
    >
      <div className="flex items-center gap-1.5">
        <span
          className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-emerald-600' : 'bg-slate-400'}`}
          aria-hidden="true"
        />
        <span className="text-[10px] font-bold text-[#182435]">{title}</span>
      </div>
      <div className="mt-0.5 truncate font-mono text-[10px] text-[#526278]">{detail}</div>
    </div>
  );
}

/**
 * Port of Swift `StudioWorkbenchHeroBanner`, `DeviceIntakeHubCard`,
 * interactive Device Details inspector (detect -> details -> diagnosis),
 * `Active Transport Connection Matrix`, and explicit `Windows Parity Gap Ledger`.
 */
export function StudioOverviewPanel({
  nativeRuntime,
  refreshing,
  diagnosing,
  cableDoctorBusy,
  targets,
  selectedTarget,
  onSelectTarget,
  detailsOpen,
  onToggleDetails,
  onScanBus,
  onRunDiagnosis,
  onRunCableDoctor,
  linkGrade,
  usbDevices,
  adbDevices,
  adbModeCapabilities,
  fastbootModeDevices,
  mtp,
  mtpConnected,
}: StudioOverviewPanelProps) {
  const isConnected = targets.length > 0;
  const activeTarget = selectedTarget ?? targets[0] ?? null;
  const adbCaps = activeTarget?.adbSerial
    ? adbModeCapabilities[activeTarget.adbSerial]
    : undefined;

  return (
    <div id="studio-matrix-doctor" className="mb-5 space-y-4">
      {/* 1. StudioWorkbenchHeroBanner */}
      <div className="relative flex h-[112px] items-center overflow-hidden rounded-xl border border-[#a33d0d]/30 bg-[#fafafb] px-5">
        <img
          src={splashHeroUrl}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-30"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#fafafb]/95 via-[#fafafb]/80 to-white/90"
        />
        <div className="relative flex items-center gap-4">
          <img
            src={appIconUrl}
            alt="BobFWTools Studio"
            className="h-16 w-16 rounded-[14px] border border-[#a33d0d]/35 object-cover shadow-[0_6px_18px_rgba(163,61,13,0.2)]"
          />
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[15px] font-extrabold tracking-wide text-[#182435]">
                BOBFWTOOLS HARDWARE WORKBENCH
              </span>
              <span className="rounded-full bg-[#a33d0d]/15 px-2 py-0.5 font-mono text-[9.5px] font-bold text-[#a33d0d]">
                DEVICE OVERVIEW
              </span>
            </div>
            <p className="text-xs text-[#526278]">
              Device detection, connection diagnostics and firmware inspection
            </p>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px] font-semibold">
              <span className={isConnected ? 'text-emerald-700' : 'text-[#815000]'}>
                {targets.length} Target{targets.length === 1 ? '' : 's'}
              </span>
              <span className="text-[#526278]">·</span>
              <span className="text-[#a33d0d]">Link: {linkGrade.toUpperCase()}</span>
              <span className="text-[#526278]">·</span>
              <span className="text-[#526278]">USB connection status</span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. DeviceIntakeHubCard */}
      <section className="rounded-xl border border-[#d6dfe9] bg-[#fafafb] p-4 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-semibold text-[#182435]">Device Intake Hub</h2>
            <p className="mt-0.5 text-[11.5px] text-[#526278]">
              Automatic BootForge USB / ADB / Fastboot / MTP intake telemetry with read-only device details and diagnosis routing
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold ${
              isConnected ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200/80 text-[#526278]'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${isConnected ? 'bg-emerald-600' : 'bg-slate-500'}`}
              aria-hidden="true"
            />
            {isConnected ? 'Device Live' : 'Waiting for USB'}
          </span>
        </div>

        {!activeTarget ? (
          <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-[#cdd8e6] bg-white px-6 py-7 text-center">
            <div className="text-sm font-medium text-[#526278]">Line Empty</div>
            <p className="mt-1 max-w-xl text-xs text-[#526278]">
              Connect a target device to initialize service — telemetry populates automatically on USB handshake
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {targets.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {targets.map((target) => (
                  <button
                    key={target.id}
                    type="button"
                    onClick={() => {
                      onSelectTarget(target.id);
                      onToggleDetails(true);
                    }}
                    className={`rounded-lg border px-2.5 py-1.5 text-left text-xs transition ${
                      target.id === activeTarget.id
                        ? 'border-[#a33d0d] bg-[#fff3ea] font-semibold text-[#a33d0d]'
                        : 'border-[#d6dfe9] bg-white text-[#182435] hover:border-[#a33d0d]/50'
                    }`}
                  >
                    [{target.transport}] {target.name}
                  </button>
                ))}
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-[10px] border border-[#d6dfe9] bg-white p-3">
                <div className="text-[10px] font-bold uppercase tracking-wide text-[#526278]">
                  DEVICE MODEL
                </div>
                <div className="mt-1 font-mono text-[16px] font-bold text-[#182435]">
                  {activeTarget.model || activeTarget.name}
                </div>
              </div>
              <div className="rounded-[10px] border border-[#d6dfe9] bg-white p-3">
                <div className="text-[10px] font-bold uppercase tracking-wide text-[#526278]">
                  TRANSPORT / MODE
                </div>
                <div className="mt-1 font-mono text-[16px] font-bold text-[#a33d0d]">
                  {activeTarget.transport} · {activeTarget.mode}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-[#d6dfe9] bg-white p-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wide text-[#526278]">
                  SERIAL IDENTIFIER
                </div>
                <div className="mt-1 font-mono text-[13px] font-semibold text-[#182435]">
                  {activeTarget.serial || 'Awaiting Device Link'}
                </div>
              </div>
              <div className="rounded-md bg-[#eef2f7] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#34445a]">
                {activeTarget.vidPid} · {activeTarget.speed}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-emerald-200 bg-emerald-50/70 px-3 py-2.5">
              <span className="text-[11px] font-bold text-emerald-800">
                READ-ONLY DEVICE INTAKE · WRITE GATE LOCKED
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onToggleDetails(!detailsOpen)}
                  className="rounded-md border border-[#cdd8e6] bg-white px-3 py-1.5 text-xs font-semibold text-[#182435] hover:bg-[#eef2f7]"
                >
                  {detailsOpen ? 'Hide Device Details' : 'Open Device Details'}
                </button>
                <button
                  type="button"
                  disabled={!nativeRuntime || diagnosing}
                  onClick={() => {
                    onToggleDetails(true);
                    onRunDiagnosis();
                  }}
                  className="rounded-md bg-[#a33d0d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#8f340a] disabled:opacity-50"
                >
                  {diagnosing ? 'Running Diagnosis…' : 'Run Diagnosis'}
                </button>
              </div>
            </div>

            {/* Detection -> Device Details -> Diagnosis drawer */}
            {detailsOpen && (
              <div
                aria-label="Selected Device Details"
                className="rounded-[10px] border border-[#a33d0d]/30 bg-white p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5ecf4] pb-2.5">
                  <div>
                    <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#a33d0d]">
                      DEVICE DETAILS INSPECTOR
                    </div>
                    <h3 className="text-sm font-bold text-[#182435]">{activeTarget.name}</h3>
                  </div>
                  <button
                    type="button"
                    disabled={!nativeRuntime || diagnosing}
                    onClick={onRunDiagnosis}
                    className="rounded-md bg-[#a33d0d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#8f340a] disabled:opacity-50"
                  >
                    {diagnosing ? 'Diagnosing…' : 'Run Diagnosis on Target'}
                  </button>
                </div>

                <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
                  <div className="rounded border border-[#e5ecf4] bg-[#fafafb] p-2">
                    <dt className="text-[10px] uppercase text-[#526278]">Manufacturer</dt>
                    <dd className="mt-0.5 font-medium text-[#182435]">
                      {activeTarget.manufacturer || 'Unavailable'}
                    </dd>
                  </div>
                  <div className="rounded border border-[#e5ecf4] bg-[#fafafb] p-2">
                    <dt className="text-[10px] uppercase text-[#526278]">Platform Hint</dt>
                    <dd className="mt-0.5 font-medium text-[#182435]">
                      {activeTarget.platformHint}
                    </dd>
                  </div>
                  <div className="rounded border border-[#e5ecf4] bg-[#fafafb] p-2">
                    <dt className="text-[10px] uppercase text-[#526278]">Evidence Source</dt>
                    <dd className="mt-0.5 font-mono text-[11px] text-[#34445a]">
                      {activeTarget.evidenceSource}
                    </dd>
                  </div>
                  <div className="rounded border border-[#e5ecf4] bg-[#fafafb] p-2">
                    <dt className="text-[10px] uppercase text-[#526278]">USB Descriptor</dt>
                    <dd className="mt-0.5 font-mono text-[11px] text-[#182435]">
                      {activeTarget.vidPid} · {activeTarget.speed}
                    </dd>
                  </div>
                  <div className="rounded border border-[#e5ecf4] bg-[#fafafb] p-2">
                    <dt className="text-[10px] uppercase text-[#526278]">ADB Status</dt>
                    <dd className="mt-0.5 font-medium text-[#182435]">
                      {activeTarget.adbSerial
                        ? activeTarget.authorized
                          ? `Authorized (${activeTarget.adbSerial})`
                          : `Detected (${activeTarget.adbSerial}) — needs authorization`
                        : 'Not bound via ADB'}
                    </dd>
                  </div>
                  <div className="rounded border border-[#e5ecf4] bg-[#fafafb] p-2">
                    <dt className="text-[10px] uppercase text-[#526278]">MTP Session</dt>
                    <dd className="mt-0.5 font-medium text-[#182435]">
                      {mtpConnected && mtp
                        ? `${mtp.manufacturer || 'Android'} ${mtp.model || ''} (${mtp.storages.length} storage)`
                        : 'Not active'}
                    </dd>
                  </div>
                </dl>

                {adbCaps && (
                  <div className="mt-3 rounded border border-[#e5ecf4] bg-[#fafafb] p-2.5 text-[11px] text-[#34445a]">
                    <span className="font-semibold text-[#182435]">ADB Capabilities:</span>{' '}
                    Normal ({adbCaps.normal ? 'yes' : 'no'}) · Recovery (
                    {adbCaps.recovery ? 'yes' : 'no'}) · Bootloader (
                    {adbCaps.bootloader ? 'yes' : 'no'}) · Download (
                    {adbCaps.download ? 'yes' : 'no'})
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. Active Transport Connection Matrix */}
      <section className="rounded-xl border border-[#d6dfe9] bg-[#fafafb] p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#182435]">
            Active Transport Connection Matrix (BootForge USB × Modem AT × ADB × Fastboot)
          </h3>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!nativeRuntime || refreshing}
              onClick={onScanBus}
              className="rounded-md border border-[#cdd8e6] bg-white px-2.5 py-1 text-xs font-medium text-[#182435] hover:bg-[#eef2f7] disabled:opacity-50"
            >
              Inspect USB Descriptors (bootforgeusb scan)
            </button>
            <button
              type="button"
              disabled={!nativeRuntime || cableDoctorBusy}
              onClick={onRunCableDoctor}
              className="rounded-md border border-[#cdd8e6] bg-white px-2.5 py-1 text-xs font-medium text-[#182435] hover:bg-[#eef2f7] disabled:opacity-50"
            >
              Run USB Cable Doctor (5x Stability Test)
            </button>
          </div>
        </div>

        {usbDevices.length === 0 && adbDevices.length === 0 && fastbootModeDevices.length === 0 ? (
          <p className="mt-3 text-xs text-[#526278]">
            No recognized mobile servicing device currently on the USB bus.
          </p>
        ) : (
          <div className="mt-3 space-y-2.5">
            {targets.map((target) => {
              const hasAdb = Boolean(target.adbSerial);
              const hasMtp =
                mtpConnected &&
                Boolean(target.serial && mtp?.serialNumber && mtp.serialNumber === target.serial);
              const hasFastboot =
                target.transport === 'FASTBOOT' || target.mode.toLowerCase().includes('fastboot');
              const hasOdin = target.mode.toLowerCase().includes('samsung-download');

              return (
                <div
                  key={target.id}
                  className="rounded-lg border border-[#d6dfe9] bg-white p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#182435]">{target.name}</span>
                    <span className="font-mono text-[11px] text-[#526278]">
                      {target.vidPid} · SN: {target.serial || 'Unavailable'}
                    </span>
                  </div>
                  <div className="mt-2.5 grid gap-2 sm:grid-cols-5">
                    <TransportPill
                      title="USB Descriptor"
                      active={Boolean(target.usbUid)}
                      detail={target.usbUid ? 'Connected' : 'Unbound'}
                    />
                    <TransportPill
                      title="Modem (COM/AT)"
                      active={false}
                      detail="Windows parity gap"
                    />
                    <TransportPill
                      title="MTP Session"
                      active={hasMtp}
                      detail={hasMtp ? 'Active' : 'Inactive'}
                    />
                    <TransportPill
                      title="ADB"
                      active={hasAdb && Boolean(target.authorized)}
                      detail={
                        hasAdb
                          ? target.authorized
                            ? 'device'
                            : 'unauthorized'
                          : 'Standby'
                      }
                    />
                    <TransportPill
                      title="Odin / Fastboot"
                      active={hasOdin || hasFastboot}
                      detail={hasOdin ? 'Download' : hasFastboot ? 'Fastboot' : 'Standby'}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Explicit Windows Parity Gap Ledger */}
      <section
        id="studio-parity-ledger"
        className="rounded-xl border border-[#ead3a5] bg-[#fffcf5] p-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#815000]">
              WINDOWS 11 PARITY GAPS (EXPLICITLY LOGGED · NO FAKE CONTROLS)
            </div>
            <h3 className="mt-0.5 text-sm font-semibold text-[#182435]">
              Mac Studio capabilities not yet wired to Windows-native backends
            </h3>
          </div>
          <span className="rounded bg-[#fff6e6] px-2 py-0.5 font-mono text-[10px] font-bold text-[#815000]">
            4 PARITY GAPS
          </span>
        </div>
        <ul className="mt-2.5 grid gap-2 text-xs text-[#34445a] sm:grid-cols-2">
          <li className="rounded-lg border border-[#ead3a5] bg-white p-2.5">
            <div className="font-semibold text-[#182435]">Samsung Serial Modem AT Probe</div>
            <div className="mt-0.5 text-[11px] text-[#526278]">
              Mac uses <code>/dev/cu.SAMSUNG_MDM</code>; Windows COM port <code>AT+DEVCONINFO</code> enumeration is not yet wired.
            </div>
          </li>
          <li className="rounded-lg border border-[#ead3a5] bg-white p-2.5">
            <div className="font-semibold text-[#182435]">Apple / iDevice Servicing (libimobiledevice / irecovery)</div>
            <div className="mt-0.5 text-[11px] text-[#526278]">
              Apple USB VID <code>0x05AC</code> is detected via BootForge USB; Windows-native <code>ideviceinfo</code> / <code>irecovery</code> helpers are not bundled yet.
            </div>
          </li>
          <li className="rounded-lg border border-[#ead3a5] bg-white p-2.5">
            <div className="font-semibold text-[#182435]">Encrypted Intake Log (AES-GCM + DPAPI)</div>
            <div className="mt-0.5 text-[11px] text-[#526278]">
              Mac uses Keychain + CryptoKit AES-GCM; Windows DPAPI sealed intake vault is pending implementation.
            </div>
          </li>
          <li className="rounded-lg border border-[#ead3a5] bg-white p-2.5">
            <div className="font-semibold text-[#182435]">Unrestricted Shell Console</div>
            <div className="mt-0.5 text-[11px] text-[#526278]">
              Mac&apos;s raw <code>/bin/sh -c</code> runner is intentionally withheld in Tauri; use audited workflow jobs and read-only telemetry.
            </div>
          </li>
        </ul>
      </section>
    </div>
  );
}
