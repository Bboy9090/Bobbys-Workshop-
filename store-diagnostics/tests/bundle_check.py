from pathlib import Path
import sys, plistlib, subprocess
app = Path(sys.argv[1])
allowed = {"Contents/Info.plist", "Contents/MacOS/BobFWTools", "Contents/Resources/AppIcon.icns", "Contents/_CodeSignature/CodeResources"}
actual = set()
for p in app.rglob("*"):
    assert not p.is_symlink(), p
    if p.is_file():
        actual.add(p.relative_to(app).as_posix())
assert actual == allowed, (actual - allowed, allowed - actual)
with (app / "Contents/Info.plist").open("rb") as f:
    info = plistlib.load(f)
assert info["CFBundleIdentifier"] == "com.bobbyblanco.bobfwtools"
assert info["CFBundleExecutable"] == "BobFWTools"
expected = {
    "com.apple.security.app-sandbox": True,
    "com.apple.security.device.usb": True,
    "com.apple.security.files.user-selected.read-only": True,
}
signed = subprocess.run(
    ["codesign", "-d", "--entitlements", ":-", str(app)],
    check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
)
entitlements = plistlib.loads(signed.stdout)
assert entitlements == expected, (entitlements, expected)
assert info["CFBundlePackageType"] == "APPL"
assert info["LSMinimumSystemVersion"] == "12.0"
print("Exact diagnostics bundle and signed entitlement allowlists passed")
