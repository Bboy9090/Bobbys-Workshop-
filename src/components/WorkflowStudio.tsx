const CARRIERS = ['T-Mobile', 'AT&T', 'Verizon', 'Visible', 'Boost Mobile', 'Metro', 'Cricket', 'US Cellular', 'Unlocked / OEM', 'Other / Unknown'];

export function WorkflowStudio({ stages, authorized, model, onChange }: {
  stages: string[];
  authorized: boolean;
  model: string | null;
  onChange: (stages: string[]) => void;
}) {
  const eligible = authorized && !!model && /^SM-[A-Z0-9-]+$/i.test(model);
  const reason = !authorized ? 'An authorized ADB transport is required before editing this trial.' : !model ? 'Exact Samsung model not verified.' : 'Requires a verified Samsung SM-model.';
  return <div aria-label="Gated experimental workflow stages">
    {!eligible && <p className="mt-2 text-xs text-amber-200">Stages locked: {reason}</p>}
    <div className="mt-3 grid gap-2 sm:grid-cols-3">
      {stages.map((carrier, index) => <div key={index} className="rounded border border-slate-700 p-3">
        <label className="block text-[11px] uppercase text-slate-500" htmlFor={`spin-stage-${index}`}>Stage {index + 1} / {stages.length}</label>
        <select id={`spin-stage-${index}`} disabled={!eligible} title={!eligible ? reason : 'Experimental planning; no firmware writes'} value={carrier}
          onChange={event => onChange(stages.map((item, step) => step === index ? event.target.value : item))}
          className="mt-2 w-full rounded border border-slate-600 bg-slate-950 px-2 py-2 text-sm text-white disabled:cursor-not-allowed disabled:opacity-40">
          {CARRIERS.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
      </div>)}
    </div>
  </div>;
}
