// Capy's lock module (src/lock/README.md): the PIN of Lock Capy and the keychain's seal, the two
// things of the lock JavaScript must never hold. The PIN's record (a slow hash, its salt and
// parameters, the tries and the wait) lives in the iOS Keychain and is checked here; JavaScript
// sends the six digits it drew on Capy's keypad and hears back only { ok, waitMs, left } (and
// whether one is set, or can't be read). The seal is AES-GCM under a key that lives in the Keychain
// too, for what the worker asks main to seal on a computer (a secure room's file, a linked device's
// own key: capy-worker's seal.js). And the capture signal (CaptureWatch.swift): whether the screen
// is being recorded, mirrored or shared now, so the words can stay hidden while it is. Expo Modules
// API: Module, AsyncFunction, Events, OnCreate, OnStartObserving.
import ExpoModulesCore

public class CapyLockModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CapyLock")

    Events("onCapture")

    // A Keychain item outlives the app on iOS: one left by an earlier install of Capy (deleted,
    // then installed again) belongs to nothing here any more, so it goes on the first start. And
    // nothing Capy keeps goes into an iCloud or a computer backup (BackupExclusion.swift), marked
    // again at every start, before the worker starts
    OnCreate {
      CapyKeychain.forgetOtherInstalls()
      BackupExclusion.apply()
    }

    // Whether Application Support and Documents read as excluded from backups now (a check)
    AsyncFunction("backupExcluded") { () -> [String: Bool] in
      BackupExclusion.apply()
    }

    AsyncFunction("status") { () -> [String: Any] in
      try PinLock.shared.status()
    }

    AsyncFunction("set") { (pin: String) -> [String: Any] in
      try PinLock.shared.set(pin)
    }

    AsyncFunction("verify") { (pin: String) -> [String: Any] in
      try PinLock.shared.verify(pin)
    }

    AsyncFunction("change") { (current: String, next: String) -> [String: Any] in
      try PinLock.shared.change(current, next)
    }

    AsyncFunction("remove") { (current: String) -> [String: Any] in
      try PinLock.shared.remove(current)
    }

    // "Forgot your PIN?": only on the worker's word that a reset was proved (another device
    // approved, the 24 words checked) or that a Log out and erase finished (src/lock/pin.ts)
    AsyncFunction("forget") { () -> Bool in
      try PinLock.shared.forget()
    }

    // The seal: base64 of the nonce, the text sealed and its tag, or nil when it can't be done
    AsyncFunction("seal") { (text: String) -> String? in
      CapySeal.seal(text)
    }

    AsyncFunction("open") { (sealed: String) -> String? in
      CapySeal.open(sealed)
    }

    // A secret on the clipboard for a while (Settings → Recovery words, Copy words): on this
    // phone only (never Handoff's Universal Clipboard to a Mac or an iPad), and gone by itself when
    // its time is up, both the pasteboard's own options; nothing of it is kept here
    AsyncFunction("copySecret") { (text: String, seconds: Double) -> Bool in
      await MainActor.run {
        UIPasteboard.general.setItems(
          [["public.utf8-plain-text": text]],
          options: [.localOnly: true, .expirationDate: Date(timeIntervalSinceNow: max(1, seconds))]
        )
        return true
      }
    }

    // Whether the screen is being recorded, mirrored, sent over AirPlay or remote-controlled now,
    // and onCapture { captured } while someone listens (never anything of a screenshot)
    AsyncFunction("isCaptured") { () async -> Bool in
      await MainActor.run { CaptureWatch.captured() }
    }

    OnStartObserving {
      Task { @MainActor [weak self] in
        CaptureWatch.shared.start { captured in
          self?.sendEvent("onCapture", ["captured": captured])
        }
      }
    }

    OnStopObserving {
      Task { @MainActor in
        CaptureWatch.shared.stop()
      }
    }
  }
}
