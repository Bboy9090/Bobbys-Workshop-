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

  it('keeps Windows qualification checking 120s idle, visible console windows across all phases, and leftover helpers', () => {
    const ps1 = read('scripts/qualify-windows-installers.ps1');
    const mjs = read('scripts/qualify-platform-packages.mjs');
    expect(ps1).toContain('Sample-VisibleConsoleWindows');
    expect(ps1).toContain('phasesMonitored');
    expect(ps1).toContain('AddSeconds(120)');
    expect(ps1).toContain('visibleConsoleWindows');
    expect(ps1).toContain('leftoverHelpers');
    expect(ps1).toContain('quietLaunchPassed');
    expect(mjs).toContain('quietLaunchPassed');
  });

  it('keeps managed tool candidates isolated from Android SDK discovery in workstation.rs', () => {
    const ws = read('src-tauri/src/workstation.rs');
    expect(ws).toContain('fn android_sdk_tool_candidates');
    expect(ws).toContain('android_sdk_platform_tools_candidates_do_not_depend_on_runner_env');
    expect(ws).toContain('adb_and_fastboot_have_managed_platform_tools_candidates');
  });

  it('closes the hidden secondary window and exits cleanly when the main window closes', () => {
    const main = read('src-tauri/src/main.rs');
    expect(main).toContain('if window.label() == "main"');
    expect(main).toContain('get_webview_window("advanced-device-actions")');
    expect(main).toContain('.exit(0)');
  });
});
