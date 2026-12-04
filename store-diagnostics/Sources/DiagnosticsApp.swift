import SwiftUI
import Foundation
import Darwin
import IOKit
import CryptoKit
import UniformTypeIdentifiers

struct USBObservation: Identifiable {
    let id: UInt64
    let name: String
    let vendor: String
    let product: String
}
func enumerateUSB() throws -> [USBObservation] {
    guard let matching = IOServiceMatching("IOUSBHostDevice") else {
        throw NSError(domain: "BobFWTools", code: 1, userInfo: [NSLocalizedDescriptionKey: "USB matching unavailable"])
    }
    var iterator: io_iterator_t = 0
    let status = IOServiceGetMatchingServices(kIOMasterPortDefault, matching, &iterator)
    guard status == KERN_SUCCESS else {
        throw NSError(domain: "BobFWTools", code: Int(status), userInfo: [NSLocalizedDescriptionKey: "USB enumeration failed (\(status))"])
    }
    defer { IOObjectRelease(iterator) }
    var rows: [USBObservation] = []
    while true {
        let device = IOIteratorNext(iterator)
        if device == 0 { break }
        defer { IOObjectRelease(device) }
        var id: UInt64 = 0
        guard IORegistryEntryGetRegistryEntryID(device, &id) == KERN_SUCCESS else {
            throw NSError(domain: "BobFWTools", code: 2, userInfo: [NSLocalizedDescriptionKey: "Unable to identify USB registry entry"])
        }
        func property(_ key: String) -> Any? {
            IORegistryEntryCreateCFProperty(device, key as CFString, kCFAllocatorDefault, 0)?.takeRetainedValue()
        }
        func hex(_ key: String) -> String {
            guard let value = property(key) as? NSNumber else { return "Unavailable" }
            return String(format: "%04X", value.uint32Value)
        }
        rows.append(USBObservation(id: id, name: property("USB Product Name") as? String ?? "Name unavailable", vendor: hex("idVendor"), product: hex("idProduct")))
    }
    return rows
}
func digestFile(_ url: URL) throws -> String {
    let scoped = url.startAccessingSecurityScopedResource()
    defer { if scoped { url.stopAccessingSecurityScopedResource() } }
    let values = try url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
    guard values.isRegularFile == true, values.isSymbolicLink != true else {
        throw NSError(domain: "BobFWTools", code: 3, userInfo: [NSLocalizedDescriptionKey: "Select a regular file, not a directory or symbolic link"])
    }
    let fd = open(url.path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK | O_CLOEXEC)
    guard fd >= 0 else { throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO) }
    let handle = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
    defer { try? handle.close() }
    var before = stat()
    guard fstat(fd, &before) == 0, (before.st_mode & S_IFMT) == S_IFREG else {
        throw NSError(domain: "BobFWTools", code: 4, userInfo: [NSLocalizedDescriptionKey: "Opened object is not a regular file"])
    }
    var sha = SHA256()
    var count: Int64 = 0
    while let data = try handle.read(upToCount: 1024 * 1024), !data.isEmpty {
        sha.update(data: data)
        count += Int64(data.count)
    }
    var after = stat()
    guard fstat(fd, &after) == 0, count == before.st_size, before.st_size == after.st_size,
          before.st_mtimespec.tv_sec == after.st_mtimespec.tv_sec,
          before.st_mtimespec.tv_nsec == after.st_mtimespec.tv_nsec,
          before.st_ctimespec.tv_sec == after.st_ctimespec.tv_sec,
          before.st_ctimespec.tv_nsec == after.st_ctimespec.tv_nsec else {
        throw NSError(domain: "BobFWTools", code: 5, userInfo: [NSLocalizedDescriptionKey: "File changed during inspection; checksum discarded"])
    }
    return sha.finalize().map { String(format: "%02x", $0) }.joined()
}
struct DiagnosticsView: View {
    @State private var rows: [USBObservation] = []
    @State private var usbStatus = "No USB scan performed"
    @State private var result = ""
    @State private var selectedName = ""
    @State private var error = ""
    @State private var choosing = false
    @State private var hashing = false
    var body: some View {
        VStack(alignment: .leading, spacing: 24) {
            Text("BobFWTools").font(.largeTitle.bold())
            Text("Diagnostics Edition").font(.title2)
            Text("USB identification and local file integrity verification. No device modification or command execution.").foregroundColor(.secondary)
            GroupBox("USB inventory") {
                VStack(alignment: .leading) {
                    Button("Refresh USB inventory") {
                        rows = []
                        do { rows = try enumerateUSB(); usbStatus = "\(rows.count) USB registry entries observed" }
                        catch { usbStatus = error.localizedDescription }
                    }
                    Text(usbStatus)
                    List(rows) { row in
                        VStack(alignment: .leading) {
                            Text(row.name)
                            Text("Vendor: \(row.vendor) · Product: \(row.product)").font(.caption.monospaced())
                        }
                    }.frame(minHeight: 180)
                    Text("Registry observations do not prove device health or servicing compatibility.").font(.caption)
                }.padding(8)
            }
            GroupBox("File SHA-256") {
                VStack(alignment: .leading, spacing: 10) {
                    Button(hashing ? "Reading file…" : "Choose file") { choosing = true }.disabled(hashing)
                    if !selectedName.isEmpty { Text(selectedName) }
                    if !result.isEmpty { Text(result).font(.system(.body, design: .monospaced)).textSelection(.enabled) }
                    if !error.isEmpty { Text(error).foregroundColor(.red) }
                    Text("A checksum identifies the bytes read; it does not establish authenticity without an independent trusted reference.").font(.caption)
                }.padding(8)
            }
            Spacer()
        }.padding(32).frame(minWidth: 760, minHeight: 560)
        .fileImporter(isPresented: $choosing, allowedContentTypes: [.item]) { selection in
            result = ""; error = ""; selectedName = ""
            switch selection {
            case .failure(let failure): error = failure.localizedDescription
            case .success(let url):
                selectedName = url.lastPathComponent
                hashing = true
                Task {
                    let outcome = await Task.detached(priority: .userInitiated) { Result { try digestFile(url) } }.value
                    switch outcome {
                    case .success(let hash): result = hash
                    case .failure(let failure): error = failure.localizedDescription
                    }
                    hashing = false
                }
            }
        }
    }
}
@main struct BobFWToolsDiagnostics: App {
    var body: some Scene { WindowGroup { DiagnosticsView() } }
}
