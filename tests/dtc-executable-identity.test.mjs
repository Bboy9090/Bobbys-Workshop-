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

  test(platform + ' validates per-bundle patched executables independently', () => {
    const kinds = platform === 'windows' ? ['msi', 'nsis'] : ['appimage', 'deb'];
    const firstBuilt = fixture(platform);
    const secondBuilt = Buffer.from(firstBuilt); secondBuilt[126] = 2;
    const tampered = Buffer.from(firstBuilt); tampered[127] = 9;
    const valid = [
      {location:`build-${kinds[0]}`, ...inspectStandardExecutable(firstBuilt, revision, platform)},
      {location:`build-${kinds[1]}`, ...inspectStandardExecutable(secondBuilt, revision, platform)},
      {location:`${kinds[0]}-copy`, ...inspectStandardExecutable(firstBuilt, revision, platform)},
      {location:`${kinds[1]}-copy`, ...inspectStandardExecutable(secondBuilt, revision, platform)},
    ];
    assert.doesNotThrow(() => requireMatchingExecutables(valid));
    // Tampered copy fails
    const badCopy = valid.slice();
    badCopy[2] = {location:`${kinds[0]}-copy`, ...inspectStandardExecutable(tampered, revision, platform)};
    assert.throws(() => requireMatchingExecutables(badCopy), /does not match/);
    // Swapped bundle copy fails
    const swapped = valid.slice();
    swapped[2] = {location:`${kinds[0]}-copy`, ...inspectStandardExecutable(secondBuilt, revision, platform)};
    assert.throws(() => requireMatchingExecutables(swapped), /does not match/);
    // Missing pair fails
    assert.throws(() => requireMatchingExecutables(valid.slice(0, 3)), /does not match/);
  });
}
