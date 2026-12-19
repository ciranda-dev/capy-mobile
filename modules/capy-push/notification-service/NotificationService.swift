// iOS lets a notification service extension change a push, never drop it
import UserNotifications

final class NotificationService: UNNotificationServiceExtension {
  private var handler: ((UNNotificationContent) -> Void)?
  private var best: UNMutableNotificationContent?

  override func didReceive(
    _ request: UNNotificationRequest,
    withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void
  ) {
    handler = contentHandler
    guard let content = request.content.mutableCopy() as? UNMutableNotificationContent else {
      return contentHandler(request.content)
    }
    best = content
    let table = Table.read()
    let topic = Table.topic(fromThread: content.threadIdentifier)
    let entry = topic.flatMap { table?.topics[$0] }
    let words = table?.words ?? [:]
    let capy = words["capy"] ?? "Capy"
    content.badge = nil
    content.badge = Badge.next(counts: entry?.badge == true, in: Table.dir())
    content.userInfo = [:]
    content.subtitle = ""
    if let entry {
      content.title = (table?.names == true ? entry.name : nil) ?? capy
      content.body = words[entry.kind == "ring" ? "ring" : "message"] ?? ""
      content.threadIdentifier = entry.room
      content.userInfo = ["body": ["roomId": entry.room, "push": entry.kind]]
    } else {
      content.title = capy
      content.body = words["message"] ?? ""
      content.threadIdentifier = "capy"
    }
    let quiet = table?.quiet ?? true
    let loud = entry != nil && !quiet && table?.sound == true
    content.sound = loud ? .default : nil
    if #available(iOS 15.0, *) {
      content.interruptionLevel = entry != nil && !quiet ? .active : .passive
    }
    contentHandler(content)
  }

  override func serviceExtensionTimeWillExpire() {
    if let handler, let best {
      best.userInfo = [:]
      best.sound = nil
      handler(best)
    }
  }
}

struct Table: Decodable {
  struct Entry: Decodable {
    let room: String
    let kind: String
    let name: String?
    let badge: Bool?
  }

  let v: Int
  let quiet: Bool
  let sound: Bool
  let names: Bool
  let words: [String: String]
  let topics: [String: Entry]

  static func dir() -> URL? {
    guard let group = Bundle.main.object(forInfoDictionaryKey: "CapyAppGroup") as? String,
      !group.isEmpty
    else { return nil }
    return FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
  }

  static func read() -> Table? {
    guard let dir = dir(),
      let data = try? Data(contentsOf: dir.appendingPathComponent("capy-push-table.json"))
    else { return nil }
    return try? JSONDecoder().decode(Table.self, from: data)
  }

  static func topic(fromThread thread: String) -> String? {
    guard let data = Data(base64Encoded: thread), data.count == 32 else { return nil }
    return data.map { String(format: "%02x", $0) }.joined()
  }
}

enum Badge {
  static let name = "capy-badge.json"
  static let most = 999
  private static let lock = NSLock()

  struct Stored: Codable {
    let count: Int
  }

  static func after(stored: Int?, counts: Bool) -> Int? {
    guard counts, let stored, stored >= 0 else { return nil }
    return min(stored + 1, most)
  }

  static func next(counts: Bool, in dir: URL?) -> NSNumber? {
    guard counts, let dir else { return nil }
    let url = dir.appendingPathComponent(name)
    lock.lock()
    defer { lock.unlock() }
    let stored = (try? Data(contentsOf: url)).flatMap {
      try? JSONDecoder().decode(Stored.self, from: $0)
    }
    guard let value = after(stored: stored?.count, counts: true),
      let data = try? JSONEncoder().encode(Stored(count: value))
    else { return nil }
    do {
      try data.write(
        to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    } catch {
      return nil
    }
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    var marked = url
    try? marked.setResourceValues(values)
    return NSNumber(value: value)
  }
}
