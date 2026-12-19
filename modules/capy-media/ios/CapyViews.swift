// The module's views: someone's picture (frames JavaScript hands over, NV12 from the codec
// worklet, drawn by an AVSampleBufferDisplayLayer), your own camera (the capture session's one
// preview layer, mirrored for the front camera as the system does), and a video message playing from a file
// (AVPlayerLayer). Apple's docs: AVSampleBufferDisplayLayer, AVCaptureVideoPreviewLayer, AVPlayer.
import AVFoundation
import ExpoModulesCore
import UIKit

// The pictures by stream ("<identity key>|camera" or "|screen"), and the views showing each
final class CapyFrames {
  static let shared = CapyFrames()
  private let lock = NSLock()
  private var views: [String: NSHashTable<CapyVideoView>] = [:]
  private var pools: [String: (CVPixelBufferPool, Int, Int)] = [:]
  private var last: [String: CMSampleBuffer] = [:]

  func add(_ view: CapyVideoView, _ key: String) {
    lock.lock()
    let table = views[key] ?? NSHashTable<CapyVideoView>.weakObjects()
    table.add(view)
    views[key] = table
    let frame = last[key]
    lock.unlock()
    if let frame = frame { view.show(frame) }
  }

  func remove(_ view: CapyVideoView, _ key: String) {
    lock.lock()
    views[key]?.remove(view)
    lock.unlock()
  }

  func clear(_ key: String) {
    lock.lock()
    last.removeValue(forKey: key)
    pools.removeValue(forKey: key)
    let targets = views[key]?.allObjects ?? []
    lock.unlock()
    DispatchQueue.main.async { for view in targets { view.flush() } }
  }

  // Every stream's picture goes (a new JavaScript runtime shows none of them)
  func reset() {
    lock.lock()
    let keys = Array(Set(last.keys).union(pools.keys))
    lock.unlock()
    for key in keys { clear(key) }
  }

  // An NV12 frame: Y (width x height) then CbCr (width x height / 2)
  func push(_ key: String, _ width: Int, _ height: Int, _ bytes: UnsafeRawBufferPointer) {
    if width < 2 || height < 2 || bytes.count < width * height * 3 / 2 { return }
    guard let buffer = pixelBuffer(key, width, height) else { return }
    CVPixelBufferLockBaseAddress(buffer, [])
    if let base = bytes.baseAddress {
      copyPlane(buffer, 0, base, width, height)
      copyPlane(buffer, 1, base + width * height, width, height / 2)
    }
    CVPixelBufferUnlockBaseAddress(buffer, [])
    var format: CMVideoFormatDescription?
    CMVideoFormatDescriptionCreateForImageBuffer(
      allocator: nil, imageBuffer: buffer, formatDescriptionOut: &format)
    guard let description = format else { return }
    var timing = CMSampleTimingInfo(
      duration: .invalid, presentationTimeStamp: CMClockGetTime(CMClockGetHostTimeClock()),
      decodeTimeStamp: .invalid)
    var sample: CMSampleBuffer?
    CMSampleBufferCreateReadyWithImageBuffer(
      allocator: nil, imageBuffer: buffer, formatDescription: description, sampleTiming: &timing,
      sampleBufferOut: &sample)
    guard let frame = sample else { return }
    if let attachments = CMSampleBufferGetSampleAttachmentsArray(frame, createIfNecessary: true),
      CFArrayGetCount(attachments) > 0
    {
      let dict = unsafeBitCast(CFArrayGetValueAtIndex(attachments, 0), to: CFMutableDictionary.self)
      CFDictionarySetValue(
        dict, Unmanaged.passUnretained(kCMSampleAttachmentKey_DisplayImmediately).toOpaque(),
        Unmanaged.passUnretained(kCFBooleanTrue).toOpaque())
    }
    lock.lock()
    last[key] = frame
    let targets = views[key]?.allObjects ?? []
    lock.unlock()
    if targets.isEmpty { return }
    DispatchQueue.main.async { for view in targets { view.show(frame) } }
  }

  private func pixelBuffer(_ key: String, _ width: Int, _ height: Int) -> CVPixelBuffer? {
    lock.lock()
    var entry = pools[key]
    if entry == nil || entry!.1 != width || entry!.2 != height {
      var pool: CVPixelBufferPool?
      let attributes: [String: Any] = [
        kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange,
        kCVPixelBufferWidthKey as String: width,
        kCVPixelBufferHeightKey as String: height,
        kCVPixelBufferIOSurfacePropertiesKey as String: [:]
      ]
      CVPixelBufferPoolCreate(nil, nil, attributes as CFDictionary, &pool)
      if let made = pool {
        entry = (made, width, height)
        pools[key] = entry
      }
    }
    lock.unlock()
    guard let pool = entry?.0 else { return nil }
    var buffer: CVPixelBuffer?
    CVPixelBufferPoolCreatePixelBuffer(nil, pool, &buffer)
    return buffer
  }

  private func copyPlane(
    _ buffer: CVPixelBuffer, _ plane: Int, _ source: UnsafeRawPointer, _ width: Int, _ rows: Int
  ) {
    guard let target = CVPixelBufferGetBaseAddressOfPlane(buffer, plane) else { return }
    let stride = CVPixelBufferGetBytesPerRowOfPlane(buffer, plane)
    for row in 0..<rows {
      memcpy(target + row * stride, source + row * width, width)
    }
  }
}

