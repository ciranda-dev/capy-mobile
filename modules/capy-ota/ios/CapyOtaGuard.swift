// Capy's boot guard for the over-the-air bundle (STRUCTURE.md, "Over-the-air updates"), as CapyOtaGuard.kt does it
// on Android. pear-runtime-react-native's boot code (patched into AppDelegate.swift at prebuild)
// picks Application Support/pear-runtime/ota/app.bundle when its version is newer than the app's,
// and a release build stops on any error that bundle throws while it loads: a broken bundle would
// then stop Capy at every launch. Capy's plugin (plugins/with-ota-guard.js) passes that pick
// through choose(): each launch of an OTA bundle is written down first (capy-boot), the view says
// the bundle started once its first screen is up (src/lib/ota.ts → confirm), and a bundle launched
// TRIES times without saying so is given up on: its version goes into capy-rejected and the app's
// own bundle boots, now and after. The worker then skips that version (capy-worker's
// lib/phone-ota.js). Debug builds never get here (Metro). Anything that goes wrong here leaves
// pear's pick as it was.
import Foundation

public enum CapyOtaGuard {
  // The first launch is the reload right after the person pressed Restart
  public static let tries = 1
  static let boot = "capy-boot"
  static let rejected = "capy-rejected"

  // The version this process already launched: a reload of the same bundle (a new language) or the
  // pick asked twice in one start counts once
  private static var launched: String?
  private static let lock = NSLock()

  static var dir: URL? {
    FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first?
      .appendingPathComponent("pear-runtime/ota")
  }

  public static func choose(_ bundle: URL, version: String, fallback: URL?) -> URL? {
    lock.lock()
    defer { lock.unlock() }
    if launched == version { return bundle }
    guard let dir = dir else { return bundle }
    let rejectedFile = dir.appendingPathComponent(rejected)
    if let text = try? String(contentsOf: rejectedFile, encoding: .utf8),
      text.trimmingCharacters(in: .whitespacesAndNewlines) == version
    {
      return fallback
    }
    let bootFile = dir.appendingPathComponent(boot)
    let launches = (try? String(contentsOf: bootFile, encoding: .utf8)).map { launchesOf($0, version) } ?? 0
    if launches >= tries {
      try? version.write(to: rejectedFile, atomically: true, encoding: .utf8)
      try? FileManager.default.removeItem(at: bootFile)
      return fallback
    }
    do {
      try "\(version)\n\(launches + 1)".write(to: bootFile, atomically: true, encoding: .utf8)
    } catch {
      return bundle
    }
    launched = version
    return bundle
  }

  // The bundle of this version started: its launches are cleared. False when there was nothing to
  // clear (the app's own bundle, a debug build, or one already confirmed)
  public static func confirm(_ version: String) -> Bool {
    guard let dir = dir else { return false }
    let bootFile = dir.appendingPathComponent(boot)
    guard let text = try? String(contentsOf: bootFile, encoding: .utf8),
      text.split(separator: "\n", omittingEmptySubsequences: false).first.map({
        $0.trimmingCharacters(in: .whitespaces)
      }) == version
    else { return false }
    return (try? FileManager.default.removeItem(at: bootFile)) != nil
  }

  // "<version>\n<launches>"; a file of another version is another bundle's, and one that can't be
  // read counts as a launch that never said it started
  static func launchesOf(_ text: String, _ version: String) -> Int {
    let lines = text.split(separator: "\n", omittingEmptySubsequences: false)
    guard lines.first.map({ $0.trimmingCharacters(in: .whitespaces) }) == version else { return 0 }
    guard lines.count > 1 else { return tries }
    return Int(lines[1].trimmingCharacters(in: .whitespaces)) ?? tries
  }
}
