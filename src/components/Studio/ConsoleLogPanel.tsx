import { useState } from 'react';
import type { StudioLogEntry, StudioLogLevel } from './types';

type ConsoleMode = 'logs' | 'telemetry' | 'dual';

type ConsoleLogPanelProps = {
  logs: StudioLogEntry[];
  onClearLogs: () => void;
  usbCount: number;
  adbCount: number;
  fastbootCount: number;
  mtpConnected: boolean;
  linkGrade: string;
  commandCount: number | null;
};

function badgeTone(level: StudioLogLevel): string {
  switch (level) {
    case 'OK':
      return 'bg-emerald-100 text-emerald-800';
    case 'CMD':
      return 'bg-[#fff3ea] text-[#a33d0d]';
    case 'WARN':
      return 'bg-[#fff6e6] text-[#815000]';
    case 'ERR':
      return 'bg-[#fff0f0] text-[#9b2525]';
    default:
      return 'bg-slate-200/80 text-[#34445a]';
  }
}

/**
 * Right-hand panel ported from Swift `ConsoleLogPanel` (`Execution Logs`,
 * `Telemetry Visualizer`, `Live Dual Monitor`). Strictly factual — no raw shell execution.
 */
export function ConsoleLogPanel({
  logs,
  onClearLogs,
  usbCount,
  adbCount,
  fastbootCount,
  mtpConnected,
  linkGrade,
  commandCount,
}: ConsoleLogPanelProps) {
  const [mode, setMode] = useState<ConsoleMode>('logs');
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const text = logs
      .map((item) => `[${item.timestamp}] [${item.level}] ${item.message}`)
      .join('\n');
    try {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API unavailable in restricted/headless environment.
    }
  };

  const telemetryTiles = (
    <div className="grid grid-cols-2 gap-2 p-3">
      <div className="rounded-lg border border-[#d6dfe9] bg-white p-2.5">
        <div className="text-[10px] font-bold uppercase text-[#526278]">USB Descriptors</div>
        <div className="mt-1 font-mono text-base font-bold text-[#182435]">{usbCount}</div>
      </div>
      <div className="rounded-lg border border-[#d6dfe9] bg-white p-2.5">
        <div className="text-[10px] font-bold uppercase text-[#526278]">ADB Targets</div>
        <div className="mt-1 font-mono text-base font-bold text-[#182435]">{adbCount}</div>
      </div>
      <div className="rounded-lg border border-[#d6dfe9] bg-white p-2.5">
        <div className="text-[10px] font-bold uppercase text-[#526278]">Fastboot</div>
        <div className="mt-1 font-mono text-base font-bold text-[#182435]">{fastbootCount}</div>
      </div>
      <div className="rounded-lg border border-[#d6dfe9] bg-white p-2.5">
        <div className="text-[10px] font-bold uppercase text-[#526278]">MTP Session</div>
        <div className="mt-1 font-mono text-base font-bold text-[#182435]">
          {mtpConnected ? 'Active' : 'Idle'}
        </div>
      </div>
      <div className="rounded-lg border border-[#d6dfe9] bg-white p-2.5">
        <div className="text-[10px] font-bold uppercase text-[#526278]">Link Grade</div>
        <div className="mt-1 font-mono text-sm font-bold text-[#a33d0d]">
          {linkGrade.toUpperCase()}
        </div>
      </div>
      <div className="rounded-lg border border-[#d6dfe9] bg-white p-2.5">
        <div className="text-[10px] font-bold uppercase text-[#526278]">IPC Manifest</div>
        <div className="mt-1 font-mono text-sm font-bold text-[#182435]">
          {commandCount === null ? 'Pending' : `${commandCount} cmds`}
        </div>
      </div>
    </div>
  );

  const logList = (
    <div className="min-h-0 flex-1 overflow-y-auto bg-white p-3">
      {logs.length === 0 ? (
        <div className="text-xs text-[#526278]">
          No runtime events logged yet. Run Scan now or Diagnose This Phone.
        </div>
      ) : (
        <div className="space-y-2">
          {logs.map((item) => (
            <div key={item.id} className="flex items-start gap-2 font-mono text-[11px]">
              <span className="shrink-0 text-[#526278]">{item.timestamp}</span>
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-bold ${badgeTone(item.level)}`}
              >
                {item.level}
              </span>
              <span className="break-words text-[#182435]">{item.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <aside
      aria-label="Console and Telemetry Panel"
      className="flex w-full shrink-0 flex-col border-t border-[#d6dfe9] bg-[#f6f7f9] xl:w-[360px] xl:border-l xl:border-t-0"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#d6dfe9] px-3 py-2">
        <div role="tablist" aria-label="Console display mode" className="flex rounded-md border border-[#cdd8e6] bg-white p-0.5 text-[11px]">
          {(
            [
              ['logs', 'Execution Logs'],
              ['telemetry', 'Telemetry Visualizer'],
              ['dual', 'Live Dual Monitor'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              onClick={() => setMode(id)}
              className={`rounded px-2 py-1 font-medium transition ${
                mode === id ? 'bg-[#a33d0d] text-white' : 'text-[#526278] hover:text-[#182435]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === 'logs' && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="rounded border border-[#cdd8e6] bg-white px-2 py-1 text-[11px] text-[#34445a] hover:bg-[#eef2f7]"
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button
              type="button"
              onClick={onClearLogs}
              className="rounded border border-[#cdd8e6] bg-white px-2 py-1 text-[11px] text-[#34445a] hover:bg-[#eef2f7]"
            >
              Clear
            </button>
          </div>
        )}
      </div>

      {mode === 'telemetry' && <div className="flex-1 overflow-y-auto">{telemetryTiles}</div>}
      {mode === 'dual' && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="border-b border-[#d6dfe9]">{telemetryTiles}</div>
          {logList}
        </div>
      )}
      {mode === 'logs' && logList}

      <div className="border-t border-[#d6dfe9] bg-[#fafafb] px-3 py-2 text-[10.5px] text-[#526278]">
        Audited Tauri IPC only — raw shell execution is intentionally withheld on Windows.
      </div>
    </aside>
  );
}
