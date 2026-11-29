export function DeviceHeader({ scanning, blocked, nativeRuntime, adbReady, androidUsbCount, readiness, onScan }: {
  scanning: boolean;
  blocked: boolean;
  nativeRuntime: boolean;
  adbReady: number;
  androidUsbCount: number;
  readiness: string;
  onScan: () => void;
}) {
  return <section className="bob-hero mb-5 rounded-2xl p-5 sm:p-6" aria-label="BobFWTools command center">
    <div className="flex flex-wrap items-start justify-between gap-5">
      <div className="max-w-xl">
        <div className="bob-eyebrow">Welcome to the fantastic world of fixing</div>
        <h2 className="mt-2 text-2xl font-black tracking-tight text-white sm:text-3xl">BIG REPAIR ENERGY. <span className="bob-gradient-text">ZERO GUESSWORK.</span></h2>
        <p className="mt-2 text-sm leading-6 text-slate-300">Connect a device, identify its live transports and choose available repair operations.</p>
      </div>
      <div className="flex flex-col gap-2">
        <button type="button" onClick={onScan} disabled={scanning || blocked || !nativeRuntime} className="bob-accent rounded-xl px-5 py-3 text-sm font-black disabled:opacity-40">{scanning ? 'RUNNING THE CHECKUP…' : 'AUTO SCAN ↗'}</button>
        <span className="text-center text-[11px] text-slate-400">Read-only diagnostics · no reset or flashing</span>
      </div>
    </div>
    <div className="mt-5 grid gap-2 border-t border-white/10 pt-4 sm:grid-cols-3">
      <div className="bob-stage rounded-lg p-3"><div className="bob-eyebrow">Android ADB</div><div className="mt-1 font-bold text-white">{adbReady} authorized</div></div>
      <div className="bob-stage rounded-lg p-3"><div className="bob-eyebrow">Android USB</div><div className="mt-1 font-bold text-white">{androidUsbCount} detected</div></div>
      <div className="bob-stage rounded-lg p-3"><div className="bob-eyebrow">Repair readiness</div><div className="mt-1 font-bold text-white">{readiness}</div></div>
    </div>
  </section>;
}
