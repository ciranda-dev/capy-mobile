import AVFoundation
import UIKit

final class CapyAudio {
  static let shared = CapyAudio()
  static let rate = 48000.0
  static let frame = 960

  // activating a voice-chat session and starting voice processing take hundreds of ms and froze the main thread
  let queue = DispatchQueue(label: "capy.media.audio", qos: .userInitiated)

  private let engine = AVAudioEngine()
  private lazy var format = AVAudioFormat(
    commonFormat: .pcmFormatFloat32, sampleRate: CapyAudio.rate, channels: 1, interleaved: false)!
  private var source: AVAudioSourceNode?
  private var converter: AVAudioConverter?
  private var tapped = false
  private let runningLock = NSLock()
  private var _running = false
  private(set) var running: Bool {
    get {
      runningLock.lock()
      defer { runningLock.unlock() }
      return _running
    }
    set {
      runningLock.lock()
      _running = newValue
      runningLock.unlock()
    }
  }
  private var capture = false
  private var keepAlive = true
  private var backgrounded = false
  private var observers: [NSObjectProtocol] = []

  private let capturedLock = NSLock()
  private var captured = Data()
  private var notified = false
  private var pending = [Float]()

  private var peersLock = os_unfair_lock()
  private var peers: [String: CapyJitter] = [:]
  private var scratch = [Float](repeating: 0, count: 8192)

  var onCaptured: (() -> Void)?
  var onRoute: ((String, [String]) -> Void)?
  var onProblem: ((String) -> Void)?

