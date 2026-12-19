import ExpoModulesCore
import Foundation

public class CapyPushModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CapyPush")

    Function("available") { () -> Bool in
      CapyFirebase.available() && PushTable.url() != nil
    }

    AsyncFunction("start") { (apnsHex: String, promise: Promise) in
      guard let token = Data(hex: apnsHex) else {
        return promise.reject("ERR_PUSH", "That is not an APNs token")
      }
      CapyFirebase.start(withAPNSToken: token) { error in
        if let error { promise.reject("ERR_PUSH", error) } else { promise.resolve(true) }
      }
    }

    AsyncFunction("subscribe") { (topic: String, promise: Promise) in
      CapyFirebase.subscribe(topic) { error in
        if let error { promise.reject("ERR_PUSH", error) } else { promise.resolve(true) }
      }
    }

    AsyncFunction("unsubscribe") { (topic: String, promise: Promise) in
      CapyFirebase.unsubscribe(topic) { error in
        if let error { promise.reject("ERR_PUSH", error) } else { promise.resolve(true) }
      }
    }

    AsyncFunction("stop") { (promise: Promise) in
      CapyFirebase.stop { error in
        if let error { promise.reject("ERR_PUSH", error) } else { promise.resolve(true) }
      }
    }

    Function("writeTable") { (json: String) -> Bool in
      PushTable.write(json)
    }

    Function("clearTable") { () -> Bool in
      PushTable.clear()
    }

    Function("writeBadge") { (count: Int) -> Bool in
      PushBadge.write(count)
    }
  }
}

enum PushTable {
  static let name = "capy-push-table.json"

  static func url() -> URL? {
    guard let group = Bundle.main.object(forInfoDictionaryKey: "CapyAppGroup") as? String,
      !group.isEmpty,
      let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
    else { return nil }
    return dir.appendingPathComponent(name)
  }

  static func write(_ json: String) -> Bool {
    guard let url = url(), let data = json.data(using: .utf8) else { return false }
    do {
      try data.write(
        to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      var marked = url
      try? marked.setResourceValues(values)
      return true
    } catch {
      return false
    }
  }

  static func clear() -> Bool {
    guard let url = url() else { return false }
    try? FileManager.default.removeItem(at: url)
    PushBadge.clear()
    return true
  }
}

enum PushBadge {
  static let name = "capy-badge.json"
  static let most = 999

  static func url() -> URL? {
    PushTable.url()?.deletingLastPathComponent().appendingPathComponent(name)
  }

  static func write(_ count: Int) -> Bool {
    guard let table = PushTable.url(), let url = url() else { return false }
    guard FileManager.default.fileExists(atPath: table.path) else {
      clear()
      return false
    }
    let data = Data("{\"count\":\(max(0, min(count, most)))}".utf8)
    do {
      try data.write(
        to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      var marked = url
      try? marked.setResourceValues(values)
      return true
    } catch {
      return false
    }
  }

  static func clear() {
    guard let url = url() else { return }
    try? FileManager.default.removeItem(at: url)
  }
}

extension Data {
  init?(hex: String) {
    let chars = Array(hex.utf8)
    guard chars.count > 0, chars.count % 2 == 0 else { return nil }
    var bytes = [UInt8]()
    bytes.reserveCapacity(chars.count / 2)
    var index = 0
    while index < chars.count {
      guard let high = Data.nibble(chars[index]), let low = Data.nibble(chars[index + 1]) else {
        return nil
      }
      bytes.append(high << 4 | low)
      index += 2
    }
    self.init(bytes)
  }

  private static func nibble(_ char: UInt8) -> UInt8? {
    switch char {
    case 48...57: return char - 48
    case 65...70: return char - 55
    case 97...102: return char - 87
    default: return nil
    }
  }
}
