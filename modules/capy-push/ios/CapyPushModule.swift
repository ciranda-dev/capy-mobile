// Notifications while Capy is closed, on iOS (mobile 0.0.4, item 17; src/push/index.ts). The way
// Holepunch does it: blind-push. A member's device asks the room's blind peer for a push, the blind
// peer seals an encrypted Hypercore proof and hands it to Capy's push gateway (blind-push-gateway),
// which sends it to a Firebase topic, and Firebase to Apple. The topic is opaque (derived from a
// room secret and this identity, capy-worker's push.js): nothing readable is in the push, and the
// words on screen are written here, by the Notification Service Extension
// (modules/capy-push/notification-service), from the table this module keeps in the App Group's
// container; beside it (0.0.5) the count the app last put on the icon, which the extension adds a
// push's one to while Capy is closed (src/store/badge.ts). Only what the stack can't do: Firebase's
// topics and those two files.
import ExpoModulesCore
import Foundation

public class CapyPushModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CapyPush")

    // Firebase Messaging and its GoogleService-Info.plist are in this build, and the App Group the
    // extension reads is set up
    Function("available") { () -> Bool in
      CapyFirebase.available() && PushTable.url() != nil
    }

    // Started with the APNs token expo-notifications got (hex): Firebase is configured and fetches
    // the token its topics hang on. Rejects with Firebase's sentence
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

    // Turned off, or logged out: Firebase forgets its token, its topics and its installation
    AsyncFunction("stop") { (promise: Promise) in
      CapyFirebase.stop { error in
        if let error { promise.reject("ERR_PUSH", error) } else { promise.resolve(true) }
      }
    }

    // The table the extension writes a notification's words from (src/push/rules.ts tableOf)
    Function("writeTable") { (json: String) -> Bool in
      PushTable.write(json)
    }

    Function("clearTable") { () -> Bool in
      PushTable.clear()
    }

    // The exact count the app just put on the icon (src/store/badge.ts), the one the extension adds
    // a push's one to while Capy is closed. Kept only while the table is there (push on, someone
    // signed in): false otherwise, and nothing of it stays
    Function("writeBadge") { (count: Int) -> Bool in
      PushBadge.write(count)
    }
  }
}

// One JSON file in the App Group's container, which the extension (another process) reads. Kept out
// of backups as the app's own folders are (capy-lock's BackupExclusion), readable after the first
// unlock (a push can come while the iPhone is locked), and written whole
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

// The icon's count for the extension (0.0.5): { "count": n } in a file of its own beside the table,
// which the extension reads, adds one to for a push that counts and writes back (NotificationService
// .swift's Badge). Not the group's UserDefaults: a file can be kept out of backups (Apple's
// isExcludedFromBackup) and given its protection class, as the table is, so the number never leaves
// this iPhone. Written whole; the app and the extension each write the whole file, the newest wins,
// and the app puts the exact count back whenever it runs
enum PushBadge {
  static let name = "capy-badge.json"
  static let most = 999 // src/lib/badge.ts MAX_BADGE

  static func url() -> URL? {
    PushTable.url()?.deletingLastPathComponent().appendingPathComponent(name)
  }

  static func write(_ count: Int) -> Bool {
    guard let table = PushTable.url(), let url = url() else { return false }
    // No table (push off, nobody signed in): no push to count, so nothing of the count is kept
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
