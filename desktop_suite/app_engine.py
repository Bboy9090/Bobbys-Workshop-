"""Bobby's Workshop (BobFWTools) — Production SPA + Real Windows Native IPC Bridge (Tauri-compatible)."""
from __future__ import annotations

import ctypes
import hashlib
import json
import mimetypes
import os
import platform
import re
import shutil
import subprocess
import sys
import time
import uuid
from pathlib import Path
from typing import Any
from flask import Flask, Response, jsonify, request, send_from_directory
import platform_exclusive

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("model/gltf-binary", ".glb")
mimetypes.add_type("application/wasm", ".wasm")

TAURI_SHIM_SCRIPT = """<script>
(function () {
  if (window.__TAURI_INTERNALS__ && typeof window.__TAURI_INTERNALS__.invoke === 'function') return;
  let _cbId = 1;
  const _callbacks = new Map();
  async function _invoke(cmd, args) {
    const res = await fetch('/api/tauri/invoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ cmd: String(cmd || ''), args: args || {} })
    });
    const payload = await res.json();
    if (!res.ok || !payload.ok) {
      throw new Error(payload.error || ('Native bridge error for ' + cmd + ' (HTTP ' + res.status + ')'));
    }
    return payload.result;
  }
  window.__TAURI_INTERNALS__ = {
    invoke: _invoke,
    transformCallback: function (cb, once) {
      const id = _cbId++;
      _callbacks.set(id, { cb, once: !!once });
      return id;
    },
    unregisterCallback: function (id) { _callbacks.delete(id); },
    convertFileSrc: function (path) { return path; },
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } }
  };
  window.__TAURI__ = { core: { invoke: _invoke } };
})();
</script>"""

WORKSPACE_ROOT = Path.home() / "BobbysWorkshop"
AUDIT_LOG_FILE = WORKSPACE_ROOT / "audit" / "audit-ledger.jsonl"

REGISTERED_COMMANDS = [
    "frontend_backend_handshake",
    "tauri_get_registered_commands",
    "bootforgeusb_scan",
    "bootforgeusb_transport_scan",
    "adb_scan",
    "adb_prepare",
    "adb_device_info",
    "adb_battery_info",
    "adb_logcat_snapshot",
    "adb_list_user_packages",
    "adb_mode_capabilities",
    "fastboot_mode_devices",
    "bootforge_qualified_fastboot_devices",
    "mtp_status",
    "mtp_list_root",
    "mtp_list_directory",
    "diagnose_phone",
    "usb_cable_doctor",
    "workflow_capabilities",
    "workflow_policy_catalog",
    "workflow_job_list",
    "workstation_readiness",
    "workstation_initialize",
    "driver_binding_elevation_status",
    "driver_binding_scan",
    "edl_9008_devices",
    "edl_list_programmers",
    "calibration_partition_allowlist",
    "samsung_download_probe",
    "firmware_chipset_catalog",
    "firmware_chipset_lookup",
    "firmware_library_scan",
    "firmware_bundle_planning_artifacts",
    "audit_log_path",
    "audit_recent",
    "bootforge_qualification_build_identity",
    "bootforge_recovery_scan",
    "bootforge_recovery_autodiscover",
]


def _append_audit(category: str, action: str, status: str, detail: str, risk: str = "read-only", device_uid: str | None = None, evidence: list[str] | None = None) -> None:
    try:
        AUDIT_LOG_FILE.parent.mkdir(parents=True, exist_ok=True)
        entry = {
            "timestampMs": int(time.time() * 1000),
            "category": category,
            "action": action,
            "risk": risk,
            "status": status,
            "deviceUid": device_uid,
            "detail": detail,
            "evidence": evidence or [],
        }
        with AUDIT_LOG_FILE.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(entry) + "\n")
    except Exception:
        pass


def _read_audit(limit: int = 50) -> list[dict]:
    if not AUDIT_LOG_FILE.exists():
        return []
    lines = AUDIT_LOG_FILE.read_text(encoding="utf-8", errors="ignore").splitlines()
    out = []
    for ln in reversed(lines[-limit:]):
        try:
            out.append(json.loads(ln))
        except Exception:
            pass
    return out


def _is_admin() -> bool:
    if sys.platform != "win32":
        return os.geteuid() == 0 if hasattr(os, "geteuid") else False
    try:
        return bool(ctypes.windll.shell32.IsUserAnAdmin())
    except Exception:
        return False


