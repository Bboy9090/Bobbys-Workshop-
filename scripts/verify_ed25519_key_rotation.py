#!/usr/bin/env python3
"""Regression guard: ensures compromised v5 Ed25519 seed and in-app minting never return."""
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parent.parent
FORBIDDEN = (
    "BobFWTools-PhoenixForge-Owner-Ed25519-Seed",
    "generateSignedToken",
    "Mint & Sign Ed25519",
)

failures = []
for rel in ("Sources/ServicingEngine.swift", "Sources/MainViews.swift", "bobbys-workshop/Sources/ServicingEngine.swift", "bobbys-workshop/Sources/MainViews.swift"):
    p = ROOT / rel
    if not p.is_file():
        continue
    text = p.read_text(encoding="utf-8")
    for token in FORBIDDEN:
        if token in text:
            failures.append(f"{rel}: contains forbidden token {token!r}")

if failures:
    print("FAIL:\n" + "\n".join(failures), file=sys.stderr)
    sys.exit(1)

print("[PASS] BobFWTools Ed25519 v6 public-key-only verification guard clean.")
