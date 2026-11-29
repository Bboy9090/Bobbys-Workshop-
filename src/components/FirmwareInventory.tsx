import { useState } from 'react';
import { filterInventory, readInventoryJson, validateInventoryRecord, type FirmwareInventoryRecord } from '../lib/firmware-inventory';

const KEY = 'bobfwtools.firmware-inventory.v1';
function initialRecords(): FirmwareInventoryRecord[] {
  try { return readInventoryJson(localStorage.getItem(KEY) || '[]'); } catch { return []; }
}
export function FirmwareInventory() {
  const [records, setRecords] = useState<FirmwareInventoryRecord[]>(initialRecords);
  const [query, setQuery] = useState('');
  const [visible, setVisible] = useState(false);
  const [payload, setPayload] = useState('');
  const [error, setError] = useState('');
  const [form, setForm] = useState({brand:'',model:'',region:'',carrier:'',build:'',version:'',sourceUrl:'',sha256:'',filename:''});
  const persist = (next: FirmwareInventoryRecord[]) => {
    try { localStorage.setItem(KEY, JSON.stringify(next)); setRecords(next); setError(''); }
    catch { setError('Could not save inventory locally; previous records preserved'); }
  };
  const add = () => {
    try {
      const record = validateInventoryRecord({...form, state:'discovered'});
      if (records.some(item => item.id === record.id)) throw Error('That manufacturer/model/region/carrier/build is already in the inventory');
      persist([...records,record]);
    } catch (e) { setError(String(e)); }
  };
  return <section className="mt-3 rounded border border-slate-700 p-3 text-xs">
    <button type="button" className="font-semibold text-cyan-300" onClick={()=>setVisible(!visible)}>
      {visible ? 'Hide' : 'Open'} local firmware inventory ({records.length} records)
    </button>
    <p className="mt-1 text-slate-400">Manual metadata ledger on this Mac. No firmware packages are downloaded, verified or approved for flashing by adding an entry.</p>
    {visible && <>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {(Object.keys(form) as (keyof typeof form)[]).map(key=>
          <label key={key} className="text-slate-300">{key}
            <input aria-label={'Firmware '+key} value={form[key]} onChange={e=>setForm({...form,[key]:e.target.value})}
              className="mt-1 w-full rounded border border-slate-600 bg-slate-900 p-2 text-white" />
          </label>)}
      </div>
      <button type="button" onClick={add} className="mt-2 rounded bg-cyan-700 px-3 py-2 font-semibold text-white">Add firmware metadata</button>
      <div className="mt-3">
        <label className="text-slate-300">Import inventory JSON (replaces current local records)
          <textarea value={payload} onChange={e=>setPayload(e.target.value)}
            className="mt-1 block h-16 w-full rounded border border-slate-600 bg-slate-900 p-2 text-white" />
        </label>
        <button type="button" className="mt-2 rounded border border-slate-500 px-3 py-2 text-slate-100"
          onClick={()=>{try {persist(readInventoryJson(payload));} catch(e){setError(String(e));}}}>Validate and import JSON</button>
        <button type="button" className="ml-2 mt-2 rounded border border-slate-500 px-3 py-2 text-slate-100"
          onClick={()=>{setPayload(JSON.stringify(records,null,2));setError('');}}>Show export JSON</button>
      </div>
      {error && <p role="alert" className="mt-2 text-amber-300">{error}</p>}
      <input aria-label="Filter inventory" placeholder="Filter model, build, region or carrier" value={query}
        onChange={e=>setQuery(e.target.value)} className="mt-3 w-full rounded border border-slate-600 bg-slate-900 p-2 text-white"/>
      <div className="mt-2 max-h-64 space-y-2 overflow-auto">
        {filterInventory(records,query).map(record=><div key={record.id} className="rounded border border-slate-700 p-2">
          <div className="font-semibold text-white">{record.brand} {record.model} · {record.build}</div>
          <div className="text-slate-300">{record.region || 'Region unknown'} · {record.carrier || 'Carrier unknown'} · {record.version || 'Version unknown'} · {record.state}</div>
          {record.sha256 && <div className="break-all text-slate-400">Declared SHA-256: {record.sha256} (not verified)</div>}
          <button type="button" className="mt-1 text-amber-300 underline" onClick={()=>persist(records.filter(item=>item.id!==record.id))}>Remove entry</button>
        </div>)}
      </div>
    </>}
  </section>;
}