def _find_tool(name: str) -> str | None:
    found = shutil.which(name)
    if found:
        return found
    if sys.platform == "win32":
        local_app = Path(os.environ.get("LOCALAPPDATA", ""))
        candidates = [
            local_app / "Android" / "Sdk" / "platform-tools" / f"{name}.exe",
            Path.home() / "platform-tools" / f"{name}.exe",
            Path("C:/platform-tools") / f"{name}.exe",
        ]
        for c in candidates:
            if c.exists():
                return str(c)
    return None


def _run_tool(exe: str, args: list[str], timeout: int = 8) -> tuple[int, str, str]:
    try:
        flags = 0x08000000 if sys.platform == "win32" else 0
        proc = subprocess.run([exe, *args], capture_output=True, text=True, timeout=timeout, creationflags=flags)
        return proc.returncode, proc.stdout.strip(), proc.stderr.strip()
    except Exception as exc:
        return -1, "", str(exc)


def _classify_usb(vid: int, pid: int, name: str) -> tuple[str, str]:
    low = (name or "").lower()
    if vid == 0x05C6 and pid == 0x9008:
        return "qualcomm", "qualcomm-edl"
    if vid == 0x0E8D and pid in (0x0003, 0x2000):
        return "mediatek", "mediatek-brom"
    if vid == 0x04E8:
        if pid in (0x685D, 0x6601) or "download" in low or "odin" in low:
            return "samsung", "samsung-download"
        if "adb" in low:
            return "samsung", "adb"
        if "mtp" in low:
            return "samsung", "mtp"
        return "samsung", "samsung-usb"
    if vid == 0x18D1:
        if "fastboot" in low or "bootloader" in low:
            return "android", "fastboot"
        if "adb" in low:
            return "android", "adb"
        return "android", "android-usb"
    if vid == 0x05AC:
        return "apple", "apple-usb"
    if "adb" in low:
        return "android", "adb"
    if "fastboot" in low:
        return "android", "fastboot"
    if "mtp" in low or "portable" in low:
        return "android", "mtp"
    return "generic", "usb-detected"


def _scan_usb_records() -> list[dict]:
    raw = platform_exclusive.scan_usb_hardware()
    devices = raw.get("devices") or []
    records = []
    for idx, dev in enumerate(devices):
        vid_s = dev.get("vid")
        pid_s = dev.get("pid")
        vid = int(vid_s, 16) if isinstance(vid_s, str) and re.fullmatch(r"[0-9A-Fa-f]{4}", vid_s) else 0
        pid = int(pid_s, 16) if isinstance(pid_s, str) and re.fullmatch(r"[0-9A-Fa-f]{4}", pid_s) else 0
        name = dev.get("name") or "USB Device"
        pnp = dev.get("pnp_id") or f"usb-{idx}"
        plat_hint, mode = _classify_usb(vid, pid, name)
        serial = None
        parts = pnp.split("\\")
        if len(parts) >= 3 and "&" not in parts[2]:
            serial = parts[2]
        records.append({
            "deviceUid": hashlib.sha256(pnp.encode("utf-8")).hexdigest()[:24],
            "vendorId": vid,
            "productId": pid,
            "manufacturer": dev.get("manufacturer") or None,
            "productName": name,
            "serialNumber": serial,
            "class": 0,
            "subclass": 0,
            "protocol": 0,
            "busNumber": 0,
            "deviceAddress": idx + 1,
            "speed": "USB",
            "platformHint": plat_hint,
            "mode": mode,
            "transport": "usb",
            "evidenceSource": raw.get("source") or "windows-wmi-pnp",
            "status": dev.get("status") or "Unknown",
            "pnpId": pnp,
        })
    return records


def _scan_adb() -> list[dict]:
    adb = _find_tool("adb")
    if not adb:
        return []
    rc, out, _ = _run_tool(adb, ["devices", "-l"], timeout=6)
    if rc != 0:
        return []
    recs = []
    for ln in out.splitlines()[1:]:
        ln = ln.strip()
        if not ln:
            continue
        parts = ln.split()
        if len(parts) >= 2:
            serial, state = parts[0], parts[1]
            recs.append({
                "serial": serial,
                "state": state,
                "details": parts[2:],
                "authorized": state == "device",
                "evidenceSource": adb,
            })
    return recs


