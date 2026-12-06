"""Read-only Apple USB DFU / Recovery descriptor inspector.

Scoped strictly to owner-authorized hardware diagnostics; no bootrom exploit
payloads, no simulated sleep delays, and no unauthorized lockdownd bypasses.
"""
import usb.core


class AppleSiliconEngine:
    def __init__(self, device_id: str = "05AC:1227"):
        self.device_id = device_id
        self.vid = 0x05AC
        self.pid = 0x1227

    def get_device(self):
        """Finds an attached Apple DFU/Recovery device on the USB bus (read-only)."""
        dev = usb.core.find(idVendor=self.vid, idProduct=self.pid)
        if dev is None:
            raise ValueError(f"Target {self.device_id} is not physically connected.")
        return dev

    def inspect_dfu_descriptors(self) -> dict:
        """Reads USB vendor/product/serial metadata without sending exploit payloads."""
        dev = self.get_device()
        return {
            "device_id": self.device_id,
            "idVendor": hex(dev.idVendor),
            "idProduct": hex(dev.idProduct),
            "bus": getattr(dev, "bus", None),
            "address": getattr(dev, "address", None),
            "mode": "READ_ONLY_DFU_DESCRIPTOR",
        }
