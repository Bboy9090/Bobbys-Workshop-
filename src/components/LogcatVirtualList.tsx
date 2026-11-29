import { useMemo, useRef, useState } from 'react';
import type { LogcatLine } from '../hooks/useLogcatStream';

interface Props { lines: LogcatLine[]; height?: number; rowHeight?: number }
export function LogcatVirtualList({ lines, height = 320, rowHeight = 24 }: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const start = Math.max(0, Math.floor(scrollTop / rowHeight) - 3);
  const end = Math.min(lines.length, Math.ceil((scrollTop + height) / rowHeight) + 3);
  const visible = useMemo(() => lines.slice(start, end), [lines, start, end]);
  return <div ref={viewport} role="log" aria-label="ADB logcat output" onScroll={event => setScrollTop(event.currentTarget.scrollTop)} className="overflow-auto rounded border border-slate-700 bg-slate-950 font-mono text-xs" style={{ height }}>
    <div style={{ height: lines.length * rowHeight, position: 'relative' }}>
      <div style={{ position: 'absolute', top: start * rowHeight, width: '100%' }}>
        {visible.map((entry, offset) => <div key={`${start + offset}-${entry.timestampMs}`} title={entry.line} className="flex gap-3 overflow-hidden whitespace-nowrap px-3 text-slate-300" style={{ height: rowHeight, lineHeight: `${rowHeight}px` }}>
          <span className="shrink-0 text-slate-500">{new Date(entry.timestampMs).toLocaleTimeString()}</span>
          <span className="truncate">{entry.line}</span>
        </div>)}
      </div>
    </div>
  </div>;
}
