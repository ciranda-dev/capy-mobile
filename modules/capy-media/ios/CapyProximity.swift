// Handset mode (0.0.11, design-1.0.21/handset-mode.md): the proximity sensor, read only while a
// call asks for it (src/media/call.ts: the call runs, Settings' Handset mode is on, the camera is
// off). UIDevice's proximity monitoring turns the screen off at the ear and on again by itself, the
// system's own behaviour; its proximityStateDidChangeNotification says near or far to JavaScript,
// which moves the sound to the earpiece and back. Nothing is kept: no reading is stored, logged or
// sent anywhere. Monitoring is on only while JavaScript asks and Capy is in front: with Capy in the
// back it is off ('away'), and back in front the state as it stands is said again. No CallKit, no
// permission. Apple's docs: UIDevice.isProximityMonitoringEnabled ("If the device does not have a
// proximity sensor, this property remains false"), UIDevice.proximityState,
// UIDevice.proximityStateDidChangeNotification. Everything here runs on the main thread.
import UIKit

final class CapyProximity {
  static let shared = CapyProximity()

  // 'near', 'far', 'away' (Capy left the front: nothing is read until it is back), 'error' (it
  // couldn't be turned on again: the call stops asking)
  var onState: ((String) -> Void)?

  private var known: Bool?
  private var wanted = false
  private var reading = false
  private var told = false
  private var turn = 0
  private var observers: [NSObjectProtocol] = []
  private var lifecycle: [NSObjectProtocol] = []

  // Whether this device has the sensor, as UIDevice says: monitoring turned on stays off where
  // there is none (an iPad). Asked once, and turned off again at once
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

  // JavaScript asks for the sensor: false when this device has none or it didn't turn on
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

  // The call let go (it ended, the switch went off, the camera came on): the screen comes back on
  // at once, also at the ear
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
    // iOS says nothing until the state changes, so the state as it stands is told a moment after
    // monitoring starts (read at once, it can still be the one from before)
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
