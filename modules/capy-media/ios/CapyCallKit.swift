import AVFoundation
import CallKit
import CryptoKit

final class CapyCallKit: NSObject, CXProviderDelegate {
  static let shared = CapyCallKit()
  static let ringFor: TimeInterval = 30

  var onAction: ((String, [String: Any]) -> Void)?
  private let provider: CXProvider
  private let controller = CXCallController()
  private var call: UUID?
  private var room = ""
  private var answered = false
  private var ending: UUID?
  private var asked = Set<UUID>()
  private var answer: String?
  private var answerMuted = false
  private var connected = false
  private var wantedMute: Bool?
  private var unanswered: DispatchWorkItem?

  private override init() {
    let config = CXProviderConfiguration()
    config.supportsVideo = true
    config.maximumCallGroups = 1
    config.maximumCallsPerCallGroup = 1
    config.supportedHandleTypes = [.generic]
    config.includesCallsInRecents = true
    provider = CXProvider(configuration: config)
    super.init()
    provider.setDelegate(self, queue: nil)
  }

  // one a push rang is answered, not reported again
  func start(room: String, name: String, video: Bool, incoming: Bool) {
    if let id = call, self.room == room {
      if !answered {
        answered = true
        request(CXAnswerCallAction(call: id), failing: true) { [weak self] in self?.connect(id) }
      }
      return
    }
    drop()
    let id = UUID()
    let update = self.update(room: room, name: name, video: video)
    call = id
    self.room = room
    answered = true
    if incoming {
      provider.reportNewIncomingCall(with: id, update: update) { [weak self] error in
        DispatchQueue.main.async {
          if let error {
            self?.failed(id, error)
            return
          }
          self?.request(CXAnswerCallAction(call: id), failing: true) { self?.connect(id) }
        }
      }
    } else {
      let action = CXStartCallAction(call: id, handle: handle(room))
      action.isVideo = video
      request(action, failing: true) { [weak self] in
        self?.provider.reportCall(with: id, updated: update)
        self?.connect(id)
      }
    }
  }

  // a ring a push brought, not answered, is not the call Capy leaves
  func end() {
    guard call != nil, answered else { return }
    drop()
  }

  // a reload forgets the call, but not one a push rang that the new JavaScript has yet to take
  func letGo() {
    guard call != nil, answered, answer == nil else { return }
    end()
    CapyAudio.shared.setCallKit(false)
  }

  // CallKit refuses a mute for a call it doesn't hold yet: it goes once the call is there
  func mute(_ muted: Bool) {
    wantedMute = muted
    guard let id = call, connected else { return }
    let action = CXSetMutedCallAction(call: id, muted: muted)
    asked.insert(action.uuid)
    request(action, failing: false)
  }

  private func connect(_ id: UUID) {
    guard call == id, !connected else { return }
    connected = true
    if let muted = wantedMute { mute(muted) }
  }

