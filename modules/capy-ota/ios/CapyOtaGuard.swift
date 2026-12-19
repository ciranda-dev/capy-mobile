import Foundation

public enum CapyOtaGuard {
  public static let tries = 1
  static let boot = "capy-boot"
  static let rejected = "capy-rejected"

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

  static func launchesOf(_ text: String, _ version: String) -> Int {
    let lines = text.split(separator: "\n", omittingEmptySubsequences: false)
    guard lines.first.map({ $0.trimmingCharacters(in: .whitespaces) }) == version else { return 0 }
    guard lines.count > 1 else { return tries }
    return Int(lines[1].trimmingCharacters(in: .whitespaces)) ?? tries
  }
}
