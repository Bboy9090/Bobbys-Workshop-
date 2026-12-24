import {createHash} from 'node:crypto';

export const packageKinds = {
  windows: ['msi', 'nsis'],
  linux: ['appimage', 'deb'],
};

const TAURI_BUNDLE_UNKNOWN_MARKER = Buffer.from('__TAURI_BUNDLE_TYPE_VAR_UNK', 'ascii');
const TAURI_BUNDLE_TYPE_MARKERS = [
  '__TAURI_BUNDLE_TYPE_VAR_DEB',
  '__TAURI_BUNDLE_TYPE_VAR_RPM',
  '__TAURI_BUNDLE_TYPE_VAR_APP',
  '__TAURI_BUNDLE_TYPE_VAR_PAC',
  '__TAURI_BUNDLE_TYPE_VAR_MSI',
  '__TAURI_BUNDLE_TYPE_VAR_NSS',
].map(marker => Buffer.from(marker, 'ascii'));

// Normalize only Tauri 2's fixed-width 27-byte bundle-type variable patched in-place
// by tauri-bundler (tauri-utils::platform::__TAURI_BUNDLE_TYPE).
export function normalizeTauriBundleType(bytes) {
  const copy = Buffer.from(bytes);
  for (const marker of TAURI_BUNDLE_TYPE_MARKERS) {
    let offset = 0;
    while (offset <= copy.length - marker.length) {
      const idx = copy.indexOf(marker, offset);
      if (idx === -1) break;
      TAURI_BUNDLE_UNKNOWN_MARKER.copy(copy, idx);
      offset = idx + marker.length;
    }
  }
  return copy;
}

// Binary fixtures belong in tests only. Release callers must supply the actual
// built or installer-copied executable bytes and a full, immutable revision.
export function inspectStandardExecutable(bytes, revision, platform) {
  if (!/^[a-f0-9]{40}$/.test(revision ?? '')) throw new Error('Full lowercase source SHA required');
  if (!Buffer.isBuffer(bytes) || !bytes.includes(Buffer.from(revision))) throw new Error('Executable source revision mismatch');
  for (const marker of ['bootforge_qualified_fastboot_devices', 'issue-qualified-flash-grant']) {
    if (bytes.includes(Buffer.from(marker))) throw new Error('Qualified destructive writer is not a public release artifact');
  }
  if (platform === 'windows') {
    if (bytes.length < 64 || bytes.toString('ascii', 0, 2) !== 'MZ') throw new Error('Expected Windows PE executable');
    const offset = bytes.readUInt32LE(60);
    if (offset + 6 > bytes.length || bytes.readUInt32LE(offset) !== 0x00004550 || bytes.readUInt16LE(offset + 4) !== 0x8664) {
      throw new Error('Expected x86_64 PE architecture');
    }
  } else if (platform === 'linux') {
    if (bytes.length < 20 || bytes.toString('hex', 0, 4) !== '7f454c46' || bytes[4] !== 2 || bytes[5] !== 1 || bytes.readUInt16LE(18) !== 62) {
      throw new Error('Expected x86_64 ELF architecture');
    }
  } else throw new Error('Unsupported package platform');
  return {
    architecture: 'x86_64',
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    normalizedSha256: createHash('sha256').update(normalizeTauriBundleType(bytes)).digest('hex'),
    qualifiedDestructiveWriterIncluded: false,
  };
}

export function requirePackageSet(platform, artifacts) {
  const kinds = packageKinds[platform];
  if (!kinds || kinds.some(kind => artifacts.filter(item => item.kind === kind).length !== 1) || artifacts.length !== kinds.length) {
    throw new Error('Exactly one of each required platform installer is required');
  }
  if (new Set(artifacts.map(item => item.path)).size !== artifacts.length || artifacts.some(item => !/^[a-f0-9]{64}$/.test(item.sha256 ?? '') || !(item.bytes > 0))) {
    throw new Error('Distinct nonempty installers with SHA-256 evidence required');
  }
}

export function requireMatchingExecutables(executables) {
  const isHex64 = value => /^[a-f0-9]{64}$/.test(value ?? '');
  const list = Array.isArray(executables) ? executables : [];
  const builds = list.filter(item => item?.location === 'build');
  const expected = builds[0]?.normalizedSha256 ?? builds[0]?.sha256 ?? '';
  const stagedAppImages = list.filter(item => item?.location === 'appimage-staged');
  const fail = () => {
    const summary = Array.isArray(executables)
      ? executables.map(({location, bytes, sha256, normalizedSha256}) => ({location, bytes, sha256, normalizedSha256}))
      : executables;
    throw new Error('Packaged executable does not match exact built executable SHA-256: ' + JSON.stringify(summary));
  };

  if (!Array.isArray(executables) ||
      builds.length !== 1 ||
      list.length < 2 ||
      new Set(list.map(item => item?.location)).size !== list.length ||
      !isHex64(expected) ||
      stagedAppImages.length > 1) {
    fail();
  }

  if (stagedAppImages.length === 1) {
    const appimageCopies = list.filter(item => item?.location === 'appimage-copy');
    const stagedSha = stagedAppImages[0]?.sha256 ?? '';
    const copySha = appimageCopies[0]?.sha256 ?? '';
    if (appimageCopies.length !== 1 || !isHex64(stagedSha) || !isHex64(copySha) || copySha !== stagedSha) {
      fail();
    }
    const others = list.filter(item => item?.location !== 'appimage-staged' && item?.location !== 'appimage-copy');
    if (others.length < 2 || others.some(item => {
      const actual = item?.normalizedSha256 ?? item?.sha256 ?? '';
      return !isHex64(actual) || actual !== expected;
    })) {
      fail();
    }
    return;
  }

  if (list.some(item => {
    const actual = item?.normalizedSha256 ?? item?.sha256 ?? '';
    return !isHex64(actual) || actual !== expected;
  })) {
    fail();
  }
}
