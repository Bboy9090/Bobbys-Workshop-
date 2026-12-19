"""Credential-free tests with synthetic marker bytes; no signature claims."""
import pathlib
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
CHECK = ROOT / "scripts/verify-bobfwtools-public-executable.py"
SHA = "a" * 40

class PublicRelease(unittest.TestCase):
    def test_marker_cases(self):
        cases = [
            ("matching revision", SHA.encode(), SHA, True),
            ("missing revision", b"other", SHA, False),
            ("wrong valid revision", SHA.encode(), "b" * 40, False),
            ("abbreviated revision", SHA.encode(), SHA[:7], False),
            ("qualified command", SHA.encode() + b"bootforge_qualified_fastboot_devices", SHA, False),
            ("qualified grant", SHA.encode() + b"issue-qualified-flash-grant", SHA, False),
            ("uppercase revision", SHA.encode(), SHA.upper(), False),
        ]
        with tempfile.TemporaryDirectory() as temp:
            binary = pathlib.Path(temp) / "fixture.bin"
            for name, payload, revision, passed in cases:
                with self.subTest(name=name):
                    binary.write_bytes(payload)
                    r = subprocess.run([sys.executable, str(CHECK), str(binary), revision], capture_output=True)
                    self.assertEqual(r.returncode == 0, passed, r.stderr)

    def test_order_and_profile_local(self):
        s = (ROOT / "scripts/release-bobfwtools-macos-local.sh").read_text()
        self.assertLess(s.index('export BOBFWTOOLS_SOURCE_REVISION="$SOURCE_REVISION"'), s.index("npm ci"))
        self.assertIn("npm run tauri:build:macos:ci", s)
        self.assertNotIn("tauri:build:macos:qualified:ci", s)
        self.assertIn('BOBFW_EXPECT_QUALIFIED_FLASH="0"', s)
        self.assertLess(s.index("sign-bobfwtools-developer-id-dmg.sh"), s.index('notarytool submit "$DMG"'))

    def test_ci_profile_and_order(self):
        s = (ROOT / ".github/workflows/bobfwtools-macos-release.yml").read_text()
        self.assertIn("BOBFWTOOLS_SOURCE_REVISION: ${{ github.sha }}", s)
        self.assertIn("npm run tauri:build:macos:ci", s)
        self.assertNotIn("tauri:build:macos:qualified:ci", s)
        self.assertLess(s.index("sign-bobfwtools-developer-id-dmg.sh"), s.index('notarytool submit "$DMG"'))
        self.assertNotIn("entitlements.mac.plist", s)
        after = s.split("- name: Notarize and staple app", 1)[1]
        self.assertNotIn("bundle/macos/BobFWTools.app", after)

    def test_dmg_requires_credentials_before_codesign(self):
        with tempfile.TemporaryDirectory() as temp:
            dmg = pathlib.Path(temp) / "fixture.dmg"
            dmg.write_bytes(b"not a disk image")
            import os
            env = dict(os.environ, BOBFW_DEVELOPER_IDENTITY="", BOBFW_EXPECTED_TEAM_ID="")
            r = subprocess.run(["bash", str(ROOT / "scripts/sign-bobfwtools-developer-id-dmg.sh"), str(dmg)],
                               env=env, capture_output=True, text=True)
            self.assertNotEqual(r.returncode, 0)
            self.assertIn("identity and expected team are required", r.stderr)
            self.assertEqual(dmg.read_bytes(), b"not a disk image")

if __name__ == "__main__":
    unittest.main(verbosity=2)
