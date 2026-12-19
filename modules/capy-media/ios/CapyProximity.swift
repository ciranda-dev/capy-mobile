import UIKit

final class CapyProximity {
  static let shared = CapyProximity()

  var onState: ((String) -> Void)?

  private var known: Bool?
  private var wanted = false
  private var reading = false
  private var told = false
  private var turn = 0
  private var observers: [NSObjectProtocol] = []
  private var lifecycle: [NSObjectProtocol] = []

  func supported() -> Bool {
    dispatchPrecondition(condition: .onQueue(.main))
    if let known = known { return known }
    let device = UIDevice.current
    if device.isProximityMonitoringEnabled {
      known = true
      return true
    }
    device.isProximityMonitoringEnabled = true
    let has = device.isProximityMonitoringEnabled
    device.isProximityMonitoringEnabled = false
    known = has
    return has
  }

  func start() -> Bool {
    dispatchPrecondition(condition: .onQueue(.main))
    if !supported() { return false }
    wanted = true
    observeApp()
    if UIApplication.shared.applicationState == .background { return true }
    if activate() { return true }
    stop()
    return false
  }

  func stop() {
    dispatchPrecondition(condition: .onQueue(.main))
    wanted = false
    deactivate()
    for observer in lifecycle { NotificationCenter.default.removeObserver(observer) }
    lifecycle.removeAll()
  }

  private func activate() -> Bool {
    if reading { return true }
    let device = UIDevice.current
    device.isProximityMonitoringEnabled = true
    if !device.isProximityMonitoringEnabled { return false }
    reading = true
    told = false
    turn += 1
    let now = turn
    observers.append(
      NotificationCenter.default.addObserver(
        forName: UIDevice.proximityStateDidChangeNotification, object: device, queue: .main
      ) { [weak self] _ in self?.tell() })
    // iOS says nothing until the proximity state changes, and a read right at start can be stale
    DispatchQueue.main.asyncAfter(deadline: .now() + .milliseconds(300)) { [weak self] in
      guard let self = self, self.reading, self.turn == now, !self.told else { return }
      self.tell()
    }
    return true
  }

  private func deactivate() {
    for observer in observers { NotificationCenter.default.removeObserver(observer) }
    observers.removeAll()
    if reading { UIDevice.current.isProximityMonitoringEnabled = false }
    reading = false
  }

  private func tell() {
    guard reading else { return }
    told = true
    onState?(UIDevice.current.proximityState ? "near" : "far")
  }

  private func observeApp() {
    if !lifecycle.isEmpty { return }
    let center = NotificationCenter.default
    lifecycle.append(
      center.addObserver(
        forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main
      ) { [weak self] _ in
        guard let self = self, self.reading else { return }
        self.deactivate()
        self.onState?("away")
      })
    lifecycle.append(
      center.addObserver(
        forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main
      ) { [weak self] _ in
        guard let self = self, self.wanted, !self.reading else { return }
        if !self.activate() {
          self.stop()
          self.onState?("error")
        }
      })
  }
}
