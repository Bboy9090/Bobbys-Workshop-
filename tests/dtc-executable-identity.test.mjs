import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspectStandardExecutable, requireMatchingExecutables} from '../scripts/lib/platform-package-evidence.mjs';

const revision = 'a'.repeat(40);
function fixture(platform) {
  const bytes = Buffer.alloc(128);
  if (platform === 'windows') {
    bytes.write('MZ', 0); bytes.writeUInt32LE(64, 60);
    bytes.writeUInt32LE(0x4550, 64); bytes.writeUInt16LE(0x8664, 68);
  } else {
    bytes.set([0x7f, 0x45, 0x4c, 0x46, 2, 1], 0);
    bytes.writeUInt16LE(62, 18);
  }
  bytes.write(revision, 80);
  return bytes;
}
for (const platform of ['windows', 'linux']) {
  test(platform + ' requires exact packaged binary, not just revision marker', () => {
    const built = fixture(platform);
    const changed = Buffer.from(built); changed[127] = 1;
    const inventory = [
      {location:'build', ...inspectStandardExecutable(built, revision, platform)},
      {location:'installer', ...inspectStandardExecutable(changed, revision, platform)}
    ];
    assert.throws(() => requireMatchingExecutables(inventory), /does not match/);
    inventory[1] = {location:'installer', ...inspectStandardExecutable(built, revision, platform)};
    assert.doesNotThrow(() => requireMatchingExecutables(inventory));
    assert.throws(() => requireMatchingExecutables(inventory.slice(0,1)), /does not match/);
    assert.throws(() => requireMatchingExecutables([inventory[0],inventory[1],inventory[1]]), /does not match/);
  });
}
