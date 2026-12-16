import type { UsbDeviceRecord, WorkstationReadiness } from '../../lib/desktop';
import type { UsbScanState } from '../../lib/usbScanStatus';
import { STUDIO_MODULES, type StudioModuleId } from './types';

type StudioSidebarProps = {
  activeModule: StudioModuleId;
  onSelectModule: (id: StudioModuleId, anchorId: string) => void;
  workstation: WorkstationReadiness | null;
  usbStatus: {
    message: string;
    showDevices: boolean;
  };
  usbScanState: UsbScanState;
  manifestError: string | null;
  usbDevices: UsbDeviceRecord[];
  onInspectUsbDevice: (deviceUid: string) => void;
};

function hex4(value: number): string {
  return value.toString(16).padStart(4, '0').toUpperCase();
}

function ToolBadge({
  name,
  statusLabel,
  ok,
}: {
  name: string;
  statusLabel: string;
  ok: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-2 text-[11px]">
      <div className="flex min-w-0 items-center gap-1.5">
        <span
          className={`h-2 w-2 shrink-0 rounded-full ${ok ? 'bg-emerald-600' : 'bg-[#a33d0d]'}`}
          aria-hidden="true"
        />
        <span className="truncate font-medium text-[#182435]">{name}</span>
      </div>
      <span className="shrink-0 font-mono text-[10px] text-[#526278]">{statusLabel}</span>
    </div>
  );
}

/**
 * Port of Swift `MainStudioView` 254px left sidebar + `TOOLS & PORTS` card.
 */
export function StudioSidebar({
  activeModule,
  onSelectModule,
  workstation,
  usbStatus,
  usbScanState,
  manifestError,
  usbDevices,
  onInspectUsbDevice,
}: StudioSidebarProps) {
  const toolMap = new Map((workstation?.tools ?? []).map((t) => [t.id, t]));
  const adbTool = toolMap.get('adb');
  const fastbootTool = toolMap.get('fastboot');
  const heimdallTool = toolMap.get('heimdall');

  return (
    <aside className="bw-navigation flex w-[254px] shrink-0 flex-col justify-between overflow-y-auto border-r border-[#d6dfe9] bg-[#f6f7f9] p-3">
      <div>
        <nav aria-label="Workspace navigation" className="bw-nav">
          <div className="bw-nav-title px-2 font-mono text-[10px] font-bold tracking-[0.1em] text-[#a33d0d]">
            BOBFWTOOLS WORKSPACE
          </div>
          {STUDIO_MODULES.map((mod) => {
            const isSelected = activeModule === mod.id;
            return (
              <a
                key={mod.id}
                href={`#${mod.anchorId}`}
                onClick={(event) => {
                  event.preventDefault();
                  onSelectModule(mod.id, mod.anchorId);
                }}
                aria-current={isSelected ? 'page' : undefined}
                className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[12.5px] transition ${
                  isSelected
                    ? 'border-[#a33d0d]/35 bg-[#a33d0d]/12 font-semibold text-[#a33d0d]'
                    : 'border-transparent text-[#263c59] hover:border-[#d6dfe9] hover:bg-white'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`h-4 w-[3px] shrink-0 rounded-sm ${
                      isSelected ? 'bg-[#a33d0d]' : 'bg-transparent'
                    }`}
                  />
                  <span className="truncate">{mod.label}</span>
                </span>
                {mod.badge && (
                  <span className="shrink-0 rounded bg-[#fff6e6] px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#815000]">
                    {mod.badge}
                  </span>
                )}
              </a>
            );
          })}
        </nav>

        <div className="bw-nav-divider" aria-hidden="true" />

        <div className="rounded-[10px] border border-[#d6dfe9] bg-[#fafafb] p-2.5">
          <div className="mb-2 font-mono text-[9.5px] font-bold tracking-[0.08em] text-[#815000]">
            TOOLS &amp; PORTS
          </div>
          <div className="space-y-1.5">
            <ToolBadge name="BootForge USB (rusb)" statusLabel="Embedded" ok={true} />
            <ToolBadge
              name="Android ADB"
              statusLabel={adbTool ? (adbTool.present ? 'PATH / SDK' : 'Missing') : 'Probe pending'}
              ok={Boolean(adbTool?.present)}
            />
            <ToolBadge
              name="Fastboot"
              statusLabel={
                fastbootTool ? (fastbootTool.present ? 'PATH / SDK' : 'Missing') : 'Probe pending'
              }
              ok={Boolean(fastbootTool?.present)}
            />
            <ToolBadge
              name="Heimdall (Odin)"
              statusLabel={
                heimdallTool ? (heimdallTool.present ? 'Installed' : 'Optional') : 'Probe pending'
              }
              ok={Boolean(heimdallTool?.present)}
            />
            <ToolBadge name="Samsung Modem (AT)" statusLabel="COM parity gap" ok={false} />
            <ToolBadge name="libimobiledevice" statusLabel="Win parity gap" ok={false} />
            <ToolBadge name="irecovery (DFU)" statusLabel="Win parity gap" ok={false} />
          </div>
        </div>
      </div>

      <div className="mt-4">
        <div className="mb-1.5 flex items-center justify-between">
          <h2 className="text-[11px] font-semibold uppercase tracking-wide text-[#526278]">
            Physical USB
          </h2>
          <span className="font-mono text-[10px] text-[#526278]">{usbScanState}</span>
        </div>

        <div
          role="status"
          className="rounded-lg border border-[#d6dfe9] bg-white p-2.5 text-xs text-[#34445a]"
        >
          {usbStatus.message}
        </div>
        {manifestError !== null && (
          <div role="alert" className="mt-1.5 text-xs font-medium text-[#9b2525]">
            {manifestError}
          </div>
        )}

        {usbStatus.showDevices && (
          <ul className="mt-2 space-y-1.5">
            {usbDevices.map((device) => (
              <li key={device.deviceUid}>
                <button
                  type="button"
                  onClick={() => onInspectUsbDevice(device.deviceUid)}
                  className="w-full rounded-lg border border-[#d6dfe9] bg-white p-2 text-left transition hover:border-[#a33d0d]/50 hover:bg-[#fff3ea]/40"
                >
                  <div className="truncate text-xs font-semibold text-[#182435]">
                    {device.productName || device.manufacturer || 'USB device'}
                  </div>
                  <div className="mt-0.5 text-[11px] font-medium text-[#a33d0d]">
                    {device.platformHint} · {device.mode}
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-[#526278]">
                    {hex4(device.vendorId)}:{hex4(device.productId)} · {device.speed}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
