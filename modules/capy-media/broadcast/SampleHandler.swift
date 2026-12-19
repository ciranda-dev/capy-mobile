// Capy's ReplayKit Broadcast Upload Extension (0.0.4 item 6): the only way iOS gives an app the
// whole screen, other apps too. A process of its own (at most 50 MB), put in the app by
// plugins/with-screen-share.js. It sends nothing anywhere but to Capy on this phone: it connects to
// the Unix socket Capy listens on in the app group's container (modules/capy-media/ios/
// CapyScreen.swift) only while a call in Capy asked for it, and a broadcast started any other way
// (Control Center, with no call asking) ends at once with nothing sent. Each picture is scaled to
// at most `longest` on its long side, turned upright, given the camera's limited range and sent as
// the camera's frame ([u32 length][16-byte header][NV12]) at most `fps` a second; a still screen
// sends its last picture once a second, so whoever joins sees it. No sound is taken (as the
// desktop's screen share). Apple's docs: RPBroadcastSampleHandler, RPVideoSampleOrientationKey,
// vImageScale_Planar8 / vImageScale_CbCr8, vImageRotate90_Planar8 / _Planar16U.
import Accelerate
import CoreMedia
import CoreVideo
import ImageIO
import ReplayKit

class SampleHandler: RPBroadcastSampleHandler {
  private let lock = NSLock()
  private var fd: Int32 = -1
  private var longest = 1280
  private var fps = 10
  private var lastAt: CFTimeInterval = 0
  private var sentAt: CFTimeInterval = 0
  private var sending = false
  private var last: Data?
  private var finished = false
  private var timer: DispatchSourceTimer?
  private let sendQueue = DispatchQueue(label: "capy.broadcast.send")
  private let packQueue = DispatchQueue(label: "capy.broadcast.pack")
  private var scaledY = [UInt8]()
  private var scaledUV = [UInt8]()
  private static let fullToVideoY = SampleHandler.squeeze(219)
  private static let fullToVideoC = SampleHandler.squeeze(224)

  // 0…255 into 16…16+span: full range into video range (BT.601: 219 for luma, 224 for chroma)
  private static func squeeze(_ span: Int) -> [Pixel_8] {
    var table = [Pixel_8](repeating: 0, count: 256)
    for value in 0..<256 {
      let squeezed: Int = 16 + (value * span + 127) / 255
      table[value] = Pixel_8(squeezed)
    }
    return table
  }

  override func broadcastStarted(withSetupInfo setupInfo: [String: NSObject]?) {
    guard let socket = connectToCapy() else {
      finish(Words.notAsked)
      return
    }
    lock.lock()
    fd = socket
    lock.unlock()
    let reader = Thread { [weak self] in self?.readCapy(socket) }
    reader.name = "capy.broadcast.read"
    reader.start()
    let repeating = DispatchSource.makeTimerSource(queue: packQueue)
    repeating.schedule(deadline: .now() + 1, repeating: 1)
    repeating.setEventHandler { [weak self] in self?.sendAgain() }
    repeating.resume()
    lock.lock()
    timer = repeating
    lock.unlock()
  }

  // Stopped from iOS (the status bar, Control Center): Capy sees the socket close
  override func broadcastFinished() {
    lock.lock()
    finished = true
    lock.unlock()
    close()
  }

  override func processSampleBuffer(_ sampleBuffer: CMSampleBuffer, with type: RPSampleBufferType) {
    guard type == .video else { return } // no sound is shared
    lock.lock()
    let open = fd >= 0
    let rate = fps
    let size = longest
    lock.unlock()
    guard open else { return }
    let now = CACurrentMediaTime()
    if now - lastAt < 1.0 / Double(rate) * 0.9 { return }
    guard let buffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
    lastAt = now
    let orientation = (CMGetAttachment(
      sampleBuffer, key: RPVideoSampleOrientationKey as CFString, attachmentModeOut: nil) as? NSNumber)?
      .uint32Value
    guard let frame = pack(buffer, longest: size, orientation: orientation) else { return }
    packQueue.async { self.last = frame }
    send(frame)
  }

