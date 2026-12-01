from pathlib import Path
import sys, plistlib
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
print("Exact diagnostics bundle file allowlist passed")
