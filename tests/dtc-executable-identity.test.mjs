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

  test(platform + ' accepts Tauri 2 bundle-type marker patching while rejecting any other byte change', () => {
    const markerOffset = 128;
    const unk = Buffer.from('__TAURI_BUNDLE_TYPE_VAR_UNK', 'ascii');
    const suffixes = platform === 'windows' ? ['MSI', 'NSS'] : ['APP', 'DEB'];
    const built = Buffer.alloc(160);
    fixture(platform).copy(built, 0);
    unk.copy(built, markerOffset);

    const patchedCopies = suffixes.map(suffix => {
      const buf = Buffer.from(built);
      Buffer.from('__TAURI_BUNDLE_TYPE_VAR_' + suffix, 'ascii').copy(buf, markerOffset);
      return buf;
    });

    const buildInfo = inspectStandardExecutable(built, revision, platform);
    const copyInfos = patchedCopies.map((buf, i) => ({
      location: suffixes[i].toLowerCase() + '-copy',
      ...inspectStandardExecutable(buf, revision, platform),
    }));
    // Raw sha256 stays distinct while normalized match passes.
    assert.notEqual(copyInfos[0].sha256, buildInfo.sha256);
    assert.notEqual(copyInfos[1].sha256, buildInfo.sha256);
    assert.doesNotThrow(() => requireMatchingExecutables([{location: 'build', ...buildInfo}, ...copyInfos]));

    // Changing any other byte alongside the Tauri bundle-type patch still fails.
    const tampered = Buffer.from(patchedCopies[0]);
    tampered[159] = 1;
    assert.throws(() => requireMatchingExecutables([
      {location: 'build', ...buildInfo},
      {location: 'tampered-copy', ...inspectStandardExecutable(tampered, revision, platform)},
    ]), /does not match/);
  });
}

test('linux accepts AppImage copy matching linuxdeploy-staged AppDir raw SHA-256 while rejecting tampering or omissions', () => {
  const markerOffset = 128;
  const built = Buffer.alloc(160);
  fixture('linux').copy(built, 0);
  Buffer.from('__TAURI_BUNDLE_TYPE_VAR_UNK', 'ascii').copy(built, markerOffset);

  const deb = Buffer.from(built);
  Buffer.from('__TAURI_BUNDLE_TYPE_VAR_DEB', 'ascii').copy(deb, markerOffset);

  // Simulate linuxdeploy/patchelf modifying size/bytes inside *.AppDir/usr/bin/bobfwtools.
  const appimageStagedBuf = Buffer.alloc(192);
  fixture('linux').copy(appimageStagedBuf, 0);
  Buffer.from('__TAURI_BUNDLE_TYPE_VAR_APP', 'ascii').copy(appimageStagedBuf, markerOffset);
  appimageStagedBuf[191] = 0x5a;
  const appimageCopyBuf = Buffer.from(appimageStagedBuf);

  const build = {location: 'build', ...inspectStandardExecutable(built, revision, 'linux')};
  const debCopy = {location: 'deb-copy', ...inspectStandardExecutable(deb, revision, 'linux')};
  const appimageStaged = {location: 'appimage-staged', ...inspectStandardExecutable(appimageStagedBuf, revision, 'linux')};
  const appimageCopy = {location: 'appimage-copy', ...inspectStandardExecutable(appimageCopyBuf, revision, 'linux')};

  assert.notEqual(appimageStaged.normalizedSha256, build.normalizedSha256);
  assert.doesNotThrow(() => requireMatchingExecutables([build, debCopy, appimageStaged, appimageCopy]));

  // Tampering 1 byte in appimage-copy relative to appimage-staged must fail.
  const tamperedAppImageBuf = Buffer.from(appimageCopyBuf);
  tamperedAppImageBuf[191] = 0x5b;
  const tamperedAppImage = {location: 'appimage-copy', ...inspectStandardExecutable(tamperedAppImageBuf, revision, 'linux')};
  assert.throws(() => requireMatchingExecutables([build, debCopy, appimageStaged, tamperedAppImage]), /does not match/);

  // Tampering 1 byte in deb-copy must still fail.
  const tamperedDebBuf = Buffer.from(deb);
  tamperedDebBuf[159] = 1;
  const tamperedDeb = {location: 'deb-copy', ...inspectStandardExecutable(tamperedDebBuf, revision, 'linux')};
  assert.throws(() => requireMatchingExecutables([build, tamperedDeb, appimageStaged, appimageCopy]), /does not match/);

  // Omitting deb-copy or appimage-copy must fail.
  assert.throws(() => requireMatchingExecutables([build, appimageStaged, appimageCopy]), /does not match/);
  assert.throws(() => requireMatchingExecutables([build, debCopy, appimageStaged]), /does not match/);
});