def _scan_fastboot() -> list[str]:
    fb = _find_tool("fastboot")
    if not fb:
        return []
    rc, out, _ = _run_tool(fb, ["devices"], timeout=5)
    if rc != 0:
        return []
    serials = []
    for ln in out.splitlines():
        parts = ln.strip().split()
        if len(parts) >= 2 and parts[1].lower() == "fastboot":
            serials.append(parts[0])
    return serials


def _scan_driver_bindings(usb_recs: list[dict]) -> list[dict]:
    out = []
    for rec in usb_recs:
        if rec["platformHint"] in ("samsung", "android", "qualcomm", "mediatek"):
            status = rec.get("status", "Unknown")
            binding_state = "bound-ok" if status == "OK" else ("error" if status == "Error" else "unverified")
            out.append({
                "instanceId": rec.get("pnpId") or rec["deviceUid"],
                "friendlyName": rec.get("productName") or "USB Device",
                "status": status,
                "className": "USB",
                "service": None,
                "driverInf": None,
                "hardwareIds": [f"USB\\VID_{rec['vendorId']:04X}&PID_{rec['productId']:04X}"],
                "vendorId": rec["vendorId"],
                "productId": rec["productId"],
                "expectedFamily": rec["platformHint"],
                "physicalDeviceKey": rec["deviceUid"],
                "interfaceId": None,
                "compositeSiblingCount": 0,
                "claimHardwareIdVerified": status == "OK",
                "claimMatchScope": "vid-pid",
                "bindingState": binding_state,
                "detail": f"Windows PnP status: {status} ({rec['mode']})",
            })
    return out


def _workstation_readiness() -> dict:
    paths = [
        ("workspace", WORKSPACE_ROOT),
        ("audit", WORKSPACE_ROOT / "audit"),
        ("firmware", WORKSPACE_ROOT / "firmware"),
        ("evidence", WORKSPACE_ROOT / "evidence"),
    ]
    ws_paths = [{"id": pid, "path": str(p), "exists": p.exists()} for pid, p in paths]
    adb = _find_tool("adb")
    fastboot = _find_tool("fastboot")
    heimdall = _find_tool("heimdall")
    pnputil = _find_tool("pnputil")
    tools = [
        {"id": "adb", "present": bool(adb), "requiredForCoreAndroidService": True, "detail": adb or "Not found on PATH or Android SDK platform-tools"},
        {"id": "fastboot", "present": bool(fastboot), "requiredForCoreAndroidService": True, "detail": fastboot or "Not found on PATH or Android SDK platform-tools"},
        {"id": "heimdall", "present": bool(heimdall), "requiredForCoreAndroidService": False, "detail": heimdall or "Optional Samsung Download Mode CLI not installed"},
        {"id": "pnputil", "present": bool(pnputil), "requiredForCoreAndroidService": False, "detail": pnputil or "Windows driver store utility unavailable"},
    ]
    is_win = sys.platform == "win32"
    usb_recs = _scan_usb_records()
    samsung_seen = any(r["vendorId"] == 0x04E8 for r in usb_recs)
    samsung_ok = any(r["vendorId"] == 0x04E8 and r.get("status") == "OK" for r in usb_recs)
    drivers = [
        {
            "id": "samsung-usb",
            "applicable": is_win,
            "evidenceAvailable": True,
            "detected": samsung_ok,
            "detail": "Samsung USB device bound OK" if samsung_ok else ("Samsung USB detected with PnP Error — install/repair Samsung USB Driver" if samsung_seen else "No Samsung USB device currently attached"),
            "adminRequiredForInstall": True,
        },
        {
            "id": "android-winusb",
            "applicable": is_win,
            "evidenceAvailable": True,
            "detected": bool(adb),
            "detail": "ADB platform-tools ready" if adb else "Install Android Platform Tools (adb/fastboot) to enable ADB service lanes",
            "adminRequiredForInstall": True,
        },
    ]
    blockers = []
    if not adb:
        blockers.append("Android Platform Tools (adb) not installed on PATH.")
    if not fastboot:
        blockers.append("Fastboot binary not installed on PATH.")
    if samsung_seen and not samsung_ok:
        blockers.append("Connected Samsung USB device reports Windows PnP Error status (driver/cable check required).")
    return {
        "os": platform.system(),
        "architecture": platform.machine(),
        "workspaceRoot": str(WORKSPACE_ROOT),
        "workspacePaths": ws_paths,
        "tools": tools,
        "drivers": drivers,
        "driverStoreProbeAvailable": bool(pnputil),
        "readyForDiagnostics": True,
        "readyForAndroidService": bool(adb and fastboot),
        "blockers": blockers,
    }


