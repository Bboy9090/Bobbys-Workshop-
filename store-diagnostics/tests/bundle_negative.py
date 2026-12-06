"""Negative qualification of the real bundle validator on disposable copies."""
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys
import tempfile

validator = Path(__file__).with_name("bundle_check.py")
original = Path(sys.argv[1]).resolve(strict=True)

def run(app):
    return subprocess.run([sys.executable, str(validator), str(app)],
                          capture_output=True, text=True)

def check_case(name, mutate, expected):
    with tempfile.TemporaryDirectory(prefix="bobfw-negative-") as tmp:
        app = Path(tmp) / "BobFWTools.app"
        shutil.copytree(original, app, symlinks=True)
        mutate(app)
        result = run(app)
        if result.returncode == 0 or expected not in result.stderr:
            raise RuntimeError(f"{name}: wrong result: {result.returncode}: {result.stderr}")
        print(f"PASS: {name}")

def extra(app):
    (app / "Contents/Resources/unexpected.txt").write_text("test fixture")

def missing(app):
    (app / "Contents/Resources/AppIcon.icns").unlink()

def alias(app):
    (app / "Contents/Resources/alias").symlink_to("AppIcon.icns")

def version(app):
    path = app / "Contents/Info.plist"
    info = plistlib.loads(path.read_bytes())
    info["CFBundleVersion"] = "0"
    path.write_bytes(plistlib.dumps(info))

def tamper(app):
    with (app / "Contents/Resources/AppIcon.icns").open("ab") as f:
        f.write(b"test signature tampering")

positive = run(original)
if positive.returncode:
    raise RuntimeError(f"Original candidate failed: {positive.stderr}")
for name, mutate, expected in [
    ("extra resource", extra, "Unexpected/missing bundle files"),
    ("missing icon", missing, "Unexpected/missing bundle files"),
    ("symlink", alias, "Unexpected symlink"),
    ("incorrect build", version, "Unexpected bundle metadata: CFBundleVersion"),
    ("tampered signed resource", tamper, "CalledProcessError"),
]:
    check_case(name, mutate, expected)
print("Positive candidate and five negative package cases passed")
