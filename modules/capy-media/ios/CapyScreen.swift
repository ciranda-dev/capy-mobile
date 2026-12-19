import Foundation
import ReplayKit
import UIKit

final class CapyScreen {
  static let shared = CapyScreen()
  static let extensionName = "CapyBroadcast"
  private static let waitFor: TimeInterval = 120
  private static let maxFrame = 16 + 1920 * 1920 * 3 / 2

  private let lock = NSLock()
  private var client: Int32 = -1
  private var generation = 0
  private var cancelled = false
  private var byCapy = false
  private var picker: UIView?
  private var config = Data()
  private var ended = ""

  private let frameLock = NSLock()
  private var latest: Data?
  private var notified = false
  private var _wantFrames = true

  var onFrame: (() -> Void)?
  var onState: ((String, String) -> Void)?

  var wantFrames: Bool {
    get {
      frameLock.lock()
      defer { frameLock.unlock() }
      return _wantFrames
    }
    set {
      frameLock.lock()
      _wantFrames = newValue
      frameLock.unlock()
    }
  }

  private var group: String? {
    return Bundle.main.object(forInfoDictionaryKey: "CapyAppGroup") as? String
  }

  private var extensionId: String? {
    return Bundle.main.bundleIdentifier.map { $0 + ".broadcast" }
  }

  // a container path longer than a Unix socket's 104 bytes, as a simulator's is, can't hold the socket
  func supported() -> Bool {
    guard let plugins = Bundle.main.builtInPlugInsURL else { return false }
    let appex = plugins.appendingPathComponent(CapyScreen.extensionName + ".appex")
    guard FileManager.default.fileExists(atPath: appex.path) else { return false }
    return socketPath() != nil
  }

  private func socketPath() -> String? {
    guard
      let group = group,
      let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
    else { return nil }
    let path = dir.appendingPathComponent("screen").path
    return path.utf8.count < 100 ? path : nil
  }

  func ask(longest: Int, fps: Int, ended: String) throws {
    guard let path = socketPath() else {
      throw NSError(domain: "CapyMedia", code: 20, userInfo: [NSLocalizedDescriptionKey: "No screen sharing in this build"])
    }
    let settings: [String: Any] = ["longest": max(320, min(1920, longest)), "fps": max(1, min(30, fps))]
    let config = (try? JSONSerialization.data(withJSONObject: settings)) ?? Data()
    lock.lock()
    if client >= 0 {
      lock.unlock()
      return
    }
    generation += 1
    let mine = generation
    cancelled = false
    wantFrames = true
    byCapy = false
    self.config = config
    self.ended = ended
    let fd: Int32
    do {
      fd = try listen(at: path)
    } catch {
      lock.unlock()
      throw error
    }
    lock.unlock()
    let thread = Thread { [weak self] in self?.serve(fd, mine, path) }
    thread.name = "capy.media.screen"
    thread.start()
    DispatchQueue.main.async { self.showPicker() }
  }

  func stop() {
    lock.lock()
    byCapy = true
    cancelled = true
    generation += 1
    let fd = client
    let words = ended
    lock.unlock()
    if fd >= 0 {
      send(fd, json: ["stop": words])
      shutdown(fd, SHUT_RDWR)
    }
    DispatchQueue.main.async {
      self.picker?.removeFromSuperview()
      self.picker = nil
    }
  }

  func take() -> Data? {
    frameLock.lock()
    defer { frameLock.unlock() }
    notified = false
    let frame = latest
    latest = nil
    return frame
  }

  private func showPicker() {
    picker?.removeFromSuperview()
    let view = RPSystemBroadcastPickerView(frame: CGRect(x: -200, y: -200, width: 44, height: 44))
    view.preferredExtension = extensionId
    view.showsMicrophoneButton = false
    view.isUserInteractionEnabled = false
    let window = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
      .first { $0.isKeyWindow }
    window?.addSubview(view)
    picker = view
    for case let button as UIButton in view.subviews {
      button.sendActions(for: .allTouchEvents)
    }
  }

