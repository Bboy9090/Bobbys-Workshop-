import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

describe('BobFWTools macOS signed release contract', () => {
  it('keeps common desktop UI and installer copy platform-neutral', () => {
    const config = JSON.parse(read('src-tauri/tauri.conf.json'));
    const app = read('src/App.tsx');
    const pkg = JSON.parse(read('package.json'));
    const cargo = read('src-tauri/Cargo.toml');
    expect(config.app.windows[0].title).toBe('BobFWTools Studio — Phoenix Forge Hardware & Firmware Workbench');
    expect(config.app.windows[0].title).not.toMatch(/Android Device Diagnostics$/i);
    expect(config.bundle.shortDescription).toContain('macOS, Windows, and Linux');
    expect(config.bundle.longDescription).toContain('macOS (12.0+), Windows (10/11), and Linux');
    expect(app).toContain('Android connectivity · native USB + MTP');
    expect(pkg.description).not.toMatch(/macOS/i);
    expect(cargo).not.toContain('professional macOS Android connectivity');
  });

  it('keeps the public release non-qualified, serialized, signed, notarized, and auditable', () => {
    const workflow = read('.github/workflows/bobfwtools-macos-release.yml');
    const preflight = read('scripts/verify-bobfwtools-macos-release-preflight.sh');
    const executableCheck = read('scripts/verify-bobfwtools-public-executable.py');
    const receipt = read('scripts/create-bobfwtools-release-receipt.sh');

    expect(workflow).toContain('concurrency:');
    expect(workflow).toContain('cancel-in-progress: false');
    expect(workflow).toContain('actions/checkout@v7');
    expect(workflow).toContain('actions/setup-node@v7');
    expect(workflow).toContain('actions/upload-artifact@v7');
    expect(workflow).toContain('package-manager-cache: false');
    expect(workflow).toContain('npm ci');
    expect(workflow).toContain('APP-NOTARIZATION.json');
    expect(workflow).toContain('DMG-NOTARIZATION.json');
    expect(workflow).toContain('RELEASE-RECEIPT.json');

    expect(workflow).toContain('BOBFW_EXPECT_QUALIFIED_FLASH: "0"');
    expect(preflight).toContain('0) python3 scripts/verify-bobfwtools-public-executable.py "$BIN" "$EXPECTED_SOURCE_SHA"');
    expect(preflight).toContain('fail "invalid qualified-flash expectation"');
    expect(executableCheck).toContain('qualified destructive executor marker');
    expect(executableCheck).toContain('bootforge_qualified_fastboot_devices');
    expect(executableCheck).toContain('issue-qualified-flash-grant');
    expect(receipt).toContain('python3 scripts/verify-bobfwtools-public-executable.py "$BIN" "$SOURCE_REVISION"');
    expect(preflight).toContain('release config must not bundle legacy resources');
    expect(preflight).toContain('release config must not declare external binaries');
    expect(receipt).toContain('com.bobbyblanco.bobfwtools.release-receipt.v2');
    expect(receipt).toContain('"qualifiedDestructiveWriterIncluded": False');
    expect(receipt).toContain('"submissionId"');
    expect(receipt).toContain('"dmgSha256"');
    expect(receipt).toContain('Gatekeeper rejected DMG');
  });

  it('keeps the reusable Developer ID helper capable of Apple-team binding', () => {
    const sign = read('scripts/sign-bobfwtools-developer-id.sh');
    expect(sign).toContain('BOBFW_EXPECTED_TEAM_ID');
    expect(sign).toContain('Developer ID TeamIdentifier does not match the expected Apple team');
  });

  it('supports a local notarized release without exporting the Developer ID private key', () => {
    const localRelease = read('scripts/release-bobfwtools-macos-local.sh');
    const profileSetup = read('scripts/configure-bobfwtools-notary-profile.sh');
    const runbook = read('docs/BOBFWTOOLS_LOCAL_NOTARIZED_RELEASE.md');

    expect(localRelease).toContain('notarytool history --keychain-profile');
    expect(localRelease).toContain('notarytool submit');
    expect(localRelease).toContain('scripts/sign-bobfwtools-developer-id.sh');
    expect(localRelease).toContain('scripts/create-bobfwtools-release-receipt.sh');
    expect(localRelease).toContain('scripts/verify-bobfwtools-macos-release-preflight.sh');
    expect(profileSetup).toContain('notarytool store-credentials');
    expect(profileSetup).toContain('BOBFW_APP_SPECIFIC_PASSWORD');
    expect(profileSetup).toContain('BOBFW_NOTARY_KEY_PATH');
    expect(profileSetup).toContain('--key-id');
    expect(profileSetup).toContain('--issuer');
    expect(runbook).toContain('keeps the Developer ID private key in the Mac login keychain');
    expect(runbook).toContain('App Store Connect API key');
  });
});
