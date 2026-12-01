"""Validate the exact signed diagnostics candidate, not merely its source configuration."""
from pathlib import Path
import plistlib
import subprocess
import sys


def require(condition, message):
    if not condition:
        raise ValueError(message)


def validate(app):
    require(app.is_dir() and not app.is_symlink(), "Invalid application root")
    allowed = {
        "Contents/Info.plist", "Contents/MacOS/BobFWTools",
        "Contents/Resources/AppIcon.icns", "Contents/_CodeSignature/CodeResources",
    }
    actual = set()
    for p in app.rglob("*"):
        require(not p.is_symlink(), f"Unexpected symlink: {p}")
        if p.is_file():
            actual.add(p.relative_to(app).as_posix())
        else:
            require(p.is_dir(), f"Unexpected filesystem entry: {p}")
    require(actual == allowed, f"Unexpected/missing bundle files: {actual - allowed}, {allowed - actual}")
    with (app / "Contents/Info.plist").open("rb") as f:
        info = plistlib.load(f)
    expected = {
        "CFBundleIdentifier": "com.bobbyblanco.bobfwtools",
        "CFBundleExecutable": "BobFWTools",
        "CFBundleShortVersionString": "5.0.1",
        "CFBundleVersion": "501",
        "CFBundlePackageType": "APPL",
        "LSMinimumSystemVersion": "12.0",
    }
    for key, value in expected.items():
        require(info.get(key) == value, f"Unexpected bundle metadata: {key}")
    subprocess.run(["codesign", "--verify", "--deep", "--strict", str(app)], check=True)
    expected_entitlements = {
        "com.apple.security.app-sandbox": True,
        "com.apple.security.device.usb": True,
        "com.apple.security.files.user-selected.read-only": True,
    }
    for arch in ("arm64", "x86_64"):
        result = subprocess.run(
            ["codesign", "-d", "--arch", arch, "--entitlements", ":-", str(app)],
            check=True, capture_output=True,
        )
        actual_entitlements = plistlib.loads(result.stdout)
        require(actual_entitlements == expected_entitlements, f"Unexpected signed entitlements: {arch}")
    print("Exact signed bundle inventory, metadata, signature and both entitlement sets passed")


if __name__ == "__main__":
    validate(Path(sys.argv[1]))
