import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (rel) => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');

describe('Windows quiet-launch and console-suppression contract', () => {
  it('applies CREATE_NO_WINDOW (0x08000000) to Windows subprocess helpers', () => {
    for (const file of [
      'src-tauri/src/adb_command.rs',
      'src-tauri/src/workstation.rs',
      'src-tauri/src/workflow_capabilities.rs',
      'src-tauri/src/samsung_probe.rs',
      'src-tauri/src/bootforge_backend.rs',
      'src-tauri/src/driver_binding.rs',
      'src-tauri/src/mode_control.rs',
      'src-tauri/src/fastapi_backend.rs',
      'src-tauri/src/python_backend.rs',
      'src-tauri/src/main.rs',
    ]) {
      const source = read(file);
      expect(source, `${file} must configure CREATE_NO_WINDOW`).toContain('0x08000000');
    }
  });

  it('keeps Windows qualification checking 120s idle, visible console windows, and leftover helpers', () => {
    const ps1 = read('scripts/qualify-windows-installers.ps1');
    const mjs = read('scripts/qualify-platform-packages.mjs');
    expect(ps1).toContain('AddSeconds(120)');
    expect(ps1).toContain('visibleConsoleWindows');
    expect(ps1).toContain('leftoverHelpers');
    expect(ps1).toContain('quietLaunchPassed');
    expect(mjs).toContain('quietLaunchPassed');
  });
});
