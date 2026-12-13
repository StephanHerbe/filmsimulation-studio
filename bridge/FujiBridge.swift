// FujiBridge – lokaler Server für das Filmsimulation Studio.
//
//  • liefert die Web-App (statische Dateien) unter http://localhost:8765 aus
//  • reicht PTP-Befehle über Apples ImageCaptureCore an die Kamera durch.
//    Das läuft über den macOS-Kameradienst (ptpcamerad) – er muss nicht beendet werden.
//
// Endpunkte:
//   GET  /api/status       → Zustand der Kamera
//   POST /api/connect      → Sitzung öffnen (wartet bis zu 15 s auf die Kamera)
//   POST /api/disconnect   → Sitzung schließen
//   POST /api/ptp          → {"op":0x1015,"params":[...],"data":"<base64>"} → {"code":0x2001,"data":"<base64>"}
//
// Bauen:  swiftc -O -o bridge/fujibridge bridge/FujiBridge.swift
// Start:  bridge/fujibridge <Ordner der Web-App> [Port]

import Foundation
import ImageCaptureCore

let FUJI_VENDOR = 0x04CB

// ───────────────────────── Kamera ─────────────────────────
final class CameraManager: NSObject, ICDeviceBrowserDelegate, ICCameraDeviceDelegate {
  private let browser = ICDeviceBrowser()
  private(set) var camera: ICCameraDevice?
  private(set) var sessionOpen = false
  private(set) var lastError: String?
  private var sessionWaiters: [(Bool) -> Void] = []
  private var tid: UInt32 = 0

  func start() {
    browser.delegate = self
    browser.browsedDeviceTypeMask = ICDeviceTypeMask(rawValue:
      ICDeviceTypeMask.camera.rawValue | ICDeviceLocationTypeMask.local.rawValue)!
    browser.start()
  }

  var status: [String: Any] {
    var s: [String: Any] = ["bridge": true, "found": camera != nil, "sessionOpen": sessionOpen]
    if let c = camera {
      s["name"] = c.name ?? ""
      s["usbProductId"] = c.usbProductID
      s["usbVendorId"] = c.usbVendorID
    }
    if let e = lastError { s["error"] = e }
    return s
  }

  /// Öffnet die Sitzung (falls nötig) und meldet Erfolg. Wartet bis zu `timeout` Sekunden auf die Kamera.
  func connect(timeout: TimeInterval = 15, done: @escaping (Bool) -> Void) {
    if sessionOpen { return done(true) }
    sessionWaiters.append(done)
    if let cam = camera { lastError = nil; cam.requestOpenSession() }
    DispatchQueue.main.asyncAfter(deadline: .now() + timeout) { [weak self] in
      guard let self, !self.sessionWaiters.isEmpty else { return }
      if self.lastError == nil {
        self.lastError = self.camera == nil ? "Keine Fujifilm-Kamera gefunden" : "Kamera antwortet nicht"
      }
      self.flushWaiters(false)
    }
  }

  func disconnect() {
    if let cam = camera, sessionOpen { cam.requestCloseSession() }
    sessionOpen = false
  }

  private func flushWaiters(_ ok: Bool) {
    let w = sessionWaiters; sessionWaiters = []
    w.forEach { $0(ok) }
  }

  /// Sendet einen PTP-Befehl. ImageCaptureCore vergibt die Transaktionsnummer selbst.
  func send(op: UInt16, params: [UInt32], data: Data?, done: @escaping (UInt16, Data, String?) -> Void) {
    guard let cam = camera, sessionOpen else { return done(0, Data(), "Keine Sitzung mit der Kamera") }
    tid &+= 1
    var cmd = Data()
    func u32(_ v: UInt32) { withUnsafeBytes(of: v.littleEndian) { cmd.append(contentsOf: $0) } }
    func u16(_ v: UInt16) { withUnsafeBytes(of: v.littleEndian) { cmd.append(contentsOf: $0) } }
    u32(UInt32(12 + params.count * 4)); u16(1); u16(op); u32(tid)
    params.forEach(u32)
    cam.requestSendPTPCommand(cmd, outData: data) { inData, response, error in
      var code: UInt16 = 0
      if response.count >= 8 { code = UInt16(response[response.startIndex + 6]) | UInt16(response[response.startIndex + 7]) << 8 }
      // ImageCaptureCore liefert die Nutzdaten ohne PTP-Container-Header (an der X-T5 geprüft)
      done(code, inData, error?.localizedDescription)
    }
  }

  // ICDeviceBrowserDelegate
  func deviceBrowser(_ browser: ICDeviceBrowser, didAdd device: ICDevice, moreComing: Bool) {
    guard let cam = device as? ICCameraDevice, device.usbVendorID == FUJI_VENDOR else { return }
    log("Kamera gefunden: \(device.name ?? "?") (PID 0x\(String(device.usbProductID, radix: 16)))")
    camera = cam
    cam.delegate = self
    if !sessionWaiters.isEmpty { cam.requestOpenSession() }
  }
  func deviceBrowser(_ browser: ICDeviceBrowser, didRemove device: ICDevice, moreGoing: Bool) {
    if device == camera { log("Kamera getrennt"); camera = nil; sessionOpen = false }
  }

