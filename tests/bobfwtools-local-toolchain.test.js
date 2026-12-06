import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const swiftSources = fs.readdirSync(path.join(root, 'Sources'))
  .filter((f) => f.endsWith('.swift'))
  .map((f) => [f, read(`Sources/${f}`)]);

describe('BobFWTools local toolchain resolution', () => {
  it('contains no hardcoded personal home-directory paths in shipped Swift sources', () => {
    for (const [file, text] of swiftSources) {
      expect(text, file).not.toMatch(/["']\/Users\/[A-Za-z0-9._-]+\//);
    }
  });

  it('resolves every servicing tool through the bundle-then-local lookup', () => {
    const engine = read('Sources/ServicingEngine.swift');
    for (const tool of ['adb', 'fastboot', 'heimdall', 'ideviceinfo', 'irecovery']) {
      expect(engine).toContain(`"${tool}": Self.resolveTool("${tool}"`);
    }
    expect(engine).toContain('"/opt/homebrew/bin/\\(name)"');
    expect(engine).toContain('"/usr/local/bin/\\(name)"');
  });

  it('reports tool source instead of claiming an active device session', () => {
    const views = read('Sources/MainViews.swift');
    expect(views).not.toMatch(/isInstalled \? "Active" : "Standby"/);
    expect(views).toContain('ServicingEngine.toolSource(forPath: path)');
    expect(views).toContain('engine.toolPaths["irecovery"]');
    const engine = read('Sources/ServicingEngine.swift');
    for (const label of ['"Bundled"', '"Local"', '"Not found"']) expect(engine).toContain(label);
  });

  it('bundles libimobiledevice tools into the owner build only from tools/, never from system paths', () => {
    const script = read('build_app.sh');
    const block = script.slice(script.indexOf('for TOOL in ideviceinfo idevice_id idevicepair irecovery'));
    const loop = block.slice(0, block.indexOf('done'));
    expect(loop).toContain('${PROJECT_DIR}/tools/${TOOL}');
    expect(loop).not.toMatch(/\/usr\/local\/bin|\/opt\/homebrew/);
  });

  it('keeps device-servicing tools out of the Mac App Store diagnostics candidate', () => {
    const storeSwift = fs.readdirSync(path.join(root, 'store-diagnostics/Sources'))
      .map((f) => read(`store-diagnostics/Sources/${f}`)).join('\n');
    expect(storeSwift).not.toMatch(/\b(adb|fastboot|heimdall|ideviceinfo|irecovery|libimobiledevice)\b/);
    expect(storeSwift).not.toContain('Process(');
    const buildCandidate = read('store-diagnostics/build-candidate.sh');
    expect(buildCandidate).not.toMatch(/\btools\//);
    const check = read('store-diagnostics/tests/bundle_check.py');
    expect(check).toContain('"Contents/MacOS/BobFWTools"');
    expect(check).not.toMatch(/MacOS\/(adb|fastboot|heimdall|ideviceinfo|irecovery)/);
  });
});
