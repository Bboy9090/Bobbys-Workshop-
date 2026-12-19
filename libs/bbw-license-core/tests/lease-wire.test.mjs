// Independent Node/OpenSSL wire conformance checks. This is a TEST fixture,
// never a production trust store or a substitute for running the Rust suite.
import { readFileSync } from 'node:fs';
import { createPublicKey, verify } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/lease-wire.json', import.meta.url)));
const key = createPublicKey({key: {kty: 'OKP', crv: 'Ed25519', x: fixture.public_key}, format: 'jwk'});
const split = (wire) => {
  const [prefix, payload, signature] = wire.split('.');
  return {prefix, bytes: Buffer.from(payload, 'base64url'), signature: Buffer.from(signature, 'base64url')};
};
test('independent Ed25519 fixture authenticates both exact wire byte sequences', () => {
  const outer = split(fixture.lease);
  assert.equal(outer.prefix, 'bbwlease1');
  assert.equal(verify(null, outer.bytes, key, outer.signature), true);
  const claims = JSON.parse(outer.bytes);
  assert.equal(claims.installation_id, '11111111111111111111111111111111');
  assert.equal(claims.activation_nonce, '22222222222222222222222222222222');
  const inner = split(claims.entitlement);
  assert.equal(inner.prefix, 'bbwlic1');
  assert.equal(verify(null, inner.bytes, key, inner.signature), true);
  assert.equal(JSON.parse(inner.bytes).edition, 'pro');
});
test('signature rejects edited lease binding and edited entitlement tier', () => {
  const outer = split(fixture.lease);
  const claims = JSON.parse(outer.bytes);
  claims.installation_id = '33333333333333333333333333333333';
  assert.equal(verify(null, Buffer.from(JSON.stringify(claims)), key, outer.signature), false);
  const inner = split(claims.entitlement);
  const entitlement = JSON.parse(inner.bytes);
  entitlement.edition = 'standard';
  assert.equal(verify(null, Buffer.from(JSON.stringify(entitlement)), key, inner.signature), false);
});
