// The camera: one AVCaptureSession for a call, the lobby's preview and the composer's camera (video
// messages and photos). Frames come out upright (the connection turns them to portrait), never
// mirrored (the desktop sends what its camera sees; only your own preview is a mirror), scaled down
// with Accelerate to the size the caller asked for and handed to JavaScript as NV12, the newest one
// only: a JavaScript thread that falls behind skips frames instead of queueing them. Photos are
// JPEGs at the largest size the active format gives. Apple's docs: AVCaptureSession,
// AVCaptureVideoDataOutput, AVCapturePhotoOutput, vImageScale_Planar8 / vImageScale_CbCr8,
// AVCaptureDevice.SystemPressureState.
//
// 0.0.4: the sensor runs at the best rate its format has (60 where it has it, else up to 30), so
// your own picture moves smoothly, and only `fps` of its frames a second go to JavaScript, evenly
// (every second or third one). 0.0.3 set the sensor itself to the 15 a second it sent, and the
// preview showed 15 too. The system's heat lowers the sensor's rate (serious: 30, critical: 15),
// as Apple asks. One preview layer shows your picture, in the newest self view on screen: a second
// preview layer on the same session got no picture, so a call screen that drew your tile again (the
// panel opening) left it blank for good.
//
// 1.0.20: the background effect (@ciranda/backdrop-react-native's BackdropEffect, Vision + Core
// Image). While one is picked, every frame goes through it before it is packed, and only what it
// drew is packed (header byte 10 = 1); a frame it refused is never packed, raw or not (fail closed),
// a raw frame packed before a pick is dropped at take(), and the self views show the processed
// frames (BackdropPreviewLayer) instead of the capture preview, at up to 30 a second
import AVFoundation
import Accelerate
import CirandaBackdrop
import UIKit

