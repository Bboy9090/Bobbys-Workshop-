import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createProviderAuthority} from '../../server/licensing/provider-authority.js';
import {authorizeExistingSeat} from '../../server/licensing/authorize-seat.js';
import {licenseKeyLookup} from '../../server/licensing/lookup.js';

const req={licenseKey:'fixture-only-license-key',instanceId:'00000000-0000-4000-8000-000000000001',
  installationId:'1'.repeat(32),nonce:'2'.repeat(32)};
const products=[{storeId:10,productId:20,variantId:30,edition:'pro',features:['reports','diagnostics']}];
const config={products,apiKey:'fixture-only',pepper:'x'.repeat(32)};
function fixtures() {return {
  '/v1/licenses/validate':{valid:true,error:null,license_key:{id:40,status:'active',key:req.licenseKey,expires_at:null},
    instance:{id:req.instanceId,name:req.installationId},meta:{store_id:10,product_id:20,variant_id:30,order_id:50,order_item_id:60,customer_id:70}},
  '/v1/orders/50':{data:{type:'orders',id:'50',attributes:{store_id:10,customer_id:70,status:'paid',refunded:false,test_mode:false}}},
  '/v1/order-items/60':{data:{type:'order-items',id:'60',attributes:{order_id:50,product_id:20,variant_id:30}}},
  '/v1/variants/30':{data:{type:'variants',id:'30',attributes:{product_id:20,is_subscription:false,test_mode:false}}}
};}
function authority(mutate=()=>{}) {
  const f=fixtures(); mutate(f);
  const calls=[];
  const a=createProviderAuthority({...config,fetcher:async(url,opt)=>{
    const u=new URL(url); assert.equal(u.origin,'https://api.lemonsqueezy.com');
    assert.equal(opt.redirect,'error'); assert.ok(opt.signal); calls.push(u.pathname);
    if(u.pathname==='/v1/licenses/validate'){
      assert.equal(opt.body.get('license_key'),req.licenseKey); assert.equal(opt.body.get('instance_id'),req.instanceId);
      assert.equal(opt.headers.Authorization,undefined);
    } else { assert.equal(opt.headers.Authorization,'Bearer fixture-only'); }
    const value=f[u.pathname]; assert.ok(value);
    return value instanceof Response?value:Response.json(value);
  }});
  return {a,calls};
}
test('approved existing one-time purchase binds exact provider seat and derives only approved software claims',async()=>{
  const {a,calls}=authority();
  const v=await a.validateSeat(req);
  assert.equal(v.lookup,licenseKeyLookup(req.licenseKey,config.pepper));
  assert.equal(v.edition,'pro');assert.deepEqual(v.features,['diagnostics','reports']);
  assert.equal(v.installationId,req.installationId);assert.equal(v.nonce,req.nonce);
  assert.equal(v.expiresAt-v.issuedAt,2592000);assert.equal(calls.length,4);
  assert.ok(!JSON.stringify(v).includes(req.licenseKey));
});
for(const [name,change,expected] of [
  ['wrong product',f=>f['/v1/licenses/validate'].meta.product_id=999,'PRODUCT_NOT_APPROVED'],
  ['invalid provider boolean',f=>f['/v1/licenses/validate'].valid='true','LICENSE_OR_SEAT_INVALID'],
  ['different seat',f=>f['/v1/licenses/validate'].instance.id='wrong','LICENSE_OR_SEAT_INVALID'],
  ['different installation',f=>f['/v1/licenses/validate'].instance.name='wrong','LICENSE_OR_SEAT_INVALID'],
  ['disabled license',f=>f['/v1/licenses/validate'].license_key.status='disabled','LICENSE_OR_SEAT_INVALID'],
  ['expired license',f=>f['/v1/licenses/validate'].license_key.expires_at='2000-01-01T00:00:00Z','LICENSE_EXPIRED'],
  ['refunded payment',f=>f['/v1/orders/50'].data.attributes.refunded=true,'ORDER_NOT_ELIGIBLE'],
  ['partial refund',f=>f['/v1/orders/50'].data.attributes.status='partial_refund','ORDER_NOT_ELIGIBLE'],
  ['test payment',f=>f['/v1/orders/50'].data.attributes.test_mode=true,'ORDER_NOT_ELIGIBLE'],
  ['different customer',f=>f['/v1/orders/50'].data.attributes.customer_id=999,'ORDER_NOT_ELIGIBLE'],
  ['wrong order item',f=>f['/v1/order-items/60'].data.attributes.order_id=999,'ORDER_ITEM_OR_VARIANT_NOT_ELIGIBLE'],
  ['subscription not yet qualified',f=>f['/v1/variants/30'].data.attributes.is_subscription=true,'ORDER_ITEM_OR_VARIANT_NOT_ELIGIBLE'],
  ['provider throttled',f=>f['/v1/licenses/validate']=new Response('{}',{status:429}),'PROVIDER_UNAVAILABLE'],
  ['HTTP 200 error body',f=>f['/v1/licenses/validate']={valid:false},'LICENSE_OR_SEAT_INVALID'],
  ['oversized payload',f=>f['/v1/licenses/validate']=new Response('x'.repeat(140000)),'PROVIDER_RESPONSE_INVALID'],
]) test(name,async()=>{await assert.rejects(authority(change).a.validateSeat(req),new RegExp(expected));});
test('missing or unsafe product mapping cannot start authority',()=>{
  assert.throws(()=>createProviderAuthority({...config,products:[]}),/PRODUCT_MAPPING_MISSING/);
  assert.throws(()=>createProviderAuthority({...config,products:[{...products[0],features:['flash']}]}),/PRODUCT_MAPPING_INVALID/);
  assert.throws(()=>createProviderAuthority({...config,products:[...products,...products]}),/PRODUCT_MAPPING_DUPLICATE/);
});
test('finite lease never exceeds provider expiry',async()=>{
  const future=new Date(Date.now()+60_000).toISOString();
  const v=await authority(f=>f['/v1/licenses/validate'].license_key.expires_at=future).a.validateSeat(req);
  assert.equal(v.expiresAt,Math.floor(Date.parse(future)/1000));
});
function database({account=true,seat=true,rollbackFails=false,commitFails=false,onCommit=()=>{}}={}){
  const calls=[];let released;
  const client={async query(sql,params){
    calls.push([sql,params]);
    if(sql.startsWith('SELECT user_id'))return {rows:account?[{user_id:'owner'}]:[]};
    if(sql.startsWith('SELECT seat_id')){
      // Model the explicitly limited bbw_app SELECT/INSERT grant in migration
      // 0002; PostgreSQL enforces the actual privilege in the SQL contract test.
      assert.doesNotMatch(sql,/\bFOR\s+(?:UPDATE|NO KEY UPDATE|SHARE|KEY SHARE)\b/i);
      assert.deepEqual(params.slice(1),[10,40,50,req.instanceId,req.installationId]);
      return {rows:seat?[{seat_id:'fixture-seat'}]:[]};
    }
    if(sql==='COMMIT'&&commitFails)throw Error('commit connection lost');
    if(sql==='COMMIT')onCommit();
    if(sql==='ROLLBACK'&&rollbackFails)throw Error('rollback failure');
    return {rows:[]};
  },release(error){released=error;}};
  return {pool:{connect:async()=>client},calls,get released(){return released;}};
}
test('existing ledger account and exact seat bind before committed internal authorization',async()=>{
  const d=database();const v=await authorizeExistingSeat(d.pool,authority().a,'owner',req);
  assert.equal(v.licenseId,'fixture-seat');assert.equal(v.edition,'pro');
  assert.equal(d.calls.at(-1)[0],'COMMIT');
  assert.ok(d.calls.some(([q])=>q.startsWith('SELECT user_id')&&q.endsWith('FOR UPDATE')));
  assert.ok(d.calls.some(([q])=>q.includes('LICENSE_VERIFY')));
  assert.ok(!JSON.stringify(d.calls).includes(req.licenseKey));
});
for(const [name,opts,expected] of [
  ['unlinked user',{account:false},'ACCOUNT_LICENSE_MISMATCH'],
  ['seat rebinding conflict',{seat:false},'SEAT_BINDING_CONFLICT'],
  ['unknown commit outcome',{commitFails:true},'commit connection lost'],
  ['rollback failure',{account:false,rollbackFails:true},'ACCOUNT_LICENSE_MISMATCH']
]) test(name,async()=>{
  const d=database(opts);await assert.rejects(authorizeExistingSeat(d.pool,authority().a,'owner',req),new RegExp(expected));
  assert.equal(d.calls.at(-1)[0],'ROLLBACK');
  if(opts.rollbackFails || opts.commitFails)assert.ok(d.released instanceof Error);
});
test('invalid provider cannot touch ledger',async()=>{
  const d=database();await assert.rejects(authorizeExistingSeat(d.pool,authority(f=>f['/v1/orders/50'].data.attributes.refunded=true).a,'owner',req),/ORDER_NOT_ELIGIBLE/);
  assert.equal(d.calls.length,0);
});