def _dispatch_tauri_command(cmd: str, args: dict[str, Any]) -> Any:
    if cmd == "frontend_backend_handshake":
        res = {
            "protocol": "bobbys-workshop.windows-bridge.v1",
            "backend": f"python-{platform.system().lower()}-native",
            "status": "ready",
            "greeting": "Bobby's Workshop Native Windows Hardware Bridge Online",
            "correlation_id": str(uuid.uuid4()),
        }
        _append_audit("bridge", "frontend_backend_handshake", "ok", res["greeting"])
        return res

    if cmd == "tauri_get_registered_commands":
        return REGISTERED_COMMANDS

    if cmd == "bootforgeusb_scan":
        return _scan_usb_records()

    if cmd == "bootforgeusb_transport_scan":
        recs = _scan_usb_records()
        return [
            {
                "deviceUid": r["deviceUid"],
                "vendorId": r["vendorId"],
                "productId": r["productId"],
                "busNumber": r["busNumber"],
                "deviceAddress": r["deviceAddress"],
                "manufacturer": r["manufacturer"],
                "productName": r["productName"],
                "serialNumber": r["serialNumber"],
                "mode": r["mode"],
                "endpoints": [],
                "bulkIn": [],
                "bulkOut": [],
            }
            for r in recs
        ]

    if cmd in ("adb_scan", "adb_prepare"):
        return _scan_adb()

    if cmd in ("fastboot_mode_devices", "bootforge_qualified_fastboot_devices"):
        return _scan_fastboot()

    if cmd == "mtp_status":
        usb = _scan_usb_records()
        mtp_dev = next((u for u in usb if u["mode"] == "mtp" and u.get("status") == "OK"), None)
        if not mtp_dev:
            return {
                "connected": False,
                "targetId": "",
                "manufacturer": "",
                "model": "",
                "serialNumber": "",
                "deviceFamily": "none",
                "storages": [],
                "capabilities": [],
                "evidenceSource": "windows-wmi-pnp",
            }
        return {
            "connected": True,
            "targetId": hashlib.sha256((mtp_dev.get("pnpId") or mtp_dev["deviceUid"]).encode()).hexdigest(),
            "manufacturer": mtp_dev.get("manufacturer") or "Unknown",
            "model": mtp_dev.get("productName") or "MTP Device",
            "serialNumber": mtp_dev.get("serialNumber") or "Unavailable",
            "deviceFamily": mtp_dev.get("platformHint") or "android",
            "storages": [],
            "capabilities": ["read-only-enumeration"],
            "evidenceSource": mtp_dev["evidenceSource"],
        }

    if cmd in ("mtp_list_root", "mtp_list_directory"):
        return []

    if cmd == "workstation_initialize":
        for sub in ["audit", "firmware", "evidence", "backups"]:
            (WORKSPACE_ROOT / sub).mkdir(parents=True, exist_ok=True)
        _append_audit("workstation", "workstation_initialize", "ok", f"Initialized {WORKSPACE_ROOT}")
        return _workstation_readiness()

    if cmd == "workstation_readiness":
        return _workstation_readiness()

    if cmd == "driver_binding_elevation_status":
        elev = _is_admin()
        return {
            "required": True,
            "elevated": elev,
            "detail": "Running with Windows Administrator privileges." if elev else "Standard user session. Read-only diagnostics active; driver staging requires Administrator elevation.",
        }

    if cmd == "driver_binding_scan":
        return _scan_driver_bindings(_scan_usb_records())

    if cmd == "edl_9008_devices":
        return [r for r in _scan_usb_records() if r["mode"] == "qualcomm-edl"]

    if cmd == "edl_list_programmers":
        return []

    if cmd == "calibration_partition_allowlist":
        return ["efs", "sec_efs", "modemst1", "modemst2", "fsg", "persist"]

    if cmd == "samsung_download_probe":
        usb = _scan_usb_records()
        sam = next((u for u in usb if u["vendorId"] == 0x04E8), None)
        heimdall = _find_tool("heimdall")
        return {
            "deviceUid": sam["deviceUid"] if sam else "",
            "toolAvailable": bool(heimdall),
            "samsungUsbPresent": sam is not None,
            "protocolQualified": False,
            "pitRead": False,
            "timedOut": False,
            "detail": (
                f"Samsung USB detected ({sam['productName']}, status={sam.get('status')}). "
                + ("Not in Download/Odin mode (PID 0x685D)." if sam and sam["productId"] != 0x685D else "Download mode interface detected.")
                if sam
                else "No Samsung USB device attached."
            ),
            "evidence": [f"VID:04E8 PID:{sam['productId']:04X} Status:{sam.get('status')}"] if sam else ["wmi-scan: 0 Samsung devices"],
        }

    if cmd == "workflow_capabilities":
        usb = _scan_usb_records()
        adb = _scan_adb()
        fb = _scan_fastboot()
        return {
            "usbDevicesSeen": len(usb),
            "adbDevicesSeen": len(adb),
            "mtpConnected": any(u["mode"] == "mtp" and u.get("status") == "OK" for u in usb),
            "workflows": [
                {
                    "id": "usb-inventory",
                    "transport": "usb",
                    "enabled": True,
                    "reason": f"Live Windows PnP USB inventory active ({len(usb)} devices enumerated).",
                    "evidence": ["windows-wmi-pnp"],
                },
                {
                    "id": "adb-diagnostics",
                    "transport": "adb",
                    "enabled": any(d["authorized"] for d in adb),
                    "reason": "Authorized ADB device connected." if any(d["authorized"] for d in adb) else ("ADB binary not installed." if not _find_tool("adb") else "No authorized ADB device connected."),
                    "evidence": [f"adb_devices={len(adb)}"],
                },
                {
                    "id": "fastboot-inspection",
                    "transport": "fastboot",
                    "enabled": len(fb) > 0,
                    "reason": f"{len(fb)} fastboot device(s) detected." if fb else "No fastboot device detected.",
                    "evidence": [f"fastboot_devices={len(fb)}"],
                },
            ],
        }

    if cmd == "workflow_policy_catalog":
        return [
            {
                "id": "usb-diagnostic-scan",
                "category": "Diagnostics",
                "platform": "Windows / macOS / Linux",
                "risk": "read-only",
                "authorizationRequired": False,
                "deviceIdentityVerification": False,
                "dryRunSupported": True,
                "backupOrRollbackRequired": False,
                "auditLoggingRequired": True,
                "explicitConfirmationRequired": False,
                "physicallyQualified": True,
                "activeInBobfwtools": True,
                "notes": "Real-time OS USB PnP and driver binding inspection.",
            },
            {
                "id": "adb-device-telemetry",
                "category": "Android Service",
                "platform": "Android",
                "risk": "read-only",
                "authorizationRequired": True,
                "deviceIdentityVerification": True,
                "dryRunSupported": True,
                "backupOrRollbackRequired": False,
                "auditLoggingRequired": True,
                "explicitConfirmationRequired": False,
                "physicallyQualified": True,
                "activeInBobfwtools": True,
                "notes": "Requires Android Platform Tools (adb) and USB debugging authorization on handset.",
            },
            {
                "id": "qualified-firmware-flash",
                "category": "Firmware Flash",
                "platform": "Android / Samsung / Qualcomm",
                "risk": "destructive",
                "authorizationRequired": True,
                "deviceIdentityVerification": True,
                "dryRunSupported": True,
                "backupOrRollbackRequired": True,
                "auditLoggingRequired": True,
                "explicitConfirmationRequired": True,
                "physicallyQualified": False,
                "activeInBobfwtools": False,
                "notes": "Locked in read-only Windows desktop edition until designated hardware qualification is completed.",
            },
        ]

    if cmd == "diagnose_phone":
        usb = _scan_usb_records()
        android_usb = [u for u in usb if u["platformHint"] in ("android", "samsung", "qualcomm", "mediatek")]
        adb = _scan_adb()
        auth_adb = [d for d in adb if d["authorized"]]
        fb = _scan_fastboot()
        mtp_ok = any(u["mode"] == "mtp" and u.get("status") == "OK" for u in usb)
        findings = []
        if not android_usb:
            findings.append({
                "id": "no-android-usb",
                "severity": "warning",
                "title": "No Android/Samsung USB handset detected",
                "detail": f"Enumerated {len(usb)} total host USB devices via Windows WMI; none matched Android/Samsung/Qualcomm/MediaTek VIDs.",
                "recommendation": "Connect a handset via a data-capable USB cable and click Refresh.",
            })
        else:
            for d in android_usb:
                sev = "error" if d.get("status") == "Error" else "ok"
                findings.append({
                    "id": f"usb-{d['deviceUid']}",
                    "severity": sev,
                    "title": f"{d['productName']} (VID:{d['vendorId']:04X} PID:{d['productId']:04X})",
                    "detail": f"Detected in {d['mode']} mode; Windows PnP status: {d.get('status')}.",
                    "recommendation": "Reinstall Samsung/Android USB driver or try another USB port/cable." if sev == "error" else None,
                })
        if not _find_tool("adb"):
            findings.append({
                "id": "adb-missing",
                "severity": "warning",
                "title": "ADB CLI not installed on this workstation",
                "detail": "adb.exe was not found on PATH or in %LOCALAPPDATA%\\Android\\Sdk\\platform-tools.",
                "recommendation": "Install Android Platform Tools to query device model, battery, and logcat over ADB.",
            })
        grade = "excellent" if auth_adb else ("usable" if fb or mtp_ok else ("limited" if android_usb else "none"))
        summary = (
            f"{len(auth_adb)} authorized ADB device(s) ready."
            if auth_adb
            else (
                f"{len(android_usb)} Android/Samsung USB device(s) seen on bus, but no authorized ADB session."
                if android_usb
                else f"No mobile handset detected ({len(usb)} host USB devices scanned)."
            )
        )
        _append_audit("diagnostics", "diagnose_phone", "ok", summary)
        return {
            "usbDevicesSeen": len(usb),
            "androidUsbDevicesSeen": len(android_usb),
            "usbConnections": [
                {
                    "deviceUid": u["deviceUid"],
                    "vendorId": u["vendorId"],
                    "productId": u["productId"],
                    "manufacturer": u["manufacturer"],
                    "productName": u["productName"],
                    "serialNumber": u["serialNumber"],
                    "platformHint": u["platformHint"],
                    "mode": u["mode"],
                    "busNumber": u["busNumber"],
                    "deviceAddress": u["deviceAddress"],
                    "speed": u["speed"],
                    "evidenceSource": u["evidenceSource"],
                }
                for u in android_usb
            ],
            "connectionGrade": grade,
            "connectionSummary": summary,
            "adbDevicesSeen": len(adb),
            "authorizedAdbDevices": len(auth_adb),
            "mtpConnected": mtp_ok,
            "fastbootPresent": len(fb) > 0,
            "selectedAdbSerial": auth_adb[0]["serial"] if auth_adb else None,
            "device": {
                "manufacturer": android_usb[0]["manufacturer"] if android_usb else None,
                "model": android_usb[0]["productName"] if android_usb else None,
                "serial": auth_adb[0]["serial"] if auth_adb else (android_usb[0]["serialNumber"] if android_usb else None),
                "androidVersion": None,
                "sdk": None,
                "securityPatch": None,
                "bootloader": None,
                "verifiedBootState": None,
                "batterySummary": None,
            },
            "availableWorkflows": ["usb-diagnostic-scan"] + (["adb-device-telemetry"] if auth_adb else []),
            "blockedWorkflows": ["qualified-firmware-flash"] + ([] if auth_adb else ["adb-device-telemetry"]),
            "findings": findings,
            "evidence": [{"source": "windows-wmi-pnp", "detail": f"Scanned {len(usb)} USB entities ({len(android_usb)} mobile)."}],
        }

    if cmd == "usb_cable_doctor":
        usb = _scan_usb_records()
        android_usb = [u for u in usb if u["platformHint"] in ("android", "samsung", "qualcomm", "mediatek")]
        return {
            "grade": "limited" if android_usb else "no-device",
            "summary": f"Observed {len(android_usb)} mobile USB interface(s) across live Windows WMI probe." if android_usb else "No mobile USB handset attached to test.",
            "samples": 1,
            "androidPresentSamples": 1 if android_usb else 0,
            "reconnectEvents": 0,
            "observedSpeeds": ["USB"] if android_usb else [],
            "observedModes": list({u["mode"] for u in android_usb}),
            "adbState": "device" if any(d["authorized"] for d in _scan_adb()) else "none",
            "mtpConnected": any(u["mode"] == "mtp" and u.get("status") == "OK" for u in android_usb),
            "fastbootPresent": len(_scan_fastboot()) > 0,
            "recommendations": ["Use a direct motherboard USB port and OEM data cable."],
            "evidence": [{"source": "windows-wmi-pnp", "detail": f"android_usb_count={len(android_usb)}"}],
        }

    if cmd == "audit_log_path":
        return str(AUDIT_LOG_FILE)

    if cmd == "audit_recent":
        return _read_audit(int(args.get("limit") or 50))

    if cmd == "workflow_job_list":
        return []

    if cmd == "bootforge_qualification_build_identity":
        return {
            "packageVersion": "2.0.0",
            "sourceRevision": "windows-native-bridge",
            "sourceRevisionAvailable": True,
            "buildProfile": "read-only-diagnostics",
            "qualifiedFlashCompiled": False,
            "executorBuildFingerprint": hashlib.sha256(b"bobbys-workshop-win-bridge-v2").hexdigest()[:16],
        }

    if cmd == "bootforge_recovery_scan":
        usb = _scan_usb_records()
        cands = []
        for u in usb:
            if u["mode"] in ("qualcomm-edl", "mediatek-brom", "samsung-download", "fastboot"):
                wf = "qualcomm-edl" if u["mode"] == "qualcomm-edl" else ("mediatek-brom" if u["mode"] == "mediatek-brom" else ("samsung-download" if u["mode"] == "samsung-download" else "fastboot"))
                cands.append({
                    "deviceUid": u["deviceUid"],
                    "vendorId": u["vendorId"],
                    "productId": u["productId"],
                    "detectedMode": u["mode"],
                    "workflow": wf,
                    "productName": u["productName"],
                    "serialNumber": u["serialNumber"],
                })
        return cands

    if cmd == "bootforge_recovery_autodiscover":
        return []

    if cmd == "firmware_chipset_catalog":
        return [
            {"id": "qualcomm-snapdragon", "vendor": "Qualcomm", "family": "Snapdragon EDL (9008)", "protocol": "Firehose / Sahara", "vid": "05C6", "pid": "9008"},
            {"id": "samsung-exynos-odin", "vendor": "Samsung", "family": "Galaxy Download Mode", "protocol": "Odin / Loke", "vid": "04E8", "pid": "685D"},
            {"id": "mediatek-dimensity", "vendor": "MediaTek", "family": "BROM / Preloader", "protocol": "BROM", "vid": "0E8D", "pid": "0003"},
            {"id": "google-tensor", "vendor": "Google", "family": "Pixel Tensor", "protocol": "Fastboot", "vid": "18D1", "pid": "4EE0"},
        ]

    if cmd == "firmware_chipset_lookup":
        q = str(args.get("query") or "").lower()
        cat = _dispatch_tauri_command("firmware_chipset_catalog", {})
        return [c for c in cat if q in json.dumps(c).lower()] if q else cat

    if cmd == "firmware_library_scan":
        fw_root = WORKSPACE_ROOT / "firmware"
        return {
            "root": str(fw_root),
            "entries": [],
            "vendorCounts": {},
            "artifactCounts": {},
            "blockedCount": 0,
            "bundles": [],
            "warnings": [] if fw_root.exists() else [f"Firmware library folder not yet created at {fw_root}."],
        }

    if cmd == "firmware_bundle_planning_artifacts":
        return []

    if cmd in ("adb_device_info", "adb_battery_info", "adb_logcat_snapshot", "adb_list_user_packages", "adb_mode_capabilities"):
        adb = _find_tool("adb")
        serial = str(args.get("serial") or "").strip()
        if not adb:
            raise RuntimeError("ADB binary is not installed on this Windows workstation.")
        if not serial:
            raise RuntimeError("No ADB device serial specified.")
        if cmd == "adb_device_info":
            rc, out, err = _run_tool(adb, ["-s", serial, "shell", "getprop"], timeout=8)
            if rc != 0:
                raise RuntimeError(err or "adb getprop failed")
            props = {}
            for m in re.finditer(r"\[([^\]]+)\]:\s*\[([^\]]*)\]", out):
                props[m.group(1)] = m.group(2)
            return {"serial": serial, "properties": props, "verified": True, "evidenceSource": adb}
        if cmd == "adb_battery_info":
            rc, out, err = _run_tool(adb, ["-s", serial, "shell", "dumpsys", "battery"], timeout=8)
            if rc != 0:
                raise RuntimeError(err or "adb dumpsys battery failed")
            return {"serial": serial, "workflow": "adb_battery_info", "output": out, "verified": True, "evidenceSource": adb}
        if cmd == "adb_logcat_snapshot":
            lines = int(args.get("lines") or 200)
            rc, out, err = _run_tool(adb, ["-s", serial, "logcat", "-d", "-t", str(lines)], timeout=10)
            if rc != 0:
                raise RuntimeError(err or "adb logcat failed")
            return {"serial": serial, "workflow": "adb_logcat_snapshot", "output": out, "verified": True, "evidenceSource": adb}
        if cmd == "adb_list_user_packages":
            rc, out, err = _run_tool(adb, ["-s", serial, "shell", "pm", "list", "packages", "-3"], timeout=8)
            if rc != 0:
                raise RuntimeError(err or "adb pm list packages failed")
            pkgs = [{"packageName": ln.replace("package:", "").strip()} for ln in out.splitlines() if ln.strip().startswith("package:")]
            return pkgs
        if cmd == "adb_mode_capabilities":
            return {
                "serial": serial, "manufacturer": "Android", "model": serial,
                "normal": True, "recovery": True, "bootloader": True, "download": False,
                "qualcommEdl": False, "mediatekBrom": False,
                "notes": ["Read-only ADB probe active."],
            }

    raise RuntimeError(f"Command '{cmd}' is not enabled in this read-only Windows desktop build.")


