import AVFoundation
import Accelerate
import CirandaBackdrop
import UIKit

final class CapyCamera: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
  static let shared = CapyCamera()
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

  private let statsLock = NSLock()
  private var captured = 0
  private var packedCount = 0
  private var startedAt: CFTimeInterval = 0
  private var firstFrameMs: Int?
  private var sensorAt: CFTimeInterval = 0
  private var cadence: Double = 0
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
  private var latestRaw: Int?
  private var notified = false
  private var selfAt: CFTimeInterval = 0
  private let shownLock = NSLock()
  private var _selfShown = false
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
  private var effectShown = false
  private var photoDelegates: [Int64: PhotoDelegate] = [:]

  var onFrame: (() -> Void)?
  var onInterrupted: ((String?) -> Void)?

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

  // a preview layer made on the main thread waited for the session's startRunning and froze the screen
  let preview: AVCaptureVideoPreviewLayer = {
    let layer = AVCaptureVideoPreviewLayer()
    layer.videoGravity = .resizeAspectFill
    return layer
  }()
  private var previewJoined = false

  let processed = BackdropPreviewLayer()

  private var selfViews: [Weak] = []

  private final class Weak {
    weak var view: CapySelfView?
    init(_ view: CapySelfView) { self.view = view }
  }

  func show(in view: CapySelfView) {
    watchEffect()
    selfViews.removeAll { $0.view == nil || $0.view === view }
    selfViews.append(Weak(view))
    selfShown = true
    effectShown = BackdropEffect.shared.isOn
    view.adopt(effectShown ? processed : preview)
    queue.async { if self.session.isRunning { self.showPreviews() } }
  }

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
    // the call's camera keeps going in picture in picture (the voip background mode, iOS 18)
    if session.isMultitaskingCameraAccessSupported { session.isMultitaskingCameraAccessEnabled = true }
    if session.canAddOutput(output) { session.addOutput(output) }
    if session.canAddOutput(photoOutput) { session.addOutput(photoOutput) }
    watchSession()
    configured = true
  }

  private func watchSession() {
    let center = NotificationCenter.default
    observers.append(
      center.addObserver(
        forName: AVCaptureSession.wasInterruptedNotification, object: session, queue: nil
      ) { [weak self] note in
        let raw = (note.userInfo?[AVCaptureSessionInterruptionReasonKey] as? NSNumber)?.intValue
        let reason = raw.flatMap { AVCaptureSession.InterruptionReason(rawValue: $0) }
        self?.noting { self?.interrupted = Self.name(of: reason) }
        self?.onInterrupted?(Self.name(of: reason))
      })
    observers.append(
      center.addObserver(
        forName: AVCaptureSession.interruptionEndedNotification, object: session, queue: nil
      ) { [weak self] _ in
        self?.noting { self?.interrupted = nil }
        self?.onInterrupted?(nil)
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
    if !wantFrames { return }
    if now - lastAt < 1.0 / Double(fps) * 0.9 { return }
    lastAt = now
    guard let buffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
    guard let packed = pack(buffer) else { return }
    deliver(packed, raw: generation)
  }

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

  func take() -> Data? {
    frameLock.lock()
    defer { frameLock.unlock() }
    notified = false
    let frame = latest
    let raw = latestRaw
    latest = nil
    latestRaw = nil
    if let generation = raw, !BackdropEffect.shared.rawAllowed(since: generation) { return nil }
    return frame
  }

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
