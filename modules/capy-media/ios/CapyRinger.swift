import AudioToolbox
import Foundation

final class CapyRinger {
  static let shared = CapyRinger()
  var onEnded: ((String) -> Void)?

  private var current: String?
  private var buzz: DispatchSourceTimer?
  private var deadline: DispatchWorkItem?
  private let lock = NSLock()

  func start(_ id: String, _ pcm: Data, sound: Bool, vibrate: Bool, period: Double, timeoutMs: Int)
    -> [String: Any]
  {
    stop(nil)
    lock.lock()
    current = id
    lock.unlock()
    if sound { try? CapyPlayers.shared.tone(toneId(id), pcm, loop: true, ring: true) }
    DispatchQueue.main.async { [weak self] in
      guard let self = self, self.isCurrent(id) else { return }
      if vibrate {
        let timer = DispatchSource.makeTimerSource(queue: .main)
        timer.schedule(deadline: .now(), repeating: max(1, period))
        timer.setEventHandler { AudioServicesPlaySystemSound(kSystemSoundID_Vibrate) }
        timer.resume()
        self.buzz = timer
      }
      let end = DispatchWorkItem { [weak self] in
        guard let self = self, self.isCurrent(id) else { return }
        self.stop(id)
        self.onEnded?(id)
      }
      self.deadline = end
      DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(max(1000, timeoutMs)), execute: end)
    }
    return ["sound": sound, "vibrate": vibrate, "why": "ring"]
  }

  func stop(_ id: String?) {
    lock.lock()
    guard let ringing = current, id == nil || id == ringing else {
      lock.unlock()
      return
    }
    current = nil
    lock.unlock()
    CapyPlayers.shared.stopTone(toneId(ringing))
    DispatchQueue.main.async { [weak self] in
      self?.buzz?.cancel()
      self?.buzz = nil
      self?.deadline?.cancel()
      self?.deadline = nil
    }
  }

  private func isCurrent(_ id: String) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    return current == id
  }

  private func toneId(_ id: String) -> String { "ring:" + id }
}