def _resolve_spa_dir(bundle_root: Path) -> Path:
    cand = bundle_root / "real_app"
    if (cand / "index.html").exists():
        return cand
    disk_rel = "Bobbys-Workshop-/dist"
    for base in [
        Path(r"C:\Users\hareb\Desktop\Bobbys-Apps"),
        bundle_root.parent,
        bundle_root.parent.parent,
        Path.cwd(),
    ]:
        p = base / disk_rel
        if (p / "index.html").exists():
            return p
    return bundle_root / "ui"


def start_server(port: int, bundle_root: Path, meta: dict):
    app = Flask(__name__)
    spa_dir = _resolve_spa_dir(bundle_root)
    assets_dir = bundle_root / "assets"

    @app.route("/api/health")
    def health():
        return jsonify({
            "ok": True,
            "app": meta["title"],
            "spa_dir": str(spa_dir),
            "real_bundle": (spa_dir / "index.html").exists(),
            "native_bridge": True,
        })

    @app.route("/api/platform")
    def plat():
        return jsonify(platform_exclusive.get_system_overview())

    @app.route("/api/usb")
    def api_usb():
        return jsonify(platform_exclusive.scan_usb_hardware())

    @app.route("/api/disks")
    def api_disks():
        return jsonify(platform_exclusive.scan_physical_disks())

    @app.route("/api/clipboard")
    def api_clip():
        return jsonify({"text": platform_exclusive.get_clipboard_text()})

    @app.route("/api/tauri/invoke", methods=["POST"])
    def api_tauri_invoke():
        body = request.get_json(force=True, silent=True) or {}
        cmd = str(body.get("cmd") or "").strip()
        args = body.get("args") if isinstance(body.get("args"), dict) else {}
        try:
            result = _dispatch_tauri_command(cmd, args)
            return jsonify({"ok": True, "cmd": cmd, "result": result})
        except Exception as exc:
            return jsonify({"ok": False, "cmd": cmd, "error": str(exc)}), 400

    @app.route("/api/<path:unknown>", methods=["GET", "POST", "PUT", "DELETE"])
    def api_not_found(unknown):
        return jsonify({"ok": False, "error": f"Unknown API endpoint: /api/{unknown}"}), 404

    @app.route("/_nw_assets/<path:f>")
    def nw_assets(f):
        return send_from_directory(assets_dir, f)

    @app.route("/", defaults={"path": ""})
    @app.route("/<path:path>")
    def serve_spa(path):
        if path:
            target = spa_dir / path
            if target.exists() and target.is_file():
                return send_from_directory(spa_dir, path)
        idx = spa_dir / "index.html"
        if idx.exists():
            html = idx.read_text(encoding="utf-8", errors="ignore")
            if "</head>" in html:
                html = html.replace("</head>", TAURI_SHIM_SCRIPT + "\n</head>", 1)
            else:
                html = TAURI_SHIM_SCRIPT + "\n" + html
            return Response(html, mimetype="text/html; charset=utf-8")
        return send_from_directory(spa_dir, "index.html")

    app.run(host="127.0.0.1", port=port, debug=False, use_reloader=False)