  private func listen(at path: String) throws -> Int32 {
    unlink(path)
    let fd = socket(AF_UNIX, SOCK_STREAM, 0)
    if fd < 0 { throw posixError("socket") }
    var address = sockaddr_un()
    address.sun_family = sa_family_t(AF_UNIX)
    let bytes = Array(path.utf8)
    withUnsafeMutableBytes(of: &address.sun_path) { raw in
      raw.copyBytes(from: bytes.prefix(raw.count - 1))
    }
    let size = socklen_t(MemoryLayout<sockaddr_un>.size)
    let bound = withUnsafePointer(to: &address) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { bind(fd, $0, size) }
    }
    if bound != 0 || Darwin.listen(fd, 1) != 0 {
      let error = posixError("bind")
      close(fd)
      unlink(path)
      throw error
    }
    return fd
  }

  private func serve(_ listening: Int32, _ mine: Int, _ path: String) {
    let deadline = DispatchTime.now() + CapyScreen.waitFor
    var fd: Int32 = -1
    while fd < 0 {
      lock.lock()
      let stop = cancelled || generation != mine
      lock.unlock()
      if stop || DispatchTime.now() > deadline { break }
      var poller = pollfd(fd: listening, events: Int16(POLLIN), revents: 0)
      if poll(&poller, 1, 500) > 0 { fd = accept(listening, nil, nil) }
    }
    close(listening)
    lock.lock()
    if generation == mine { unlink(path) }
    lock.unlock()
    if fd < 0 { return }
    var on: Int32 = 1
    setsockopt(fd, SOL_SOCKET, SO_NOSIGPIPE, &on, socklen_t(MemoryLayout<Int32>.size))
    lock.lock()
    if cancelled || generation != mine {
      lock.unlock()
      close(fd)
      return
    }
    client = fd
    let config = self.config
    lock.unlock()
    send(fd, raw: config)
    onState?("on", "")
    var why = "system"
    while true {
      guard let header = read(fd, count: 4) else { break }
      let length = header.withUnsafeBytes { Int($0.loadUnaligned(as: UInt32.self).littleEndian) }
      if length < 16 || length > CapyScreen.maxFrame {
        why = "error"
        break
      }
      guard let frame = read(fd, count: length) else { break }
      keep(frame)
    }
    lock.lock()
    client = -1
    if byCapy { why = "user" }
    lock.unlock()
    close(fd)
    frameLock.lock()
    latest = nil
    notified = false
    frameLock.unlock()
    DispatchQueue.main.async {
      self.picker?.removeFromSuperview()
      self.picker = nil
    }
    onState?("off", why)
  }

  private func keep(_ frame: Data) {
    frameLock.lock()
    if !_wantFrames {
      frameLock.unlock()
      return
    }
    latest = frame
    let notify = !notified
    notified = true
    frameLock.unlock()
    if notify { onFrame?() }
  }

  private func read(_ fd: Int32, count: Int) -> Data? {
    var data = Data(count: count)
    var done = 0
    let ok = data.withUnsafeMutableBytes { raw -> Bool in
      guard let base = raw.baseAddress else { return false }
      while done < count {
        let got = recv(fd, base + done, count - done, 0)
        if got > 0 {
          done += got
        } else if got < 0 && errno == EINTR {
          continue
        } else {
          return false
        }
      }
      return true
    }
    return ok ? data : nil
  }

  private func send(_ fd: Int32, json: [String: Any]) {
    if let data = try? JSONSerialization.data(withJSONObject: json) { send(fd, raw: data) }
  }

  private func send(_ fd: Int32, raw: Data) {
    var length = UInt32(raw.count).littleEndian
    var message = Data(bytes: &length, count: 4)
    message.append(raw)
    message.withUnsafeBytes { raw in
      guard let base = raw.baseAddress else { return }
      var done = 0
      while done < raw.count {
        let sent = Darwin.send(fd, base + done, raw.count - done, 0)
        if sent > 0 {
          done += sent
        } else if sent < 0 && errno == EINTR {
          continue
        } else {
          return
        }
      }
    }
  }

  private func posixError(_ what: String) -> NSError {
    return NSError(
      domain: NSPOSIXErrorDomain, code: Int(errno),
      userInfo: [NSLocalizedDescriptionKey: what + ": " + String(cString: strerror(errno))])
  }
}