  // Apple stops delivering VoIP pushes to an app that doesn't report each one as a call at once
  func ring(room: String?, name: String, done: @escaping () -> Void) {
    let id = UUID()
    let free = call == nil && room != nil
    if free, let room {
      call = id
      self.room = room
      answered = false
    }
    provider.reportNewIncomingCall(
      with: id, update: update(room: room ?? "capy", name: name, video: false)
    ) { [weak self] error in
      DispatchQueue.main.async {
        defer { done() }
        guard let self else { return }
        if let error {
          NSLog("capy-media: a rung call not reported: \(error.localizedDescription)")
          if self.call == id { self.clear() }
          return
        }
        guard free else {
          return self.provider.reportCall(with: id, endedAt: nil, reason: .failed)
        }
        let timer = DispatchWorkItem { [weak self] in self?.missed(id) }
        self.unanswered = timer
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.ringFor, execute: timer)
        self.onAction?("ringing", ["room": self.room])
      }
    }
  }

  var rung: String? {
    call != nil && !answered ? room : nil
  }

  // the caller hung up, or Capy let the ring go: no push says so
  func endRing(_ room: String) {
    guard let id = call, !answered, self.room == room else { return }
    provider.reportCall(with: id, endedAt: nil, reason: .remoteEnded)
    clear()
  }

  func takeAnswer() -> [String: Any]? {
    defer {
      answer = nil
      answerMuted = false
    }
    return answer.map { ["room": $0, "muted": answerMuted] }
  }

  private func missed(_ id: UUID) {
    guard call == id, !answered else { return }
    provider.reportCall(with: id, endedAt: nil, reason: .unanswered)
    let room = self.room
    clear()
    onAction?("end", ["room": room])
  }

  private func drop() {
    guard let id = call else { return }
    clear()
    ending = id
    controller.request(CXTransaction(action: CXEndCallAction(call: id))) { [weak self] error in
      guard error != nil else { return }
      DispatchQueue.main.async {
        self?.provider.reportCall(with: id, endedAt: nil, reason: .remoteEnded)
      }
    }
  }

  private func clear() {
    call = nil
    room = ""
    answered = false
    connected = false
    wantedMute = nil
    answer = nil
    answerMuted = false
    unanswered?.cancel()
    unanswered = nil
  }

  // the Capy call goes on without CallKit, with an audio session of its own
  private func failed(_ id: UUID, _ error: Error) {
    NSLog("capy-media: no CallKit for this call: \(error.localizedDescription)")
    guard call == id else { return }
    provider.reportCall(with: id, endedAt: nil, reason: .failed)
    clear()
    CapyAudio.shared.setCallKit(false)
  }

  private func request(_ action: CXCallAction, failing: Bool, then done: (() -> Void)? = nil) {
    let id = action.callUUID
    controller.request(CXTransaction(action: action)) { [weak self] error in
      DispatchQueue.main.async {
        if let error {
          self?.asked.remove(action.uuid)
          if failing { self?.failed(id, error) }
          else { NSLog("capy-media: CallKit refused: \(error.localizedDescription)") }
        } else {
          done?()
        }
      }
    }
  }

  // the call history goes to iCloud: a room's own id never does
  private func handle(_ room: String) -> CXHandle {
    let digest = SHA256.hash(data: Data(("capy-call:" + room).utf8))
    return CXHandle(type: .generic, value: digest.prefix(16).map { String(format: "%02x", $0) }.joined())
  }

  private func update(room: String, name: String, video: Bool) -> CXCallUpdate {
    let update = CXCallUpdate()
    update.remoteHandle = handle(room)
    update.localizedCallerName = name
    update.hasVideo = video
    update.supportsHolding = false
    update.supportsGrouping = false
    update.supportsUngrouping = false
    update.supportsDTMF = false
    return update
  }

  func providerDidReset(_ provider: CXProvider) {
    let room = self.room
    let had = call != nil
    clear()
    CapyAudio.shared.setCallKit(false)
    if had { onAction?("end", ["room": room]) }
  }

  func provider(_ provider: CXProvider, perform action: CXStartCallAction) {
    CapyAudio.configure()
    action.fulfill()
    provider.reportOutgoingCall(with: action.callUUID, connectedAt: Date())
  }

  func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
    guard action.callUUID == call else { return action.fail() }
    CapyAudio.configure()
    unanswered?.cancel()
    unanswered = nil
    let rung = !answered
    answered = true
    CapyAudio.shared.setCallKit(true)
    action.fulfill()
    if rung {
      answer = room
      answerMuted = false
      connected = true
      onAction?("answer", [:])
    }
  }

  func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
    action.fulfill()
    if action.callUUID == ending {
      ending = nil
      return
    }
    guard action.callUUID == call else { return }
    let room = self.room
    clear()
    CapyAudio.shared.setCallKit(false)
    onAction?("end", ["room": room])
  }

  func provider(_ provider: CXProvider, perform action: CXSetMutedCallAction) {
    action.fulfill()
    if asked.remove(action.uuid) != nil || action.callUUID != call { return }
    if answer != nil { answerMuted = action.isMuted }
    onAction?("mute", ["muted": action.isMuted])
  }

  func provider(_ provider: CXProvider, didActivate audioSession: AVAudioSession) {
    CapyAudio.shared.activated()
  }

  func provider(_ provider: CXProvider, didDeactivate audioSession: AVAudioSession) {
    CapyAudio.shared.deactivated()
  }
}
