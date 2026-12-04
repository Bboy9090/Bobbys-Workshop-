"""Build the actual production hash function with an isolated test entrypoint."""
from pathlib import Path
import subprocess, sys, hashlib
root = Path(__file__).resolve().parents[1]
out = Path(sys.argv[1])
source = (root / "Sources/DiagnosticsApp.swift").read_text()
start = source.index("struct DiagnosticsView: View")
(out / "Engine.swift").write_text(source[:start])
(out / "main.swift").write_text("""
import Foundation
do {
    print(try digestFile(URL(fileURLWithPath: CommandLine.arguments[1])))
} catch {
    fputs("Inspection failed: \\(error)\\n", stderr)
    exit(2)
}
""")
binary = out / "hash-test"
subprocess.run(["xcrun", "swiftc", str(out / "Engine.swift"), str(out / "main.swift"), "-o", str(binary)], check=True)
for name, payload in [("empty", b""), ("abc", b"abc"), ("multi", bytes(range(256))*9000)]:
    path = out / name
    path.write_bytes(payload)
    result = subprocess.run([str(binary), str(path)], check=True, capture_output=True, text=True)
    assert result.stdout.strip() == hashlib.sha256(payload).hexdigest(), name
alias = out / "alias"
alias.symlink_to(out / "abc")
for path in [alias, out, out / "missing"]:
    result = subprocess.run([str(binary), str(path)], capture_output=True, text=True)
    assert result.returncode == 2 and not result.stdout.strip(), path
print("3 independent digest comparisons and 3 rejection cases passed")
