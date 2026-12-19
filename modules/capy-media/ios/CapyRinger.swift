// A call ringing on the phone (0.0.3 item 10): the ring tone JavaScript rendered (the desktop's
// tones.js chime, CapyPlayers' tone in the .ambient session, so Silent mode silences it as it does
// every app's sounds) and a vibration with each loop of it, for at most `timeoutMs` even if
// JavaScript never says stop. iOS has no public API for a Focus without the Communication
// Notifications capability, and nothing rings with Capy in the background: no server can wake it
// (no VoIP push), so this only runs while Capy is open or a call keeps it running.
// Apple's docs: AVAudioSession categories (.ambient "is silenced by the Silent switch"),
// AudioServicesPlaySystemSound with kSystemSoundID_Vibrate, DispatchSourceTimer.
import AudioToolbox
import Foundation

final class CapyRinger {
  static let shared = CapyRinger()
  var onEnded: ((String) -> Void)?

  private var current: String?
  private var buzz: DispatchSourceTimer?
  private var deadline: DispatchWorkItem?
  private let lock = NSLock()

  // What it does: the sound as asked (Silent mode then mutes it), the vibration as asked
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
    // Silent mode mutes the .ambient sound by itself; iOS says nothing of it nor of a Focus
    return ["sound": sound, "vibrate": vibrate, "why": "ring"]
  }

  // nil: whatever rings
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