  func start(capture: Bool) throws {
    dispatchPrecondition(condition: .onQueue(queue))
    self.capture = capture
    if running {
      if capture && !tapped { try restart() }
      return
    }
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.allowBluetoothHFP])
    try? session.setPreferredSampleRate(CapyAudio.rate)
    try? session.setPreferredIOBufferDuration(0.01)
    try session.setActive(true)
    observe()
    try build()
    running = true
    report()
  }

  func stop() {
    dispatchPrecondition(condition: .onQueue(queue))
    if !running { return }
    running = false
    teardown()
    for observer in observers { NotificationCenter.default.removeObserver(observer) }
    observers.removeAll()
    os_unfair_lock_lock(&peersLock)
    peers.removeAll()
    os_unfair_lock_unlock(&peersLock)
    capturedLock.lock()
    captured.removeAll()
    pending.removeAll()
    notified = false
    capturedLock.unlock()
    try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
  }

  func setKeepAlive(_ on: Bool) {
    queue.async { self.keepAlive = on }
  }

  private func build() throws {
    if capture {
      do { try engine.inputNode.setVoiceProcessingEnabled(true) } catch {
        NSLog("capy-media: no voice processing: \(error.localizedDescription)")
      }
    }
    let node = AVAudioSourceNode(format: format) { [weak self] _, _, frameCount, buffers in
      guard let self = self else { return noErr }
      let list = UnsafeMutableAudioBufferListPointer(buffers)
      guard let out = list[0].mData?.assumingMemoryBound(to: Float.self) else { return noErr }
      let count = Int(frameCount)
      out.initialize(repeating: 0, count: count)
      os_unfair_lock_lock(&self.peersLock)
      for jitter in self.peers.values { jitter.pull(into: out, count: count) }
      os_unfair_lock_unlock(&self.peersLock)
      for i in 0..<count { out[i] = max(-1, min(1, out[i])) }
      return noErr
    }
    engine.attach(node)
    engine.connect(node, to: engine.mainMixerNode, format: format)
    source = node
    if capture { try installTap() }
    engine.prepare()
    try engine.start()
  }

  private func installTap() throws {
    let input = engine.inputNode
    let inputFormat = input.outputFormat(forBus: 0)
    if inputFormat.sampleRate == 0 || inputFormat.channelCount == 0 {
      onProblem?("mic-gone")
      return
    }
    converter = AVAudioConverter(from: inputFormat, to: format)
    converter?.downmix = true
    input.installTap(onBus: 0, bufferSize: 1024, format: inputFormat) { [weak self] buffer, _ in
      self?.take(buffer)
    }
    tapped = true
  }

  private func teardown() {
    if tapped {
      engine.inputNode.removeTap(onBus: 0)
      tapped = false
    }
    engine.stop()
    if let node = source {
      engine.detach(node)
      source = nil
    }
    converter = nil
  }

  private func restart() throws {
    teardown()
    try build()
  }

  private func take(_ buffer: AVAudioPCMBuffer) {
    guard let converter = converter else { return }
    let ratio = CapyAudio.rate / buffer.format.sampleRate
    let capacity = AVAudioFrameCount(Double(buffer.frameLength) * ratio + 64)
    guard let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else { return }
    var given = false
    var error: NSError?
    converter.convert(to: out, error: &error) { _, status in
      if given {
        status.pointee = .noDataNow
        return nil
      }
      given = true
      status.pointee = .haveData
      return buffer
    }
    if error != nil { return }
    guard let samples = out.floatChannelData?[0] else { return }
    let count = Int(out.frameLength)
    capturedLock.lock()
    pending.append(contentsOf: UnsafeBufferPointer(start: samples, count: count))
    var made = false
    while pending.count >= CapyAudio.frame {
      var at = UInt32(truncatingIfNeeded: Int64(Date().timeIntervalSince1970 * 1000))
      withUnsafeBytes(of: &at) { captured.append(contentsOf: $0) }
      var pcm = [Int16](repeating: 0, count: CapyAudio.frame)
      for i in 0..<CapyAudio.frame {
        let value = max(-1, min(1, pending[i]))
        pcm[i] = Int16(value * 32767)
      }
      pcm.withUnsafeBytes { captured.append(contentsOf: $0) }
      pending.removeFirst(CapyAudio.frame)
      made = true
    }
    let most = (4 + CapyAudio.frame * 2) * 100
    if captured.count > most { captured.removeFirst(captured.count - most) }
    let notify = made && !notified
    if notify { notified = true }
    capturedLock.unlock()
    if notify { onCaptured?() }
  }

  func drain() -> Data? {
    capturedLock.lock()
    defer { capturedLock.unlock() }
    notified = false
    if captured.isEmpty { return nil }
    let data = captured
    captured = Data()
    return data
  }

  func play(_ key: String, _ pcm: UnsafeRawBufferPointer) {
    let count = pcm.count / 2
    if count == 0 { return }
    var floats = [Float](repeating: 0, count: count)
    let ints = pcm.bindMemory(to: Int16.self)
    for i in 0..<count { floats[i] = Float(ints[i]) / 32768 }
    os_unfair_lock_lock(&peersLock)
    let jitter: CapyJitter
    if let found = peers[key] {
      jitter = found
    } else {
      jitter = CapyJitter()
      peers[key] = jitter
    }
    floats.withUnsafeBufferPointer { jitter.push($0) }
    os_unfair_lock_unlock(&peersLock)
  }

  func forget(_ key: String) {
    os_unfair_lock_lock(&peersLock)
    peers.removeValue(forKey: key)
    os_unfair_lock_unlock(&peersLock)
  }

  func routeState() -> (String, [String]) {
    let session = AVAudioSession.sharedInstance()
    var routes: [String] = []
    if UIDevice.current.userInterfaceIdiom == .phone { routes.append("earpiece") }
    routes.append("speaker")
    let inputs = session.availableInputs ?? []
    let outputs = session.currentRoute.outputs.map { $0.portType }
    let wired = inputs.contains { $0.portType == .headsetMic }
      || outputs.contains(.headphones) || outputs.contains(.usbAudio)
    let bluetooth = inputs.contains { $0.portType == .bluetoothHFP }
      || outputs.contains(.bluetoothA2DP) || outputs.contains(.bluetoothLE)
      || outputs.contains(.bluetoothHFP)
    if wired {
      routes.removeAll { $0 == "earpiece" }
      routes.append("wired")
    }
    if bluetooth { routes.append("bluetooth") }
    var current = "speaker"
    switch outputs.first {
    case .some(.builtInReceiver): current = "earpiece"
    case .some(.builtInSpeaker): current = "speaker"
    case .some(.bluetoothHFP), .some(.bluetoothA2DP), .some(.bluetoothLE), .some(.carAudio):
      current = "bluetooth"
    case .some(.headphones), .some(.usbAudio): current = "wired"
    default: current = "speaker"
    }
    return (current, routes)
  }

  func setRoute(_ route: String) throws {
    dispatchPrecondition(condition: .onQueue(queue))
    let session = AVAudioSession.sharedInstance()
    let inputs = session.availableInputs ?? []
    switch route {
    case "speaker":
      try session.overrideOutputAudioPort(.speaker)
    case "bluetooth":
      try session.overrideOutputAudioPort(.none)
      if let port = inputs.first(where: { $0.portType == .bluetoothHFP }) {
        try session.setPreferredInput(port)
      }
    case "wired":
      try session.overrideOutputAudioPort(.none)
      if let port = inputs.first(where: { $0.portType == .headsetMic || $0.portType == .usbAudio }) {
        try session.setPreferredInput(port)
      }
    default:
      try session.overrideOutputAudioPort(.none)
      if let port = inputs.first(where: { $0.portType == .builtInMic }) {
        try session.setPreferredInput(port)
      }
    }
    report()
  }

  private func report() {
    let (route, routes) = routeState()
    onRoute?(route, routes)
  }

  private func observe() {
    let center = NotificationCenter.default
    observers.append(
      center.addObserver(
        forName: AVAudioSession.routeChangeNotification, object: nil, queue: nil
      ) { [weak self] _ in self?.queue.async { self?.report() } })
    observers.append(
      center.addObserver(
        forName: AVAudioSession.interruptionNotification, object: nil, queue: nil
      ) { [weak self] note in
        let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt
        self?.queue.async {
          guard let self = self, self.running else { return }
          if raw == AVAudioSession.InterruptionType.ended.rawValue {
            try? AVAudioSession.sharedInstance().setActive(true)
            do { try self.restart() } catch { self.onProblem?("mic-gone") }
          }
        }
      })
    observers.append(
      center.addObserver(
        forName: .AVAudioEngineConfigurationChange, object: engine, queue: nil
      ) { [weak self] _ in
        self?.queue.async {
          guard let self = self, self.running, !self.backgrounded || self.keepAlive else { return }
          do { try self.restart() } catch { self.onProblem?("mic-gone") }
        }
      })
    observers.append(
      center.addObserver(
        forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: nil
      ) { [weak self] _ in
        self?.queue.async {
          guard let self = self, self.running else { return }
          try? AVAudioSession.sharedInstance().setActive(true)
          do { try self.restart() } catch { self.onProblem?("mic-gone") }
        }
      })
    observers.append(
      center.addObserver(
        forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: nil
      ) { [weak self] _ in
        self?.queue.async {
          guard let self = self, self.running else { return }
          self.backgrounded = true
          if !self.keepAlive { self.teardown() }
        }
      })
    observers.append(
      center.addObserver(
        forName: UIApplication.willEnterForegroundNotification, object: nil, queue: nil
      ) { [weak self] _ in
        self?.queue.async {
          guard let self = self, self.running else { return }
          let was = self.backgrounded
          self.backgrounded = false
          if was && !self.keepAlive {
            try? AVAudioSession.sharedInstance().setActive(true)
            do { try self.build() } catch { self.onProblem?("mic-gone") }
          }
        }
      })
  }
}