  // ICDeviceDelegate / ICCameraDeviceDelegate
  func didRemove(_ device: ICDevice) { if device == camera { camera = nil; sessionOpen = false } }
  func device(_ device: ICDevice, didOpenSessionWithError error: Error?) {
    if let error { lastError = "Sitzung fehlgeschlagen: \(error.localizedDescription)"; sessionOpen = false; flushWaiters(false); return }
    log("Sitzung geöffnet")
    sessionOpen = true
    lastError = nil
    // kurze Pause, damit die Kamera bereit ist
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { self.flushWaiters(true) }
  }
  func device(_ device: ICDevice, didCloseSessionWithError error: Error?) { sessionOpen = false }
  func device(_ device: ICDevice, didEncounterError error: Error?) { if let error { lastError = error.localizedDescription } }
  func deviceDidBecomeReady(withCompleteContentCatalog device: ICCameraDevice) {}
  func cameraDevice(_ camera: ICCameraDevice, didAdd items: [ICCameraItem]) {}
  func cameraDevice(_ camera: ICCameraDevice, didRemove items: [ICCameraItem]) {}
  func cameraDevice(_ camera: ICCameraDevice, didReceiveThumbnail thumbnail: CGImage?, for item: ICCameraItem, error: Error?) {}
  func cameraDevice(_ camera: ICCameraDevice, didReceiveMetadata metadata: [AnyHashable: Any]?, for item: ICCameraItem, error: Error?) {}
  func cameraDevice(_ camera: ICCameraDevice, didRenameItems items: [ICCameraItem]) {}
  func cameraDeviceDidChangeCapability(_ camera: ICCameraDevice) {}
  func cameraDevice(_ camera: ICCameraDevice, didReceivePTPEvent eventData: Data) {}
  func cameraDeviceDidRemoveAccessRestriction(_ device: ICDevice) {}
  func cameraDeviceDidEnableAccessRestriction(_ device: ICDevice) {}
}

func log(_ s: String) {
  let f = DateFormatter(); f.dateFormat = "HH:mm:ss"
  FileHandle.standardError.write("[\(f.string(from: Date()))] \(s)\n".data(using: .utf8)!)
}

// ───────────────────────── HTTP ─────────────────────────
struct Request { let method: String; let path: String; let body: Data }

final class HTTPServer {
  let root: URL
  let camera: CameraManager
  let port: UInt16
  private var fd: Int32 = -1
  private var acceptSource: DispatchSourceRead?

  init(root: URL, port: UInt16, camera: CameraManager) throws {
    self.root = root.standardizedFileURL
    self.camera = camera
    self.port = port
  }