final class CapyVideoView: ExpoView {
  private let display = AVSampleBufferDisplayLayer()
  private var key: String?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    display.videoGravity = .resizeAspectFill
    layer.addSublayer(display)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    display.frame = bounds
    CATransaction.commit()
  }

  func setStream(_ next: String?) {
    if next == key { return }
    if let old = key { CapyFrames.shared.remove(self, old) }
    flush()
    key = next
    if let added = next { CapyFrames.shared.add(self, added) }
  }

  func setFit(_ fit: String?) {
    display.videoGravity = fit == "contain" ? .resizeAspect : .resizeAspectFill
  }

  func setMirror(_ mirror: Bool) {
    display.setAffineTransform(mirror ? CGAffineTransform(scaleX: -1, y: 1) : .identity)
  }

  func show(_ frame: CMSampleBuffer) {
    if display.status == .failed { display.flush() }
    display.enqueue(frame)
  }

  func flush() {
    display.flushAndRemoveImage()
  }

  override func removeFromSuperview() {
    if let old = key { CapyFrames.shared.remove(self, old) }
    super.removeFromSuperview()
  }
}

final class CapySelfView: ExpoView {
  // Your camera's one preview layer (CapyCamera.preview) is shown by the newest self view on screen:
  // each view takes it when it comes into a window and gives it back to the one before when it
  // leaves. 0.0.3 made a preview layer per view, and the call's stage draws your tile again when
  // its panel opens or closes: the new view's layer, a second one on the same session, got no
  // picture, and the tile stayed blank from then on (0.0.4 item 7)
  private var fit = "cover"

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil {
      CapyCamera.shared.show(in: self)
    } else {
      CapyCamera.shared.hide(from: self)
    }
  }

  // Called by CapyCamera on the main thread: the preview layer (or, with a background effect on,
  // the processed frames' layer, 1.0.20) is this view's now
  func adopt(_ shown: CALayer) {
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    if shown.superlayer !== layer { layer.insertSublayer(shown, at: 0) }
    shown.frame = bounds
    Self.gravity(shown, fit)
    CATransaction.commit()
  }

  private static func gravity(_ shown: CALayer, _ fit: String) {
    let gravity: AVLayerVideoGravity = fit == "contain" ? .resizeAspect : .resizeAspectFill
    if let preview = shown as? AVCaptureVideoPreviewLayer { preview.videoGravity = gravity }
    if let display = shown as? AVSampleBufferDisplayLayer { display.videoGravity = gravity }
  }

  private var shownLayers: [CALayer] { [CapyCamera.shared.preview, CapyCamera.shared.processed] }

  override func layoutSubviews() {
    super.layoutSubviews()
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    for shown in shownLayers where shown.superlayer === layer { shown.frame = bounds }
    CATransaction.commit()
  }

  func setFit(_ next: String?) {
    fit = next == "contain" ? "contain" : "cover"
    for shown in shownLayers where shown.superlayer === layer { Self.gravity(shown, fit) }
  }
}

final class CapyClipView: ExpoView {
  let onEnded = EventDispatcher()
  let onSize = EventDispatcher()
  let onClipError = EventDispatcher()
  private let player = AVPlayer()
  private let playerLayer = AVPlayerLayer()
  private var path: String?
  private var wantPlaying = false
  private var observers: [NSObjectProtocol] = []
  private var status: NSKeyValueObservation?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    playerLayer.player = player
    playerLayer.videoGravity = .resizeAspectFill
    layer.addSublayer(playerLayer)
    observers.append(
      NotificationCenter.default.addObserver(
        forName: .AVPlayerItemDidPlayToEndTime, object: nil, queue: .main
      ) { [weak self] note in
        guard let self = self, (note.object as? AVPlayerItem) === self.player.currentItem else { return }
        self.player.seek(to: .zero)
        self.wantPlaying = false
        self.onEnded([:])
      })
  }

  deinit {
    for observer in observers { NotificationCenter.default.removeObserver(observer) }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    playerLayer.frame = bounds
    CATransaction.commit()
  }

  func setPath(_ next: String?) {
    if next == path { return }
    path = next
    status = nil
    guard let file = next, !file.isEmpty else {
      player.replaceCurrentItem(with: nil)
      return
    }
    let url = file.hasPrefix("file://") ? URL(string: file)! : URL(fileURLWithPath: file)
    let item = AVPlayerItem(url: url)
    status = item.observe(\.status, options: [.new]) { [weak self] item, _ in
      DispatchQueue.main.async {
        guard let self = self else { return }
        if item.status == .readyToPlay {
          if let track = item.asset.tracks(withMediaType: .video).first {
            let size = track.naturalSize.applying(track.preferredTransform)
            self.onSize(["width": abs(size.width), "height": abs(size.height)])
          }
          if self.wantPlaying { self.player.play() }
        } else if item.status == .failed {
          self.onClipError(["message": item.error?.localizedDescription ?? "Can't play"])
        }
      }
    }
    player.replaceCurrentItem(with: item)
  }

  func setPlaying(_ playing: Bool) {
    wantPlaying = playing
    if playing {
      CapyPlayers.shared.playbackSession()
      player.play()
    } else {
      player.pause()
    }
  }

  func setFit(_ fit: String?) {
    playerLayer.videoGravity = fit == "contain" ? .resizeAspect : .resizeAspectFill
  }
}
