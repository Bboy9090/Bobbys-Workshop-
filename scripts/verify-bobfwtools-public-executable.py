"""Bounded public release marker check; not hardware or signature qualification."""
import pathlib
import re
import sys

if len(sys.argv) != 3 or not re.fullmatch(r"[a-f0-9]{40}", sys.argv[2]):
    raise SystemExit("A full lowercase source SHA is required")
binary = pathlib.Path(sys.argv[1]).read_bytes()
if sys.argv[2].encode() not in binary:
    raise SystemExit("Release executable does not contain the expected source SHA")
for marker in (b"bootforge_qualified_fastboot_devices", b"issue-qualified-flash-grant"):
    if marker in binary:
        raise SystemExit("Public release contains a qualified destructive executor marker")
print("Public executable source and exclusion markers: PASS")
