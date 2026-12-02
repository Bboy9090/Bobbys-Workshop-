import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

test('every public BootForge USB module declaration resolves to source', () => {
  const crateRoot = path.join(process.cwd(), 'libs', 'bootforgeusb', 'src');
  const source = fs.readFileSync(path.join(crateRoot, 'lib.rs'), 'utf8');
  const modules = [...source.matchAll(/^pub mod ([a-zA-Z0-9_]+);$/gm)].map((match) => match[1]);

  assert.ok(modules.length > 0);
  for (const name of modules) {
    const flat = path.join(crateRoot, `${name}.rs`);
    const nested = path.join(crateRoot, name, 'mod.rs');
    assert.ok(
      fs.existsSync(flat) || fs.existsSync(nested),
      `pub mod ${name} must resolve to ${flat} or ${nested}`,
    );
  }

  for (const stale of ['mtk_brom', 'phoenix_sanctum', 'trapdoor']) {
    assert.ok(!modules.includes(stale), `source-less module ${stale} must not be advertised`);
  }
});
