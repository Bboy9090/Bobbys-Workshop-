// Source wiring checks only. Runtime Tauri tests in license.rs and issuer/device
// qualification must be executed separately; these tests do not qualify paid service.
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = relative => readFileSync(new URL('../../' + relative, import.meta.url), 'utf8');
const native = read('src-tauri/src/license.rs');
const main = read('src-tauri/src/main.rs');
const modal = read('src/components/License/LicenseActivationModal.tsx');

test('unqualified desktop IPC keeps compatibility but cannot use direct provider activation or legacy cache authority', () => {
  for (const name of ['license_status','license_activate','license_deactivate']) {
    assert.match(main, new RegExp('^\\s*' + name + ',', 'm'));
    assert.match(native, new RegExp('#\\[tauri::command\\]\\s*pub (?:async )?fn ' + name + '\\('));
  }
  assert.match(native, /license_activate\(license_key:\s*String\)/);
  assert.match(native, /active:\s*false/);
  assert.match(native, /commercial_activation_available:\s*false/);
  assert.match(native, /verified_at_unix:\s*0/);
  assert.match(native, /Err\(ACTIVATION_UNAVAILABLE\.to_string\(\)\)/);
  assert.match(native, /Err\(DEACTIVATION_UNAVAILABLE\.to_string\(\)\)/);
  assert.doesNotMatch(native, /reqwest|lemonsqueezy\.com|BOBFW_LICENSE_ACTIVATE_URL|HmacSha256|CACHE_SIGNING_SECRET|std::fs|fs::(?:read|write|remove)|dirs::data_local_dir|active:\s*true/);
});

test('unqualified activation modal neither solicits purchases or keys nor executes activation', () => {
  assert.match(modal, /Commercial License Unavailable/);
  assert.match(modal, /cannot verify issuer-signed commercial licenses/);
  assert.match(modal, /Existing local license data is retained/);
  assert.match(modal, /onClick=\{onClose\}/);
  assert.doesNotMatch(modal, /<input\b|<form\b|type="submit"|invoke\(|license_activate|pricing|href=|onActivated\(/);
});