  /// BSD-Socket mit SO_REUSEADDR: startet auch, wenn noch alte Verbindungen auf dem Port hängen.
  func start() {
    fd = socket(AF_INET, SOCK_STREAM, 0)
    guard fd >= 0 else { log("socket() fehlgeschlagen"); exit(1) }
    var yes: Int32 = 1
    setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &yes, socklen_t(MemoryLayout<Int32>.size))
    var addr = sockaddr_in()
    addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
    addr.sin_family = sa_family_t(AF_INET)
    addr.sin_port = port.bigEndian
    addr.sin_addr.s_addr = inet_addr("127.0.0.1")   // nur lokal erreichbar
    let ok = withUnsafePointer(to: &addr) { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { bind(fd, $0, socklen_t(MemoryLayout<sockaddr_in>.size)) } }
    guard ok == 0, listen(fd, 32) == 0 else { log("Port \(port) belegt (errno \(errno))"); exit(1) }
    let src = DispatchSource.makeReadSource(fileDescriptor: fd, queue: .global())
    src.setEventHandler { [weak self] in
      guard let self else { return }
      let client = accept(self.fd, nil, nil)
      guard client >= 0 else { return }
      DispatchQueue.global().async { self.serve(client) }
    }
    src.resume()
    acceptSource = src
    log("Bereit auf http://localhost:\(port)")
  }

  private func serve(_ client: Int32) {
    defer { close(client) }
    var noSig: Int32 = 1
    setsockopt(client, SOL_SOCKET, SO_NOSIGPIPE, &noSig, socklen_t(MemoryLayout<Int32>.size))
    var tv = timeval(tv_sec: 10, tv_usec: 0)
    setsockopt(client, SOL_SOCKET, SO_RCVTIMEO, &tv, socklen_t(MemoryLayout<timeval>.size))
    var buf = Data()
    var chunk = [UInt8](repeating: 0, count: 65536)
    var req: Request?
    while req == nil {
      let n = recv(client, &chunk, chunk.count, 0)
      if n <= 0 { return }
      buf.append(chunk, count: n)
      if buf.count > 64 << 20 { return }
      req = parse(buf)
    }
    // Kamera-Aufrufe laufen auf dem Haupt-Thread (ImageCaptureCore); hier auf die Antwort warten
    let sem = DispatchSemaphore(value: 0)
    var result: (Int, String, Data) = (500, "text/plain", Data("Zeitüberschreitung".utf8))
    DispatchQueue.main.async {
      self.route(req!) { s, t, b in result = (s, t, b); sem.signal() }
    }
    _ = sem.wait(timeout: .now() + 40)
    let (status, type, body) = result
    let reason = [200: "OK", 400: "Bad Request", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 500: "Error"][status] ?? "OK"
    // Beim Laden der Seite den Browser-Cache leeren: so laufen nie alte Programmdateien
    // (z. B. aus der Zeit vor der Brücke) weiter.
    let clear = type.hasPrefix("text/html") ? "Clear-Site-Data: \"cache\"\r\n" : ""
    var out = Data("HTTP/1.1 \(status) \(reason)\r\nContent-Type: \(type)\r\nContent-Length: \(body.count)\r\nCache-Control: no-store, max-age=0\r\n\(clear)Connection: close\r\n\r\n".utf8)
    if req!.method != "HEAD" { out.append(body) }
    out.withUnsafeBytes { p in
      var off = 0
      while off < out.count {
        let n = send(client, p.baseAddress! + off, out.count - off, 0)
        if n <= 0 { break }
        off += n
      }
    }
  }

  private func parse(_ buf: Data) -> Request? {
    guard let headerEnd = buf.range(of: Data("\r\n\r\n".utf8)) else { return nil }
    guard let head = String(data: buf.subdata(in: buf.startIndex..<headerEnd.lowerBound), encoding: .utf8) else { return nil }
    let lines = head.components(separatedBy: "\r\n")
    let parts = lines.first?.split(separator: " ") ?? []
    guard parts.count >= 2 else { return nil }
    var length = 0
    for l in lines.dropFirst() where l.lowercased().hasPrefix("content-length:") {
      length = Int(l.split(separator: ":")[1].trimmingCharacters(in: .whitespaces)) ?? 0
    }
    let bodyStart = headerEnd.upperBound
    guard buf.count - (bodyStart - buf.startIndex) >= length else { return nil }
    let body = buf.subdata(in: bodyStart..<(bodyStart + length))
    let rawPath = String(parts[1]).components(separatedBy: "?")[0]
    return Request(method: String(parts[0]), path: rawPath.removingPercentEncoding ?? rawPath, body: body)
  }

  private func json(_ obj: Any) -> Data { (try? JSONSerialization.data(withJSONObject: obj)) ?? Data("{}".utf8) }

  private func route(_ req: Request, reply: @escaping (Int, String, Data) -> Void) {
    let J = "application/json; charset=utf-8"
    switch (req.method, req.path) {
    case ("GET", "/api/status"):
      reply(200, J, json(camera.status))
    case ("POST", "/api/connect"):
      camera.connect { ok in reply(200, J, self.json(self.camera.status.merging(["ok": ok]) { $1 })) }
    case ("POST", "/api/disconnect"):
      camera.disconnect()
      reply(200, J, json(camera.status))
    case ("POST", "/api/ptp"):
      guard let obj = try? JSONSerialization.jsonObject(with: req.body) as? [String: Any],
            let op = obj["op"] as? Int else { return reply(400, J, json(["error": "Ungültige Anfrage"])) }
      let params = (obj["params"] as? [NSNumber])?.map { UInt32(truncatingIfNeeded: $0.int64Value) } ?? []
      let data = (obj["data"] as? String).flatMap { Data(base64Encoded: $0) }
      camera.send(op: UInt16(op), params: params, data: data) { code, payload, err in
        var r: [String: Any] = ["code": Int(code), "data": payload.base64EncodedString()]
        if let err { r["error"] = err }
        reply(200, J, self.json(r))
      }
    case ("GET", _), ("HEAD", _):
      serveFile(req.path, reply: reply)
    default:
      reply(405, "text/plain", Data("Methode nicht erlaubt".utf8))
    }
  }

  private func serveFile(_ path: String, reply: (Int, String, Data) -> Void) {
    let rel = path == "/" ? "index.html" : String(path.drop(while: { $0 == "/" }))
    let url = root.appendingPathComponent(rel).standardizedFileURL
    guard url.path.hasPrefix(root.path + "/"), !rel.contains("..") else { return reply(403, "text/plain", Data()) }
    guard let data = try? Data(contentsOf: url) else { return reply(404, "text/plain", Data("Nicht gefunden".utf8)) }
    let types = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8",
                 "json": "application/json", "png": "image/png", "svg": "image/svg+xml", "jpg": "image/jpeg", "ico": "image/x-icon"]
    reply(200, types[url.pathExtension.lowercased()] ?? "application/octet-stream", data)
  }
}

// ───────────────────────── Start ─────────────────────────
let args = CommandLine.arguments
let root = URL(fileURLWithPath: args.count > 1 ? args[1] : FileManager.default.currentDirectoryPath)
let port = UInt16(args.count > 2 ? args[2] : "8765") ?? 8765

let cameraManager = CameraManager()
cameraManager.start()
do {
  let server = try HTTPServer(root: root, port: port, camera: cameraManager)
  server.start()
  withExtendedLifetime(server) { RunLoop.main.run() }
} catch {
  log("Start fehlgeschlagen: \(error)")
  exit(1)
}
