// Server-only provider authority. Not a public HTTP route.
import { licenseKeyLookup } from './lookup.js';

const ORIGIN = 'https://api.lemonsqueezy.com';
const MAX_BODY = 128 * 1024;
const LEASE_SECONDS = 30 * 24 * 60 * 60;
const SOFTWARE_FEATURES = new Set(['diagnostics', 'reports']);
const APPROVED_EDITIONS = new Set(['standard', 'pro']);
const opaque = (v) => typeof v === 'string' && /^[a-f0-9]{32}$/.test(v);
const uuid = (v) => typeof v === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const positive = (v) => Number.isSafeInteger(v) && v > 0;
const denied = (code) => { throw new Error(code); };

function catalog(entries) {
  if (!Array.isArray(entries) || !entries.length) denied('PRODUCT_MAPPING_MISSING');
  const map = new Map();
  for (const e of entries) {
    if (!positive(e.storeId) || !positive(e.productId) || !positive(e.variantId)
        || !APPROVED_EDITIONS.has(e.edition) || !Array.isArray(e.features)
        || e.features.some(f => !SOFTWARE_FEATURES.has(f))
        || new Set(e.features).size !== e.features.length) denied('PRODUCT_MAPPING_INVALID');
    const key = [e.storeId, e.productId, e.variantId].join(':');
    if (map.has(key)) denied('PRODUCT_MAPPING_DUPLICATE');
    map.set(key, Object.freeze({edition: e.edition, features: Object.freeze([...e.features].sort())}));
  }
  return map;
}

async function jsonRequest(fetcher, path, options) {
  let response;
  try {
    response = await fetcher(ORIGIN + path, { ...options, redirect: 'error', signal: AbortSignal.timeout(8000) });
  } catch { denied('PROVIDER_UNAVAILABLE'); }
  if (!response.ok) denied(response.status === 429 || response.status >= 500 ? 'PROVIDER_UNAVAILABLE' : 'PROVIDER_REJECTED');
  if (!response.body) denied('PROVIDER_RESPONSE_INVALID');
  const reader = response.body.getReader();
  let size = 0;
  const chunks = [];
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) denied('PROVIDER_RESPONSE_TOO_LARGE');
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch { denied('PROVIDER_RESPONSE_INVALID'); }
  finally { await reader.cancel().catch(() => {}); }
}

function resource(body, type, id) {
  if (body?.data?.type !== type || body.data.id !== String(id) || !body.data.attributes)
    denied('PROVIDER_RESOURCE_MISMATCH');
  return body.data.attributes;
}

function expiration(value, now) {
  if (value === null) return now + LEASE_SECONDS;
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(value))
    denied('PROVIDER_EXPIRATION_INVALID');
  const parsedMillis = Date.parse(value);
  // Date.parse can normalize impossible dates (e.g. February 30) instead of rejecting them.
  // Compare civil UTC components before the protocol deliberately floors to whole seconds.
  if (!Number.isFinite(parsedMillis) || new Date(parsedMillis).toISOString().slice(0, 19) !== value.slice(0, 19))
    denied('PROVIDER_EXPIRATION_INVALID');
  const parsed = Math.floor(parsedMillis / 1000);
  if (!Number.isSafeInteger(parsed) || parsed <= now) denied('LICENSE_EXPIRED');
  return Math.min(parsed, now + LEASE_SECONDS);
}

/** Config and transport originate from the service process, never request JSON. */
export function createProviderAuthority({products, apiKey, pepper, fetcher = globalThis.fetch}) {
  const tiers = catalog(products);
  if (typeof apiKey !== 'string' || !apiKey.trim() || typeof pepper !== 'string' || pepper.length < 32)
    denied('PROVIDER_CONFIGURATION_MISSING');
  const api = async (type, id) => resource(await jsonRequest(fetcher, '/v1/' + type + '/' + id, {
    method: 'GET', headers: {Accept:'application/vnd.api+json', Authorization:'Bearer ' + apiKey}
  }), type, id);

  // Revalidate an already-created provider activation. This function never creates a
  // provider seat, issues a lease or treats local HMAC state as authority.
  async function validateSeat({licenseKey, instanceId, installationId, nonce}) {
    if (typeof licenseKey !== 'string' || !uuid(instanceId) || !opaque(installationId)
        || !opaque(nonce) || licenseKey.length < 16 || licenseKey.length > 256 || licenseKey.trim() !== licenseKey)
      denied('INVALID_ACTIVATION_REQUEST');
    const data = await jsonRequest(fetcher, '/v1/licenses/validate', {
      method:'POST', headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},
      body: new URLSearchParams({license_key:licenseKey, instance_id:instanceId})
    });
    if (data?.valid !== true || data.error !== null || data.license_key?.status !== 'active'
        || data.license_key.key !== licenseKey || !positive(data.license_key.id)
        || data.instance?.id !== instanceId || data.instance.name !== installationId)
      denied('LICENSE_OR_SEAT_INVALID');
    const m = data.meta;
    if (!m || ![m.store_id,m.product_id,m.variant_id,m.order_id,m.order_item_id,m.customer_id].every(positive))
      denied('PROVIDER_METADATA_INVALID');
    const tier = tiers.get([m.store_id,m.product_id,m.variant_id].join(':'));
    if (!tier) denied('PRODUCT_NOT_APPROVED');
    const [order, item, variant] = await Promise.all([
      api('orders',m.order_id),api('order-items',m.order_item_id),api('variants',m.variant_id)
    ]);
    if (order.store_id !== m.store_id || order.customer_id !== m.customer_id || order.test_mode !== false
        || order.status !== 'paid' || order.refunded !== false)
      denied('ORDER_NOT_ELIGIBLE');
    if (item.order_id !== m.order_id || item.product_id !== m.product_id || item.variant_id !== m.variant_id
        || variant.product_id !== m.product_id || variant.test_mode !== false || variant.is_subscription !== false)
      denied('ORDER_ITEM_OR_VARIANT_NOT_ELIGIBLE');
    const now = Math.floor(Date.now()/1000);
    return Object.freeze({
      lookup:licenseKeyLookup(licenseKey,pepper), storeId:m.store_id, orderId:m.order_id,
      providerLicenseId:data.license_key.id, instanceId, installationId, nonce,
      edition:tier.edition, features:tier.features, issuedAt:now,
      expiresAt:expiration(data.license_key.expires_at,now)
    });
  }
  return Object.freeze({validateSeat});
}
