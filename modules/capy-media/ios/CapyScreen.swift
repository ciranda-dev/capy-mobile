// Your screen in a call (0.0.4 item 6; the desktop's 6.1 shares a screen or a window the same way):
// iOS gives a whole screen (other apps too) only to a ReplayKit Broadcast Upload Extension, a
// process of its own (modules/capy-media/broadcast/SampleHandler.swift, put in the app by
// plugins/with-screen-share.js). This is the app's side: it listens on a Unix socket in the app
// group's container (only Capy and its extension can reach it: the group is theirs alone), shows
// iOS's own broadcast sheet (RPSystemBroadcastPickerView, preferring Capy's extension), and takes
// the frames the extension sends: [u32 length][16-byte header][NV12], the camera's frame format
// (CapyCamera.pack), the newest one only. The extension connects only while Capy asked, so a
// broadcast started from Control Center without a call asking for it ends at once, with nothing
// sent. Nothing is kept or written: the frames go to the codec worklet (VP8) and on to the call.
// Apple's docs: RPSystemBroadcastPickerView, RPBroadcastSampleHandler, App Groups.
import Foundation
import ReplayKit
import UIKit

final class CapyScreen {
  static let shared = CapyScreen()
  static let extensionName = "CapyBroadcast"
  private static let waitFor: TimeInterval = 120 // s: a sheet nobody answered stops waiting
  private static let maxFrame = 16 + 1920 * 1920 * 3 / 2

  private let lock = NSLock()
  private var client: Int32 = -1
  private var generation = 0 // each ask's own; a wait of an earlier one ends when it moves on
  private var cancelled = false
  private var byCapy = false // the share was stopped from Capy (not from iOS)
  private var picker: UIView?
  private var config = Data()
  private var ended = ""

  private let frameLock = NSLock()
  private var latest: Data?
  private var notified = false
  private var _wantFrames = true

  var onFrame: (() -> Void)?
  // 'on' once the extension sends; 'off' with why: 'user' (stopped from Capy), 'system' (iOS ended
  // it: the status bar, Control Center, a phone call), 'error'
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

  // The extension is in this build and the group's container can hold the socket (a path longer
  // than a Unix socket's 104 bytes, as a simulator's is, can't: the simulator can't broadcast)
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

  // Listens for the extension, then shows iOS's broadcast sheet. Returns once the sheet is asked
  // for: the share starts (onState 'on') when the person taps Start Broadcast, or never
  func ask(longest: Int, fps: Int, ended: String) throws {
    guard let path = socketPath() else {
      throw NSError(domain: "CapyMedia", code: 20, userInfo: [NSLocalizedDescriptionKey: "No screen sharing in this build"])
    }
    let settings: [String: Any] = ["longest": max(320, min(1920, longest)), "fps": max(1, min(30, fps))]
    let config = (try? JSONSerialization.data(withJSONObject: settings)) ?? Data()
    lock.lock()
    if client >= 0 { // sharing already
      lock.unlock()
      return
    }
    generation += 1
    let mine = generation
    cancelled = false
    wantFrames = true // a share before may have ended with nobody taking it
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

  // Stopped from Capy (the call's Stop, leaving the call, a secure room opened): the extension is
  // told why (its words are iOS's alert when a broadcast ends) and the socket closes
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

  // The newest frame since the last call, or nil
  func take() -> Data? {
    frameLock.lock()
    defer { frameLock.unlock() }
    notified = false
    let frame = latest
    latest = nil
    return frame
  }

  // MARK: the picker

  // iOS's own sheet ("Screen Broadcast · Capy · Start Broadcast"): the picker's button, pressed for
  // the person who already chose Share in Capy. Kept in the window (out of sight) while it may
  // still be up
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

  // MARK: the socket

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

  // Waits for the extension (until it connects, Capy stops asking or the wait runs out), then reads
  // its frames until it goes
  // Only this thread closes its listening socket, and only while its ask is the newest does it take
  // the socket's file away (a newer ask has bound a new one at the same path)
  private func serve(_ listening: Int32, _ mine: Int, _ path: String) {
    let deadline = Date().addingTimeInterval(CapyScreen.waitFor)
    var fd: Int32 = -1
    while fd < 0 {
      lock.lock()
      let stop = cancelled || generation != mine
      lock.unlock()
      if stop || Date() > deadline { break }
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

  // [u32 length][bytes]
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