for (const value of ['2095-02-29T00:00:00Z','2096-02-30T00:00:00Z','2095-04-31T12:00:00Z','2095-01-01T24:00:00Z']) {
  test('provider expiration rejects invalid UTC timestamp ' + value, async () => {
    await assert.rejects(authority(f => f['/v1/licenses/validate'].license_key.expires_at = value).a.validateSeat(req),
      /PROVIDER_EXPIRATION_INVALID/);
  });
}
test('valid leap date and fractional UTC expiry still authorize bounded claims', async () => {
  const v=await authority(f=>f['/v1/licenses/validate'].license_key.expires_at='2096-02-29T12:34:56.123456Z').a.validateSeat(req);
  assert.equal(v.expiresAt-v.issuedAt,2592000);
});

test('stale proof cannot touch the licensing ledger', async () => {
  const d = database();
  const a = authority().a;
  const stale = Object.freeze({...await a.validateSeat(req), issuedAt: Math.floor(Date.now()/1000)-61});
  await assert.rejects(authorizeExistingSeat(d.pool,{validateSeat:async()=>stale},'owner',req), /PROVIDER_PROOF_STALE/);
  assert.equal(d.calls.length, 0);
});

test('malformed or non-integer timestamps cannot authorize a seat', async () => {
  const d = database();
  const valid = await authority().a.validateSeat(req);
  for (const proof of [{...valid, issuedAt: Number.NaN}, {...valid, expiresAt: Infinity}, {...valid, issuedAt: valid.issuedAt - 0.5}]) {
    await assert.rejects(authorizeExistingSeat(d.pool,{validateSeat:async()=>proof},'owner',req), /PROVIDER_PROOF_STALE/);
    assert.equal(d.calls.length, 0);
  }
});

test('a proof that becomes stale during a successful COMMIT cannot authorize issuance', async (t) => {
  let now = 1_900_000_000_000;
  t.mock.method(Date,'now',()=>now);
  const d=database({onCommit:()=>{now+=61_000;}});
  await assert.rejects(authorizeExistingSeat(d.pool,authority().a,'owner',req), /PROVIDER_PROOF_STALE/);
  // A durable ledger operation may have committed, but no signed lease or authorization
  // may be returned, and issuing ROLLBACK on the completed transaction would misreport it.
  assert.equal(d.calls.at(-1)[0],'COMMIT');
  assert.equal(d.released,undefined);
});