  // MARK: Capy

  private func connectToCapy() -> Int32? {
    guard
      let group = Bundle.main.object(forInfoDictionaryKey: "CapyAppGroup") as? String,
      let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
    else { return nil }
    let path = dir.appendingPathComponent("screen").path
    let bytes = Array(path.utf8)
    guard bytes.count < 100 else { return nil }
    let socket = Darwin.socket(AF_UNIX, SOCK_STREAM, 0)
    if socket < 0 { return nil }
    var on: Int32 = 1
    setsockopt(socket, SOL_SOCKET, SO_NOSIGPIPE, &on, socklen_t(MemoryLayout<Int32>.size))
    var address = sockaddr_un()
    address.sun_family = sa_family_t(AF_UNIX)
    withUnsafeMutableBytes(of: &address.sun_path) { raw in
      raw.copyBytes(from: bytes.prefix(raw.count - 1))
    }
    let size = socklen_t(MemoryLayout<sockaddr_un>.size)
    let connected = withUnsafePointer(to: &address) {
      $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { Darwin.connect(socket, $0, size) }
    }
    if connected != 0 {
      Darwin.close(socket)
      return nil
    }
    return socket
  }

  // What Capy says: { longest, fps } first, then { stop: words } when it ends the share. The socket
  // closing (Capy gone) ends it too
  private func readCapy(_ socket: Int32) {
    while true {
      guard let header = read(socket, count: 4) else { break }
      let length = header.withUnsafeBytes { Int($0.loadUnaligned(as: UInt32.self).littleEndian) }
      guard length > 0 && length < 65536, let body = read(socket, count: length) else { break }
      guard let message = (try? JSONSerialization.jsonObject(with: body)) as? [String: Any] else {
        continue
      }
      if let words = message["stop"] as? String {
        finish(words.isEmpty ? Words.ended : words)
        return
      }
      lock.lock()
      if let value = message["longest"] as? Int { longest = max(320, min(1920, value)) }
      if let value = message["fps"] as? Int { fps = max(1, min(30, value)) }
      lock.unlock()
    }
    finish(Words.ended)
  }

  private func finish(_ words: String) {
    lock.lock()
    if finished {
      lock.unlock()
      return
    }
    finished = true
    lock.unlock()
    close()
    finishBroadcastWithError(
      NSError(domain: "dev.ciranda.capy.broadcast", code: 1, userInfo: [NSLocalizedDescriptionKey: words]))
  }

  // From any thread (iOS's, the reader's, the sender's): what it closes is taken under the lock
  private func close() {
    lock.lock()
    let repeating = timer
    timer = nil
    let socket = fd
    fd = -1
    lock.unlock()
    repeating?.cancel()
    if socket >= 0 {
      shutdown(socket, SHUT_RDWR)
      Darwin.close(socket)
    }
  }

  // MARK: sending

  // One frame at a time: a frame that comes while one is still going is dropped (the next one
  // carries the screen as it is then)
  private func send(_ frame: Data) {
    lock.lock()
    if sending || fd < 0 {
      lock.unlock()
      return
    }
    sending = true
    let socket = fd
    lock.unlock()
    sendQueue.async {
      let ok = self.write(socket, frame)
      self.lock.lock()
      self.sending = false
      self.sentAt = CACurrentMediaTime()
      self.lock.unlock()
      if !ok { self.finish(Words.ended) }
    }
  }

  // A still screen: its last picture again, with the time now
  private func sendAgain() {
    lock.lock()
    let quiet = CACurrentMediaTime() - sentAt >= 0.95
    lock.unlock()
    guard quiet, var frame = last, frame.count >= 16 else { return }
    let at = UInt32(truncatingIfNeeded: Int64(Date().timeIntervalSince1970 * 1000)).littleEndian
    withUnsafeBytes(of: at) { frame.replaceSubrange(4..<8, with: $0) }
    send(frame)
  }

