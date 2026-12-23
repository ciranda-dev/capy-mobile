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
  // CallKit activates and deactivates the session of a call it was told of (CapyCallKit)
  private var callKit = false
  private var activeByCallKit = false
  private var waiting = false
  private var waitingRoute: String?
  private var ownSession = false
  private var waits = 0
  private var keepAlive = true
  private var backgrounded = false
  private var observers: [NSObjectProtocol] = []

  private let capturedLock = NSLock()
  private var captured = Data()
  private var notified = false
  private var pending = [Float]()
  private var denoiseWanted = false
  private var denoiser: CapyDenoise?
  private var denoiseSlow = false
  private var generation = 0
  private let modelLock = NSLock()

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
      if capture && !tapped && !waiting { try restart() }
      makeDenoiser()
      return
    }
    try CapyAudio.session()
    if callKit && !activeByCallKit {
      waiting = true
      waits += 1
      let wait = waits
      // a CallKit that never activates the session (a refused call, the simulator) leaves it to Capy
      queue.asyncAfter(deadline: .now() + 2) {
        guard self.waiting, self.waits == wait else { return }
        NSLog("capy-media: CallKit did not activate the audio session")
        self.wake(activating: true)
      }
    } else {
      if !callKit {
        try AVAudioSession.sharedInstance().setActive(true)
        ownSession = true
      }
      try build()
    }
    observe()
    running = true
    makeDenoiser()
    report()
  }

  func stop() {
    dispatchPrecondition(condition: .onQueue(queue))
    if !running { return }
    running = false
    waiting = false
    waitingRoute = nil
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
    let old = denoiser
    denoiser = nil
    denoiseSlow = false
    generation += 1
    capturedLock.unlock()
    withExtendedLifetime(old) {}
    if ownSession {
      ownSession = false
      try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
    }
  }

  static func session() throws {
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playAndRecord, mode: .voiceChat, options: [.allowBluetoothHFP])
    try? session.setPreferredSampleRate(CapyAudio.rate)
    try? session.setPreferredIOBufferDuration(0.01)
  }

  static func configure() {
    do { try session() } catch {
      NSLog("capy-media: no call audio session: \(error.localizedDescription)")
    }
  }

  func setCallKit(_ on: Bool) {
    queue.async {
      self.callKit = on
      if on { return }
      self.activeByCallKit = false
      if self.waiting { self.wake(activating: true) }
    }
  }

  func activated() {
    queue.async {
      self.activeByCallKit = true
      if self.waiting { self.wake(activating: false) }
    }
  }

  func deactivated() {
    queue.async {
      self.activeByCallKit = false
      guard self.running, self.callKit, !self.waiting else { return }
      self.teardown()
      self.waiting = true
    }
  }

  private func wake(activating: Bool) {
    waiting = false
    guard running else { return }
    do {
      if activating {
        try AVAudioSession.sharedInstance().setActive(true)
        ownSession = true
      }
      try build()
      if let route = waitingRoute { try setRoute(route) }
    } catch {
      onProblem?("mic-gone")
    }
    waitingRoute = nil
    report()
  }

  func setNoiseSuppression(_ on: Bool) {
    capturedLock.lock()
    let changed = denoiseWanted != on
    denoiseWanted = on
    // dropped outside the lock, so drain() never waits on the model's teardown
    let old = on ? nil : denoiser
    if !on { denoiser = nil }
    capturedLock.unlock()
    withExtendedLifetime(old) {}
    if changed && on { queue.async { self.makeDenoiser() } }
  }

  // loading the model takes hundreds of ms: off the audio queue and the microphone's thread
  private func makeDenoiser() {
    dispatchPrecondition(condition: .onQueue(queue))
    capturedLock.lock()
    let needed = capture && denoiseWanted && !denoiseSlow && denoiser == nil
    capturedLock.unlock()
    guard needed && running else { return }
    DispatchQueue.global(qos: .userInitiated).async {
      guard let made = CapyDenoise() else {
        if CapyDenoise.supported { self.onProblem?("noise-off") }
        return
      }
      self.queue.async {
        self.capturedLock.lock()
        if self.running && self.capture && self.denoiseWanted && self.denoiser == nil {
          self.denoiser = made
        }
        self.capturedLock.unlock()
      }
    }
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
    var frames = [[Float]]()
    while pending.count >= CapyAudio.frame {
      frames.append(Array(pending[0..<CapyAudio.frame]))
      pending.removeFirst(CapyAudio.frame)
    }
    let denoise = denoiser
    let started = generation
    capturedLock.unlock()
    if frames.isEmpty { return }
    // the model runs with the lock free, so drain() on the JavaScript thread never waits for it
    var slow = false
    if let denoise = denoise {
      // a tap that restarts can overlap the old one's last callback; the model takes one at a time
      modelLock.lock()
      for i in frames.indices where !slow {
        slow = !denoise.process(&frames[i], seconds: Double(CapyAudio.frame) / CapyAudio.rate)
      }
      modelLock.unlock()
    }
    capturedLock.lock()
    // stopped while the model ran: these frames belong to the call that ended
    if generation != started {
      capturedLock.unlock()
      return
    }
    if slow && denoiser === denoise {
      denoiser = nil
      denoiseSlow = true
    } else {
      slow = false
    }
    for frame in frames {
      var at = UInt32(truncatingIfNeeded: Int64(Date().timeIntervalSince1970 * 1000))
      withUnsafeBytes(of: &at) { captured.append(contentsOf: $0) }
      var pcm = [Int16](repeating: 0, count: CapyAudio.frame)
      for i in 0..<CapyAudio.frame {
        let value = max(-1, min(1, frame[i]))
        pcm[i] = Int16(value * 32767)
      }
      pcm.withUnsafeBytes { captured.append(contentsOf: $0) }
    }
    let most = (4 + CapyAudio.frame * 2) * 100
    if captured.count > most { captured.removeFirst(captured.count - most) }
    let notify = !notified
    notified = true
    capturedLock.unlock()
    if slow { onProblem?("noise-off") }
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
    if waiting {
      waitingRoute = route
      return
    }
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
          guard let self = self, self.running, !self.waiting else { return }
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
          guard let self = self, self.running, !self.waiting, !self.backgrounded || self.keepAlive
          else { return }
          do { try self.restart() } catch { self.onProblem?("mic-gone") }
        }
      })
    observers.append(
      center.addObserver(
        forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: nil
      ) { [weak self] _ in
        self?.queue.async {
          guard let self = self, self.running, !self.waiting else { return }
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
          if !self.keepAlive && !self.waiting { self.teardown() }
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
          if was && !self.keepAlive && !self.waiting {
            try? AVAudioSession.sharedInstance().setActive(true)
            do { try self.build() } catch { self.onProblem?("mic-gone") }
          }
        }
      })
  }
}
