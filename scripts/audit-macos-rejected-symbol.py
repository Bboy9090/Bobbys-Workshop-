#!/usr/bin/env python3
"""Read-only Mach-O symbol inventory for the reported Apple rejection.
A clean scan is NOT an App Store approval or a complete private API audit.
Run on macOS against the exact expanded app bundle; no binaries are modified.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

MAGICS = {bytes.fromhex(v) for v in (
    "feedface", "cefaedfe", "feedfacf", "cffaedfe",
    "cafebabe", "bebafeca", "cafebabf", "bfbafeca")}
SYMBOL = "dyld_find_unwind_sections"

def scan(root, runner=subprocess.run):
    findings, errors, inspected = [], [], []
    def walk_error(exc):
        errors.append({"path": ".", "error": str(exc)})
    for folder, dirs, names in os.walk(root, followlinks=False, onerror=walk_error):
        for name in sorted(dirs + names):
            p = Path(folder) / name
            if p.is_symlink():
                errors.append({"path": str(p.relative_to(root)), "error": "link requires independent review"})
        for name in sorted(names):
            p = Path(folder) / name
            rel = str(p.relative_to(root))
            if p.is_symlink():
                continue
            try:
                if not p.is_file():
                    raise ValueError("nonregular entry")
                with p.open("rb") as f:
                    if f.read(4) not in MAGICS:
                        continue
                    f.seek(0)
                    digest = hashlib.sha256()
                    for chunk in iter(lambda: f.read(1048576), b""):
                        digest.update(chunk)
                result = runner(["/usr/bin/nm", "-arch", "all", "-m", str(p)],
                                capture_output=True, text=True, timeout=120)
                inspected.append({"path": rel, "sha256": digest.hexdigest(),
                                  "nm_exit": result.returncode})
                if result.returncode != 0:
                    errors.append({"path": rel, "error": result.stderr.strip() or "nm failed"})
                for line in result.stdout.splitlines():
                    if SYMBOL in line:
                        findings.append({"path": rel, "symbol_line": line.strip()})
            except (OSError, ValueError, subprocess.SubprocessError) as exc:
                errors.append({"path": rel, "error": str(exc)})
    if not inspected:
        errors.append({"path": ".", "error": "No Mach-O binaries inspected"})
    return {"scope": "reported symbol inventory only", "inspected": inspected,
            "findings": findings, "errors": errors,
            "reported_symbol_scan_passed": not findings and not errors,
            "app_store_approved": False}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("app", type=Path)
    args = parser.parse_args()
    if sys.platform != "darwin":
        parser.error("macOS nm required")
    if args.app.is_symlink() or not (args.app / "Contents" / "Info.plist").is_file():
        parser.error("select an actual expanded app bundle")
    report = scan(args.app.resolve())
    print(json.dumps(report, indent=2))
    return 0 if report["reported_symbol_scan_passed"] else 1

if __name__ == "__main__":
    sys.exit(main())
