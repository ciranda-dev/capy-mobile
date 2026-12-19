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

  private func tell() {
    let now = CaptureWatch.captured()
    if now == last { return }
    last = now
    onChange?(now)
  }
}