final class CapyCamera: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
  static let shared = CapyCamera()
  // Where JavaScript's startCamera and flipCamera run (each waits on `queue`): never `queue` itself
  static let calls = DispatchQueue(label: "capy.media.camera.calls", qos: .userInitiated)

  let session = AVCaptureSession()
  private let queue = DispatchQueue(label: "capy.media.camera")
  private let output = AVCaptureVideoDataOutput()
  private let photoOutput = AVCapturePhotoOutput()
  private var input: AVCaptureDeviceInput?
  private(set) var facing = "front"
  private(set) var running = false
  private var width = 360
  private var height = 640
  private var fps = 15
  private var lastAt: CFTimeInterval = 0
  private var configured = false

  // What it did, for the call's log (cameraStats): never a picture, only counts and states, behind
  // their own lock (JavaScript reads them while the camera's queue may be busy starting or stopping)
  private let statsLock = NSLock()
  private var captured = 0 // frames the sensor gave since start
  private var packedCount = 0 // frames packed for JavaScript since start
  private var startedAt: CFTimeInterval = 0
  private var firstFrameMs: Int?
  private var sensorAt: CFTimeInterval = 0
  private var cadence: Double = 0 // seconds between the sensor's frames, smoothed
  private var interrupted: String?
  private var lastError: String?
  private var pressure: String?
  private var pressureWatch: NSKeyValueObservation?
  private var observers: [NSObjectProtocol] = []

  private func noting(_ change: () -> Void) {
    statsLock.lock()
    change()
    statsLock.unlock()
  }

  private let frameLock = NSLock()
  private var latest: Data?
  private var latestRaw: Int? // the effect's generation a raw `latest` was packed under (nil: processed)
  private var notified = false
  private var selfAt: CFTimeInterval = 0 // when the self view last got a processed frame
  private let shownLock = NSLock()
  private var _selfShown = false // a self view is on screen (read on the camera's queue)
  private var selfShown: Bool {
    get {
      shownLock.lock()
      defer { shownLock.unlock() }
      return _selfShown
    }
    set {
      shownLock.lock()
      _selfShown = newValue
      shownLock.unlock()
    }
  }
  private var effectWatch: Int?
  private var effectShown = false // the self view shows `processed` (main thread)
  private var photoDelegates: [Int64: PhotoDelegate] = [:]

  var onFrame: (() -> Void)?

  // Whether JavaScript takes the frames (a call's camera, a video message): while it doesn't, none
  // is scaled, packed or told (set from any thread; read on the camera's queue)
  private let wantLock = NSLock()
  private var _wantFrames = false
  var wantFrames: Bool {
    get {
      wantLock.lock()
      defer { wantLock.unlock() }
      return _wantFrames
    }
    set {
      wantLock.lock()
      _wantFrames = newValue
      wantLock.unlock()
    }
  }

  // width/height: the longest the frames may be on each side (they keep the camera's shape)
  // On the camera's queue, as everything the frames read (captureOutput and pack run there)
  func start(facing: String, width: Int, height: Int, fps: Int) throws {
    try queue.sync {
      self.width = max(16, width)
      self.height = max(16, height)
      self.fps = max(1, min(30, fps))
      if !configured { try configure() }
      if !running || facing != self.facing || input == nil { try use(facing) }
      noting {
        captured = 0
        packedCount = 0
        firstFrameMs = nil
        startedAt = CACurrentMediaTime()
        lastError = nil
      }
      if !session.isRunning { session.startRunning() }
      running = true
      showPreviews()
    }
  }

  // How many frames a second go to JavaScript at most, while the camera runs (the sensor keeps its
  // own rate: only fewer of its frames are packed)
  func setFrameRate(_ next: Int) {
    queue.async { self.fps = max(1, min(30, next)) }
  }

  func stats() -> [String: Any] {
    statsLock.lock()
    defer { statsLock.unlock() }
    return [
      "running": session.isRunning,
      "captured": captured,
      "packed": packedCount,
      "sensorFps": cadence > 0 ? 1 / cadence : 0,
      "firstFrameMs": firstFrameMs as Any,
      "interrupted": interrupted as Any,
      "error": lastError as Any,
      "pressure": pressure as Any
    ]
  }

  // MARK: your own picture

  // One preview layer for the session, joined to it here on the camera's queue once it runs (a
  // preview layer made with the session on the main thread waited there for the session's
  // configuration and startRunning, which froze the screen each time a camera opened; Apple: don't
  // mutate a session from more than one thread, and keep startRunning off the main queue). The self
  // views take turns showing it (CapySelfView): the newest one on screen has it
  let preview: AVCaptureVideoPreviewLayer = {
    let layer = AVCaptureVideoPreviewLayer()
    layer.videoGravity = .resizeAspectFill
    return layer
  }()
  private var previewJoined = false

  // Your picture with the effect drawn: the self view's layer while an effect is on (1.0.20)
  let processed = BackdropPreviewLayer()

  // The self views on screen, oldest first (main thread only)
  private var selfViews: [Weak] = []

  private final class Weak {
    weak var view: CapySelfView?
    init(_ view: CapySelfView) { self.view = view }
  }

  // A self view came on screen: it shows your picture now
  func show(in view: CapySelfView) {
    watchEffect()
    selfViews.removeAll { $0.view == nil || $0.view === view }
    selfViews.append(Weak(view))
    selfShown = true
    effectShown = BackdropEffect.shared.isOn
    view.adopt(effectShown ? processed : preview)
    queue.async { if self.session.isRunning { self.showPreviews() } }
  }

  // A self view left the screen: the one before it, still on screen, shows your picture again
  func hide(from view: CapySelfView) {
    selfViews.removeAll { $0.view == nil || $0.view === view }
    selfShown = !selfViews.isEmpty
    let layer: CALayer = effectShown ? processed : preview
    guard layer.superlayer === view.layer else { return }
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    layer.removeFromSuperlayer()
    CATransaction.commit()
    selfViews.last?.view?.adopt(layer)
  }

  // The effect turned on or off: the newest self view swaps its layer (the processed frames while
  // one is on, never the capture preview, so the raw camera doesn't show as if it went out)
  private func watchEffect() {
    if effectWatch != nil { return }
    effectWatch = BackdropEffect.shared.observe { [weak self] status in
      let on = (status["mode"] as? String ?? "off") != "off"
      DispatchQueue.main.async { self?.effectChanged(on) }
    }
  }

  private func effectChanged(_ on: Bool) {
    if on == effectShown { return }
    effectShown = on
    guard let view = selfViews.last?.view else { return }
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    (on ? preview as CALayer : processed).removeFromSuperlayer()
    CATransaction.commit()
    if on { processed.flushAndRemoveImage() }
    view.adopt(on ? processed : preview)
  }

  private func showPreviews() {
    if previewJoined && preview.session === session { return }
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    preview.session = session
    CATransaction.commit()
    previewJoined = true
  }

  // Returns at once: stopRunning blocks for a while, on the camera's queue (in order with a start)
  func stop() {
    queue.async {
      if self.session.isRunning { self.session.stopRunning() }
      self.running = false
    }
    frameLock.lock()
    latest = nil
    latestRaw = nil
    notified = false
    frameLock.unlock()
  }

  func flip() throws -> String {
    let next = facing == "front" ? "back" : "front"
    try queue.sync { try use(next) }
    return facing
  }

  private func configure() throws {
    session.beginConfiguration()
    defer { session.commitConfiguration() }
    if session.canSetSessionPreset(.hd1280x720) { session.sessionPreset = .hd1280x720 }
    output.alwaysDiscardsLateVideoFrames = true
    output.videoSettings = [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange
    ]
    output.setSampleBufferDelegate(self, queue: queue)
    if session.canAddOutput(output) { session.addOutput(output) }
    if session.canAddOutput(photoOutput) { session.addOutput(photoOutput) }
    watchSession()
    configured = true
  }

  // What the system does to the session, for the call's log; a session a runtime error stopped
  // (the media services reset, say) is started again while someone holds the camera
  private func watchSession() {
    let center = NotificationCenter.default
    observers.append(
      center.addObserver(
        forName: AVCaptureSession.wasInterruptedNotification, object: session, queue: nil
      ) { [weak self] note in
        let raw = (note.userInfo?[AVCaptureSessionInterruptionReasonKey] as? NSNumber)?.intValue
        let reason = raw.flatMap { AVCaptureSession.InterruptionReason(rawValue: $0) }
        self?.noting { self?.interrupted = Self.name(of: reason) }
      })
    observers.append(
      center.addObserver(
        forName: AVCaptureSession.interruptionEndedNotification, object: session, queue: nil
      ) { [weak self] _ in
        self?.noting { self?.interrupted = nil }
      })
    observers.append(
      center.addObserver(
        forName: AVCaptureSession.runtimeErrorNotification, object: session, queue: nil
      ) { [weak self] note in
        let error = note.userInfo?[AVCaptureSessionErrorKey] as? NSError
        self?.noting { self?.lastError = error.map { "\($0.domain) \($0.code)" } ?? "unknown" }
        self?.queue.async {
          guard let self = self else { return }
          if self.running && !self.session.isRunning { self.session.startRunning() }
        }
      })
  }

  private static func name(of reason: AVCaptureSession.InterruptionReason?) -> String {
    switch reason {
    case .videoDeviceNotAvailableInBackground: return "background"
    case .audioDeviceInUseByAnotherClient: return "audio-in-use"
    case .videoDeviceInUseByAnotherClient: return "camera-in-use"
    case .videoDeviceNotAvailableWithMultipleForegroundApps: return "multiple-apps"
    case .videoDeviceNotAvailableDueToSystemPressure: return "system-pressure"
    default: return "other"
    }
  }

  private func use(_ wanted: String) throws {
    let position: AVCaptureDevice.Position = wanted == "back" ? .back : .front
    guard
      let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: position)
        ?? AVCaptureDevice.default(for: .video)
    else { throw NSError(domain: "CapyMedia", code: 1, userInfo: [NSLocalizedDescriptionKey: "No camera"]) }
    let next = try AVCaptureDeviceInput(device: device)
    session.beginConfiguration()
    if let old = input { session.removeInput(old) }
    if session.canAddInput(next) {
      session.addInput(next)
      input = next
    } else if let old = input {
      session.addInput(old)
    }
    for connection in [output.connection(with: .video), photoOutput.connection(with: .video)] {
      guard let connection = connection else { continue }
      if #available(iOS 17.0, *) {
        if connection.isVideoRotationAngleSupported(90) { connection.videoRotationAngle = 90 }
      } else if connection.isVideoOrientationSupported {
        connection.videoOrientation = .portrait
      }
      if connection.isVideoMirroringSupported {
        connection.automaticallyAdjustsVideoMirroring = false
        connection.isVideoMirrored = false
      }
    }
    session.commitConfiguration()
    facing = position == .back ? "back" : "front"
    processed.mirrored = facing == "front"
    sensorRate(device)
    pressureWatch = device.observe(\.systemPressureState, options: [.new]) { [weak self] device, _ in
      self?.queue.async { self?.sensorRate(device) }
    }
  }

  // The sensor at the best rate its format has: 60 where it has it, else up to 30; lower while the
  // phone is hot (serious: 30, critical: 15), as Apple asks. Setting a rate the format doesn't have
  // throws, so only one it has is set
  private func sensorRate(_ device: AVCaptureDevice) {
    let level = device.systemPressureState.level
    noting { pressure = level.rawValue }
    let best = device.activeFormat.videoSupportedFrameRateRanges.map { $0.maxFrameRate }.max() ?? 30
    var rate = best >= 60 ? 60.0 : min(30.0, best)
    if level == .serious { rate = min(rate, 30) }
    if level == .critical || level == .shutdown { rate = min(rate, 15) }
    let supported = device.activeFormat.videoSupportedFrameRateRanges.contains {
      $0.minFrameRate <= rate && rate <= $0.maxFrameRate
    }
    guard supported, (try? device.lockForConfiguration()) != nil else { return }
    device.activeVideoMinFrameDuration = CMTime(value: 1, timescale: CMTimeScale(rate))
    device.unlockForConfiguration()
  }

  // MARK: frames

  func captureOutput(
    _ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer,
    from connection: AVCaptureConnection
  ) {
    let now = CACurrentMediaTime()
    noting {
      captured += 1
      if firstFrameMs == nil { firstFrameMs = Int((now - startedAt) * 1000) }
      let gap = now - sensorAt
      if sensorAt > 0 && gap > 0 && gap < 0.25 {
        cadence = cadence > 0 ? cadence * 0.9 + gap * 0.1 : gap
      }
      sensorAt = now
    }
    let effect = BackdropEffect.shared
    let generation = effect.generation
    if effect.isOn {
      effectFrame(sampleBuffer, now)
      return
    }
    // nobody takes frames (a preview alone: the lobby, the composer before recording): none packed
    if !wantFrames { return }
    // at most `fps` a second, evenly: of a 60 fps sensor every third frame for 20, of 30 every
    // second for 15 (the 0.9 lets through a frame that comes a hair early)
    if now - lastAt < 1.0 / Double(fps) * 0.9 { return }
    lastAt = now
    guard let buffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
    guard let packed = pack(buffer) else { return }
    deliver(packed, raw: generation)
  }

  // A frame with the background effect on (1.0.20): drawn by the engine when the call takes one or a
  // self view shows one, at most 30 a second for the self view; refused frames go nowhere
  private func effectFrame(_ sampleBuffer: CMSampleBuffer, _ now: CFTimeInterval) {
    let forCall = wantFrames && now - lastAt >= 1.0 / Double(fps) * 0.9
    let forSelf = selfShown && now - selfAt >= 1.0 / 30 * 0.9
    if !forCall && !forSelf { return }
    guard let buffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
    guard case .processed(let drawn) = BackdropEffect.shared.process(buffer, maxWidth: width, maxHeight: height) else {
      return
    }
    if forSelf {
      selfAt = now
      processed.show(drawn)
    }
    if forCall {
      lastAt = now
      guard let packed = pack(drawn, processed: true) else { return }
      deliver(packed, raw: nil)
    }
  }

  // raw: the effect's generation a raw frame was packed under; nil for a processed one
  private func deliver(_ packed: Data, raw: Int?) {
    noting { packedCount += 1 }
    frameLock.lock()
    latest = packed
    latestRaw = raw
    let notify = !notified
    notified = true
    frameLock.unlock()
    if notify { onFrame?() }
  }

  // The newest frame: [u16 width][u16 height][u32 at][u8 format 1 = NV12][u8 facing 0 front,
  // 1 back][u16 0][u32 0], then Y (width x height) and interleaved CbCr (width x height / 2)
  func take() -> Data? {
    frameLock.lock()
    defer { frameLock.unlock() }
    notified = false
    let frame = latest
    let raw = latestRaw
    latest = nil
    latestRaw = nil
    // a raw frame packed before an effect was picked never goes (1.0.20, fail closed)
    if let generation = raw, !BackdropEffect.shared.rawAllowed(since: generation) { return nil }
    return frame
  }

  // processed: the background effect drew this frame (header byte 10 = 1, which the call checks)
  private func pack(_ buffer: CVPixelBuffer, processed: Bool = false) -> Data? {
    CVPixelBufferLockBaseAddress(buffer, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
    let sourceWidth = CVPixelBufferGetWidthOfPlane(buffer, 0)
    let sourceHeight = CVPixelBufferGetHeightOfPlane(buffer, 0)
    let scale = min(1, min(Double(width) / Double(sourceWidth), Double(height) / Double(sourceHeight)))
    let w = max(2, Int((Double(sourceWidth) * scale / 2).rounded()) * 2)
    let h = max(2, Int((Double(sourceHeight) * scale / 2).rounded()) * 2)
    guard
      let yBase = CVPixelBufferGetBaseAddressOfPlane(buffer, 0),
      let uvBase = CVPixelBufferGetBaseAddressOfPlane(buffer, 1)
    else { return nil }
    var data = Data(count: 16 + w * h + w * h / 2)
    let ok: Bool = data.withUnsafeMutableBytes { raw -> Bool in
      guard let base = raw.baseAddress else { return false }
      let header = base.assumingMemoryBound(to: UInt8.self)
      header.initialize(repeating: 0, count: 16)
      put16(header, 0, UInt16(w))
      put16(header, 2, UInt16(h))
      let at = UInt32(truncatingIfNeeded: Int64(Date().timeIntervalSince1970 * 1000))
      put32(header, 4, at)
      header[8] = 1
      header[9] = facing == "back" ? 1 : 0
      header[10] = processed ? 1 : 0
      var ySource = vImage_Buffer(
        data: yBase, height: vImagePixelCount(sourceHeight), width: vImagePixelCount(sourceWidth),
        rowBytes: CVPixelBufferGetBytesPerRowOfPlane(buffer, 0))
      var yTarget = vImage_Buffer(
        data: base + 16, height: vImagePixelCount(h), width: vImagePixelCount(w), rowBytes: w)
      var uvSource = vImage_Buffer(
        data: uvBase, height: vImagePixelCount(sourceHeight / 2),
        width: vImagePixelCount(sourceWidth / 2),
        rowBytes: CVPixelBufferGetBytesPerRowOfPlane(buffer, 1))
      var uvTarget = vImage_Buffer(
        data: base + 16 + w * h, height: vImagePixelCount(h / 2), width: vImagePixelCount(w / 2),
        rowBytes: w)
      if w == sourceWidth && h == sourceHeight {
        return vImageCopyBuffer(&ySource, &yTarget, 1, vImage_Flags(kvImageNoFlags)) == kvImageNoError
          && vImageCopyBuffer(&uvSource, &uvTarget, 2, vImage_Flags(kvImageNoFlags)) == kvImageNoError
      }
      return vImageScale_Planar8(&ySource, &yTarget, nil, vImage_Flags(kvImageNoFlags)) == kvImageNoError
        && vImageScale_CbCr8(&uvSource, &uvTarget, nil, vImage_Flags(kvImageNoFlags)) == kvImageNoError
    }
    return ok ? data : nil
  }

  // MARK: photos

  func takePhoto(_ done: @escaping (Result<[String: Any], Error>) -> Void) {
    queue.async {
      guard self.session.isRunning else {
        done(.failure(NSError(domain: "CapyMedia", code: 2, userInfo: [NSLocalizedDescriptionKey: "The camera is off"])))
        return
      }
      let settings = AVCapturePhotoSettings(format: [AVVideoCodecKey: AVVideoCodecType.jpeg])
      if #available(iOS 16.0, *) {
        if let largest = self.input?.device.activeFormat.supportedMaxPhotoDimensions.last {
          self.photoOutput.maxPhotoDimensions = largest
          settings.maxPhotoDimensions = largest
        }
      }
      let delegate = PhotoDelegate { [weak self] result in
        self?.queue.async { self?.photoDelegates.removeValue(forKey: settings.uniqueID) }
        done(result)
      }
      self.photoDelegates[settings.uniqueID] = delegate
      self.photoOutput.capturePhoto(with: settings, delegate: delegate)
    }
  }
}

