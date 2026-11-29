import { useCallback, useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';

export interface LogcatLine { serial: string; line: string; timestampMs: number }
const MAX_VISIBLE_LINES = 250;

export function useLogcatStream(serial: string | null) {
  const [lines, setLines] = useState<LogcatLine[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const subscriptions = Promise.all([
      listen<LogcatLine>('bobfw://logcat_line', ({ payload }) => {
        if (!alive || payload.serial !== serial) return;
        setLines(previous => [...previous.slice(-(MAX_VISIBLE_LINES - 1)), payload]);
      }),
      listen<string>('bobfw://logcat_finished', ({ payload }) => {
        if (alive && payload === serial) setRunning(false);
      }),
    ]);
    return () => { alive = false; void subscriptions.then(unsubscribers => unsubscribers.forEach(unsubscribe => unsubscribe())); };
  }, [serial]);
  const start = useCallback(async () => {
    if (!serial || running) return;
    setLines([]); setError(null); setRunning(true);
    try { await invoke('start_bounded_logcat_stream', { serial, maxLines: MAX_VISIBLE_LINES }); }
    catch (cause) { setRunning(false); setError(String(cause)); }
  }, [serial, running]);
  return { lines, running, error, start };
}