  private func write(_ socket: Int32, _ frame: Data) -> Bool {
    var length = UInt32(frame.count).littleEndian
    var message = Data(bytes: &length, count: 4)
    message.append(frame)
    return message.withUnsafeBytes { raw -> Bool in
      guard let base = raw.baseAddress else { return false }
      var done = 0
      while done < raw.count {
        let sent = Darwin.send(socket, base + done, raw.count - done, 0)
        if sent > 0 {
          done += sent
        } else if sent < 0 && errno == EINTR {
          continue
        } else {
          return false
        }
      }
      return true
    }
  }

  private func read(_ socket: Int32, count: Int) -> Data? {
    var data = Data(count: count)
    let ok = data.withUnsafeMutableBytes { raw -> Bool in
      guard let base = raw.baseAddress else { return false }
      var done = 0
      while done < count {
        let got = recv(socket, base + done, count - done, 0)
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

  // MARK: the picture

  // [u16 width][u16 height][u32 at][u8 format 1 = NV12][u8 0][u16 0][u32 0], then Y (width x
  // height) and interleaved CbCr (width x height / 2): CapyCamera.pack's layout
  private func pack(_ buffer: CVPixelBuffer, longest: Int, orientation: UInt32?) -> Data? {
    let format = CVPixelBufferGetPixelFormatType(buffer)
    let full = format == kCVPixelFormatType_420YpCbCr8BiPlanarFullRange
    guard full || format == kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange else { return nil }
    CVPixelBufferLockBaseAddress(buffer, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
    guard
      let yBase = CVPixelBufferGetBaseAddressOfPlane(buffer, 0),
      let uvBase = CVPixelBufferGetBaseAddressOfPlane(buffer, 1)
    else { return nil }
    let sourceWidth = CVPixelBufferGetWidthOfPlane(buffer, 0)
    let sourceHeight = CVPixelBufferGetHeightOfPlane(buffer, 0)
    let scale = min(1, Double(longest) / Double(max(sourceWidth, sourceHeight)))
    let w = max(2, Int((Double(sourceWidth) * scale / 2).rounded()) * 2)
    let h = max(2, Int((Double(sourceHeight) * scale / 2).rounded()) * 2)
    // the turn that makes it upright (WebRTC's reading of ReplayKit's orientation)
    var turn: Int? = nil
    switch orientation.flatMap({ CGImagePropertyOrientation(rawValue: $0) }) {
    case .some(.left): turn = Int(kRotate90DegreesClockwise)
    case .some(.right): turn = Int(kRotate270DegreesClockwise)
    case .some(.down): turn = Int(kRotate180DegreesClockwise)
    default: turn = nil
    }
    let sideways = turn == Int(kRotate90DegreesClockwise) || turn == Int(kRotate270DegreesClockwise)
    let outWidth = sideways ? h : w
    let outHeight = sideways ? w : h
    if scaledY.count != w * h { scaledY = [UInt8](repeating: 0, count: w * h) }
    if scaledUV.count != w * h / 2 { scaledUV = [UInt8](repeating: 0, count: w * h / 2) }
    var data = Data(count: 16 + outWidth * outHeight + outWidth * outHeight / 2)
    let ok = data.withUnsafeMutableBytes { raw -> Bool in
      guard let base = raw.baseAddress else { return false }
      let header = base.assumingMemoryBound(to: UInt8.self)
      header.initialize(repeating: 0, count: 16)
      header[0] = UInt8(outWidth & 0xff)
      header[1] = UInt8(outWidth >> 8)
      header[2] = UInt8(outHeight & 0xff)
      header[3] = UInt8(outHeight >> 8)
      let at = UInt32(truncatingIfNeeded: Int64(Date().timeIntervalSince1970 * 1000))
      header[4] = UInt8(at & 0xff)
      header[5] = UInt8((at >> 8) & 0xff)
      header[6] = UInt8((at >> 16) & 0xff)
      header[7] = UInt8(at >> 24)
      header[8] = 1
      var ySource = vImage_Buffer(
        data: yBase, height: vImagePixelCount(sourceHeight), width: vImagePixelCount(sourceWidth),
        rowBytes: CVPixelBufferGetBytesPerRowOfPlane(buffer, 0))
      var uvSource = vImage_Buffer(
        data: uvBase, height: vImagePixelCount(sourceHeight / 2),
        width: vImagePixelCount(sourceWidth / 2),
        rowBytes: CVPixelBufferGetBytesPerRowOfPlane(buffer, 1))
      let yOut = base + 16
      let uvOut = base + 16 + outWidth * outHeight
      return scaledY.withUnsafeMutableBytes { yRaw -> Bool in
        scaledUV.withUnsafeMutableBytes { uvRaw -> Bool in
          // straight into the frame when no turn is needed
          var yTarget = vImage_Buffer(
            data: turn == nil ? yOut : yRaw.baseAddress, height: vImagePixelCount(h),
            width: vImagePixelCount(w), rowBytes: w)
          var uvTarget = vImage_Buffer(
            data: turn == nil ? uvOut : uvRaw.baseAddress, height: vImagePixelCount(h / 2),
            width: vImagePixelCount(w / 2), rowBytes: w)
          let scaled =
            vImageScale_Planar8(&ySource, &yTarget, nil, vImage_Flags(kvImageNoFlags)) == kvImageNoError
            && vImageScale_CbCr8(&uvSource, &uvTarget, nil, vImage_Flags(kvImageNoFlags))
              == kvImageNoError
          guard scaled else { return false }
          var yFinal = vImage_Buffer(
            data: yOut, height: vImagePixelCount(outHeight), width: vImagePixelCount(outWidth),
            rowBytes: outWidth)
          var uvFinal = vImage_Buffer(
            data: uvOut, height: vImagePixelCount(outHeight / 2),
            width: vImagePixelCount(outWidth / 2), rowBytes: outWidth)
          if let turn = turn {
            let rotation = UInt8(turn)
            guard
              vImageRotate90_Planar8(&yTarget, &yFinal, rotation, 0, vImage_Flags(kvImageNoFlags))
                == kvImageNoError,
              vImageRotate90_Planar16U(&uvTarget, &uvFinal, rotation, 0x8080, vImage_Flags(kvImageNoFlags))
                == kvImageNoError
            else { return false }
          }
          // ReplayKit's full range into the camera's video range, which the call's encoder reads
          if full {
            var yPlane = vImage_Buffer(
              data: yOut, height: vImagePixelCount(outHeight), width: vImagePixelCount(outWidth),
              rowBytes: outWidth)
            var cPlane = vImage_Buffer(
              data: uvOut, height: vImagePixelCount(outHeight / 2), width: vImagePixelCount(outWidth),
              rowBytes: outWidth)
            _ = SampleHandler.fullToVideoY.withUnsafeBufferPointer {
              vImageTableLookUp_Planar8(&yPlane, &yPlane, $0.baseAddress!, vImage_Flags(kvImageNoFlags))
            }
            _ = SampleHandler.fullToVideoC.withUnsafeBufferPointer {
              vImageTableLookUp_Planar8(&cPlane, &cPlane, $0.baseAddress!, vImage_Flags(kvImageNoFlags))
            }
          }
          return true
        }
      }
    }
    return ok ? data : nil
  }
}

// What iOS's alert says when the broadcast ends here, in the phone's language (this process can't
// read Capy's own words: Capy sends its own when it ends the share)
private enum Words {
  static var notAsked: String {
    return pick([
      "pt": "Comece a compartilhar a tela em uma chamada no Capy.",
      "es": "Empieza a compartir tu pantalla desde una llamada en Capy.",
      "ar": "ابدأ مشاركة شاشتك من مكالمة في Capy.",
      "en": "Start sharing your screen from a call in Capy."
    ])
  }

  static var ended: String {
    return pick([
      "pt": "Sua tela não está mais sendo compartilhada.",
      "es": "Tu pantalla ya no se comparte.",
      "ar": "لم تعد شاشتك مُشارَكة.",
      "en": "Your screen is no longer shared."
    ])
  }

  private static func pick(_ words: [String: String]) -> String {
    for language in Locale.preferredLanguages {
      let code = String(language.prefix(2))
      if let text = words[code] { return text }
    }
    return words["en"] ?? ""
  }
}