private final class PhotoDelegate: NSObject, AVCapturePhotoCaptureDelegate {
  let done: (Result<[String: Any], Error>) -> Void
  init(_ done: @escaping (Result<[String: Any], Error>) -> Void) { self.done = done }

  func photoOutput(
    _ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?
  ) {
    if let error = error {
      done(.failure(error))
      return
    }
    guard let data = photo.fileDataRepresentation() else {
      done(.failure(NSError(domain: "CapyMedia", code: 3, userInfo: [NSLocalizedDescriptionKey: "No photo"])))
      return
    }
    let url = FileManager.default.temporaryDirectory
      .appendingPathComponent("capy-photo-\(UUID().uuidString).jpg")
    do {
      try data.write(to: url, options: .atomic)
      let image = UIImage(data: data)
      let width = Int((image?.size.width ?? 0) * (image?.scale ?? 1))
      let height = Int((image?.size.height ?? 0) * (image?.scale ?? 1))
      done(.success(["uri": url.absoluteString, "width": width, "height": height]))
    } catch {
      done(.failure(error))
    }
  }
}

func put16(_ p: UnsafeMutablePointer<UInt8>, _ at: Int, _ v: UInt16) {
  p[at] = UInt8(v & 0xff)
  p[at + 1] = UInt8(v >> 8)
}

func put32(_ p: UnsafeMutablePointer<UInt8>, _ at: Int, _ v: UInt32) {
  p[at] = UInt8(v & 0xff)
  p[at + 1] = UInt8((v >> 8) & 0xff)
  p[at + 2] = UInt8((v >> 16) & 0xff)
  p[at + 3] = UInt8(v >> 24)
}
