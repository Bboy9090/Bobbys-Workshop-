export type FirmwareInventoryRecord = {
  id: string;
  brand: string;
  model: string;
  region: string;
  carrier: string;
  build: string;
  version: string;
  sourceUrl: string;
  sha256: string;
  filename: string;
  state: 'discovered' | 'downloaded-unverified' | 'hash-matched';
  addedAt: string;
};
const clean = (value: unknown, max = 140): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';
export function validateInventoryRecord(raw: unknown): FirmwareInventoryRecord {
  if (!raw || typeof raw !== 'object') throw new Error('Firmware record must be an object');
  const item = raw as Record<string, unknown>;
  const brand = clean(item.brand, 80), model = clean(item.model, 80);
  const region = clean(item.region, 40), carrier = clean(item.carrier, 40);
  const build = clean(item.build), version = clean(item.version);
  const sha256 = clean(item.sha256, 64).toLowerCase();
  const sourceUrl = clean(item.sourceUrl, 1000);
  const filename = clean(item.filename, 255);
  if (!brand || !model || !build) throw new Error('Manufacturer, exact model, and build are required');
  if (sha256 && !/^[a-f0-9]{64}$/.test(sha256)) throw new Error('SHA-256 must be 64 hexadecimal characters');
  if (sourceUrl && (!/^https:\/\//i.test(sourceUrl) || !/^https:\/\/[^\s/]+/i.test(sourceUrl))) throw new Error('Source must be an HTTPS URL');
  if (filename && (filename.includes('/') || filename.includes('\\') || filename.includes('..'))) throw new Error('Filename must not contain a path');
  const state = item.state === 'downloaded-unverified' || item.state === 'hash-matched'
    ? item.state : 'discovered';
  // A user-editable inventory cannot award integrity status without independent evidence.
  if (state === 'hash-matched') throw new Error('Hash-matched status requires a separate verified checksum receipt');
  const addedAt = typeof item.addedAt === 'string' && !Number.isNaN(Date.parse(item.addedAt))
    ? item.addedAt : new Date().toISOString();
  const id = clean(item.id, 120) || [brand, model, region, carrier, build].join(':').toUpperCase();
  return { id, brand, model, region, carrier, build, version, sourceUrl, sha256, filename, state, addedAt };
}
export function readInventoryJson(json: string): FirmwareInventoryRecord[] {
  if (json.length > 2_000_000) throw new Error('Inventory import exceeds 2 MB');
  const input: unknown = JSON.parse(json);
  if (!Array.isArray(input) || input.length > 5000) throw new Error('Expected an array of up to 5000 firmware records');
  const records = input.map(validateInventoryRecord);
  if (new Set(records.map(record => record.id)).size !== records.length) throw new Error('Duplicate firmware record IDs');
  return records;
}
export function filterInventory(records: FirmwareInventoryRecord[], query: string): FirmwareInventoryRecord[] {
  const q = query.trim().toLocaleLowerCase();
  return records.filter(record => !q || [record.brand, record.model, record.region, record.carrier, record.build, record.version].some(field => field.toLocaleLowerCase().includes(q)));
}
