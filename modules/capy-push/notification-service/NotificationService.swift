// Capy's Notification Service Extension (mobile 0.0.4, item 17; src/push/index.ts): the words of a
// push are written on this iPhone. The push itself carries nothing readable: blind-push-gateway sends
// Firebase a generic alert ("Capy", "Something new"), the encrypted Hypercore proof, and the thread id
// it takes from the push's topic, an opaque key derived from a room secret and this identity
// (capy-worker's push.js). This extension looks that topic up in the table the app keeps in the App
// Group's container (CapyPushModule.swift) and writes the room's name (or "Capy" when the privacy
// screen or Lock Capy is on), "New messages" or "A call started" in the app's language, with no
// sound and delivered quietly while Do not disturb is on. A topic it doesn't know (a room muted or
// left a moment ago, a log out) says only "Capy" and goes in quietly: iOS lets an extension change
// a push, never drop it. It reads nothing else, opens no connection and never decrypts anything.
// Since 0.0.5 it also moves the number on Capy's icon, which nothing else can while Capy is closed:
// one more for each push of a room's new messages, on top of the count the app last set (Badge,
// below). Do not disturb, the privacy screen and Lock Capy change nothing of it, as with Capy open
// (src/lib/badge.ts): the number names nothing, makes no sound and wakes no screen. A call that
// starts, or a topic it doesn't know, leaves the icon as it is.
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
    // The icon's number: never the gateway's (gone first, so running out of time leaves it out too);
    // one more for a push the table counts, else as it is
    content.badge = nil
    content.badge = Badge.next(counts: entry?.badge == true, in: Table.dir())
    // Nothing of the gateway's goes on screen or stays in the notification: not its text, not the
    // sealed proof
    content.userInfo = [:]
    content.subtitle = ""
    if let entry {
      content.title = (table?.names == true ? entry.name : nil) ?? capy
      content.body = words[entry.kind == "ring" ? "ring" : "message"] ?? ""
      content.threadIdentifier = entry.room
      // expo-notifications hands a remote notification's `body` to the app as its data: the room a
      // tap opens (src/notifications.ts)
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

  // Out of time: what the push said, without the gateway's proof, in quietly
  override func serviceExtensionTimeWillExpire() {
    if let handler, let best {
      best.userInfo = [:]
      best.sound = nil
      handler(best)
    }
  }
}

// The table, as src/push/rules.ts tableOf writes it
struct Table: Decodable {
  struct Entry: Decodable {
    let room: String
    let kind: String
    let name: String?
    let badge: Bool? // 0.0.5: a push on this topic adds one to the icon (rules.ts countsOnIcon)
  }

  let v: Int
  let quiet: Bool
  let sound: Bool
  let names: Bool
  let words: [String: String]
  let topics: [String: Entry]

  // The App Group's container, which the app (CapyPushModule.swift) writes the table and the count in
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

  // blind-push-gateway's thread id is the base64 of the push's discovery key; the table's topics
  // are its hex, as Firebase's topic is
  static func topic(fromThread thread: String) -> String? {
    guard let data = Data(base64Encoded: thread), data.count == 32 else { return nil }
    return data.map { String(format: "%02x", $0) }.joined()
  }
}

// The number on Capy's icon while Capy is closed (0.0.5). The app writes the exact count it sets
// into capy-badge.json, beside the table, whenever it runs (CapyPushModule.swift PushBadge,
// src/store/badge.ts); each push shown here that counts adds one to it and writes it back, so the
// next push adds to that. The count is only on this iPhone: in the App Group's container, out of
// backups, readable after the first unlock, never sent anywhere. Nothing written (the app not opened
// since this build was installed, push off, a log out): the icon is left as it is.
enum Badge {
  static let name = "capy-badge.json"
  static let most = 999 // src/lib/badge.ts MAX_BADGE
  private static let lock = NSLock() // one process may show several pushes at once

  struct Stored: Codable {
    let count: Int
  }

  // src/lib/badge.ts badgeAfterPush, the same rule (keep the two the same)
  static func after(stored: Int?, counts: Bool) -> Int? {
    guard counts, let stored, stored >= 0 else { return nil }
    return min(stored + 1, most)
  }

  // One push shown: the number for its content, already written for the next one; nil leaves the
  // icon as it is, and so does a count that couldn't be written, so the icon and the file agree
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
