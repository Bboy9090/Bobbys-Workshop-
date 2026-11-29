import type { AdbDeviceRecord, WorkflowJobRecord } from '../lib/desktop';
import { isRetryTargetOnline } from '../state/device-session';

export function JobHistory({ jobs, adb, busy, nativeRuntime, onRefresh, onRetry, onExport }: {
  jobs: WorkflowJobRecord[];
  adb: AdbDeviceRecord[];
  busy: boolean;
  nativeRuntime: boolean;
  onRefresh: () => void;
  onRetry: (id:string) => void;
  onExport: (id:string) => void;
}) {
  return <section className="mb-4 rounded-lg border border-slate-800 bg-slate-900/60 p-5" aria-label="Job history">
    <div className="flex items-start justify-between gap-3">
      <div><h2 className="text-sm font-semibold text-white">Recent one-click jobs</h2>
      <p className="mt-1 text-sm text-slate-400">Audited runs tied to their original device identity.</p></div>
      <button type="button" onClick={onRefresh} className="rounded border border-slate-700 px-3 py-1.5 text-xs text-slate-300">Refresh jobs</button>
    </div>
    <div className="mt-3 space-y-2">
      {jobs.length === 0 ? <p className="text-sm text-slate-500">No job receipts in the current history.</p> : jobs.slice(0,8).map(job => {
        const canRetry = isRetryTargetOnline(job,adb);
        return <div key={job.id} className="rounded border border-slate-800 bg-slate-950/50 p-3">
          <div className="flex flex-wrap justify-between gap-2"><span className="font-mono text-xs text-white">{job.workflowId}</span>
          <span className={job.state === 'completed' && job.verified ? 'text-xs text-emerald-300' : job.state === 'failed' ? 'text-xs text-red-300' : 'text-xs text-amber-300'}>{job.state}{job.verified ? ' · verified' : ' · unverified'}</span></div>
          <p className="mt-1 break-all text-xs text-slate-400">{job.summary}</p>
          <p className="mt-1 font-mono text-[10px] text-slate-500">Device: {job.serial || 'not recorded'} · Job: {job.id}</p>
          {job.retryOf && <p className="text-[10px] text-slate-500">Retry of {job.retryOf}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={busy || !nativeRuntime} onClick={() => onExport(job.id)} className="rounded border border-teal-800 px-2 py-1 text-[11px] text-teal-200 disabled:opacity-40">Export receipt</button>
            {job.state === 'failed' && <button type="button" disabled={busy || !nativeRuntime || !canRetry} title={canRetry ? 'Retry on the original authorized device' : 'Original serial unavailable or ADB unauthorized'} onClick={() => onRetry(job.id)} className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-300 disabled:opacity-40">Retry</button>}
          </div>
          {job.evidence.length > 0 && <details className="mt-2 text-[10px] text-slate-500"><summary>Evidence</summary><div className="mt-1 break-all">{job.evidence.join(' · ')}</div></details>}
        </div>;
      })}
    </div>
  </section>;
}
