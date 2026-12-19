import ExpoModulesCore

public class CapyLockModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CapyLock")

    Events("onCapture")

    OnCreate {
      CapyKeychain.forgetOtherInstalls()
      BackupExclusion.apply()
    }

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

    AsyncFunction("forget") { () -> Bool in
      try PinLock.shared.forget()
    }

    AsyncFunction("seal") { (text: String) -> String? in
      CapySeal.seal(text)
    }

    AsyncFunction("open") { (sealed: String) -> String? in
      CapySeal.open(sealed)
    }

    AsyncFunction("copySecret") { (text: String, seconds: Double) -> Bool in
      await MainActor.run {
        UIPasteboard.general.setItems(
          [["public.utf8-plain-text": text]],
          options: [.localOnly: true, .expirationDate: Date(timeIntervalSinceNow: max(1, seconds))]
        )
        return true
      }
    }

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
