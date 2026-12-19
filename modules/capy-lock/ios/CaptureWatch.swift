// The capture signal: whether what this iPhone shows is being recorded, mirrored, sent over AirPlay
// or remote-controlled right now, and a word when that changes. Apple's way to protect what is on
// screen during one ("Protecting sensitive content when screen sharing and remote control are
// active"): each scene's sceneCaptureState (iOS 17+), and before it the screen's isCaptured with
// UIScreen.capturedDidChangeNotification. The screens that show the 24 words hide them and refuse
// to reveal them while it lasts (src/lock/capture.ts). It says nothing of screenshots: iOS has no
// API that keeps one from being taken, it only tells after one was (userDidTakeScreenshot).
import UIKit

@MainActor
final class CaptureWatch {
  static let shared = CaptureWatch()

  private var observer: NSObjectProtocol?
  private var scenes: NSObjectProtocol?
  private var watched: [(window: UIWindow, registration: Any)] = []
  private var onChange: ((Bool) -> Void)?
  private var last: Bool?

  static func captured() -> Bool {
    for scene in UIApplication.shared.connectedScenes {
      guard let scene = scene as? UIWindowScene else { continue }
      if #available(iOS 17.0, *), scene.traitCollection.sceneCaptureState == .active {
        return true
      }
      if scene.screen.isCaptured { return true }
    }
    return false
  }

  func start(_ onChange: @escaping (Bool) -> Void) {
    stop()
    self.onChange = onChange
    observer = NotificationCenter.default.addObserver(
      forName: UIScreen.capturedDidChangeNotification, object: nil, queue: .main
    ) { [weak self] _ in
      MainActor.assumeIsolated { self?.tell() }
    }
    // a window that comes later (a scene connecting) is watched too
    scenes = NotificationCenter.default.addObserver(
      forName: UIScene.didActivateNotification, object: nil, queue: .main
    ) { [weak self] _ in
      MainActor.assumeIsolated {
        self?.watchWindows()
        self?.tell()
      }
    }
    watchWindows()
    tell()
  }

  func stop() {
    if let observer { NotificationCenter.default.removeObserver(observer) }
    if let scenes { NotificationCenter.default.removeObserver(scenes) }
    observer = nil
    scenes = nil
    if #available(iOS 17.0, *) {
      for (window, registration) in watched {
        if let registration = registration as? UITraitChangeRegistration {
          window.unregisterForTraitChanges(registration)
        }
      }
    }
    watched = []
    onChange = nil
    last = nil
  }

  private func watchWindows() {
    guard #available(iOS 17.0, *) else { return }
    for scene in UIApplication.shared.connectedScenes {
      guard let scene = scene as? UIWindowScene else { continue }
      for window in scene.windows where !watched.contains(where: { $0.window === window }) {
        let registration = window.registerForTraitChanges([UITraitSceneCaptureState.self]) {
          [weak self] (_: UIWindow, _: UITraitCollection) in
          self?.tell()
        }
        watched.append((window, registration))
      }
    }
  }

  // Says it only when it changed (the first time too)
  private func tell() {
    let now = CaptureWatch.captured()
    if now == last { return }
    last = now
    onChange?(now)
  }
}
