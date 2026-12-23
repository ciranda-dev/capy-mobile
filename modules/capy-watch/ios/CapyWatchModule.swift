import ExpoModulesCore
import Foundation
import WatchConnectivity

public class CapyWatchModule: Module {
  private let watch = WatchSession()

  public func definition() -> ModuleDefinition {
    Name("CapyWatch")
    Events("status")

    OnCreate {
      self.watch.changed = { [weak self] status in self?.sendEvent("status", status) }
      self.watch.start()
    }

    AsyncFunction("status") { () -> [String: Bool] in
      self.watch.status()
    }.runOnQueue(.main)

    // the link's secret, as the watch's own: from the system's secure generator
    AsyncFunction("newCode") { () -> [String: String] in
      var random = SystemRandomNumberGenerator()
      let alphabet = Array("0123456789abcdefghjkmnpqrstvwxyz")
      let nameplate = String(format: "%04d", Int.random(in: 0..<10000, using: &random))
      let secret = String((0..<6).map { _ in alphabet[Int.random(in: 0..<alphabet.count, using: &random)] })
      return ["nameplate": nameplate, "secret": secret]
    }

    // again: a watch already linked takes the rooms joined since, with no prompt on it
    AsyncFunction("sendLink") { (nameplate: String, secret: String, again: Bool) -> Bool in
      self.watch.sendLink(["nameplate": nameplate, "secret": secret, "again": again ? "1" : "0"])
    }.runOnQueue(.main)

    AsyncFunction("cancelLink") {
      self.watch.cancelLink()
    }.runOnQueue(.main)

    AsyncFunction("setGateways") { (json: String) in
      self.watch.setGateways(json)
    }.runOnQueue(.main)
  }
}

final class WatchSession: NSObject, WCSessionDelegate {
  var changed: ([String: Bool]) -> Void = { _ in }
  private var gateways: String?

  func start() {
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  func status() -> [String: Bool] {
    guard WCSession.isSupported() else {
      return ["supported": false, "paired": false, "installed": false, "reachable": false]
    }
    let session = WCSession.default
    let active = session.activationState == .activated
    return [
      "supported": true,
      "paired": active && session.isPaired,
      "installed": active && session.isWatchAppInstalled,
      "reachable": active && session.isReachable
    ]
  }

  // a watch app that isn't open gets the code as a user info the next time it runs; only the newest waits
  func sendLink(_ code: [String: String]) -> Bool {
    guard WCSession.isSupported() else { return false }
    let session = WCSession.default
    guard session.activationState == .activated, session.isWatchAppInstalled else { return false }
    cancelLink()
    if session.isReachable {
      session.sendMessage(code, replyHandler: nil) { _ in session.transferUserInfo(code) }
    } else {
      session.transferUserInfo(code)
    }
    return true
  }

  func cancelLink() {
    guard WCSession.isSupported() else { return }
    for transfer in WCSession.default.outstandingUserInfoTransfers where transfer.isTransferring {
      transfer.cancel()
    }
  }

  // the newest map only, kept until the watch takes it, and sent again once the session is active
  func setGateways(_ json: String) {
    gateways = json
    push()
  }

  private func push() {
    guard WCSession.isSupported(), let gateways else { return }
    let session = WCSession.default
    guard session.activationState == .activated, session.isPaired, session.isWatchAppInstalled else { return }
    try? session.updateApplicationContext(["gateways": gateways])
  }

  func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
    DispatchQueue.main.async {
      self.push()
      self.changed(self.status())
    }
  }

  func sessionWatchStateDidChange(_ session: WCSession) {
    DispatchQueue.main.async {
      self.push()
      self.changed(self.status())
    }
  }

  func sessionReachabilityDidChange(_ session: WCSession) {
    DispatchQueue.main.async { self.changed(self.status()) }
  }

  func sessionDidBecomeInactive(_ session: WCSession) {}

  // another watch was paired: the session starts again for it
  func sessionDidDeactivate(_ session: WCSession) {
    session.activate()
  }
}
