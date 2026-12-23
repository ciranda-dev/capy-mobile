import ExpoModulesCore
import PushKit

final class CapyVoip: NSObject, PKPushRegistryDelegate {
  static let shared = CapyVoip()
  private static let wanted = "capy.voip"

  static var on: Bool { UserDefaults.standard.bool(forKey: wanted) }

  var onToken: ((String) -> Void)?
  private var registry: PKPushRegistry?

  var token: String {
    registry?.pushToken(for: .voIP).map { hex($0) } ?? ""
  }

  func start() {
    guard registry == nil else { return }
    let made = PKPushRegistry(queue: .main)
    made.delegate = self
    made.desiredPushTypes = [.voIP]
    registry = made
  }

  func set(_ on: Bool) {
    UserDefaults.standard.set(on, forKey: Self.wanted)
    if on { return start() }
    registry?.desiredPushTypes = []
    registry = nil
  }

  func pushRegistry(_ registry: PKPushRegistry, didUpdate credentials: PKPushCredentials, for type: PKPushType) {
    onToken?(hex(credentials.token))
  }

  func pushRegistry(_ registry: PKPushRegistry, didInvalidatePushTokenFor type: PKPushType) {
    onToken?("")
  }

  func pushRegistry(
    _ registry: PKPushRegistry, didReceiveIncomingPushWith payload: PKPushPayload,
    for type: PKPushType, completion: @escaping () -> Void
  ) {
    let rung = (payload.dictionaryPayload["topic"] as? String).flatMap { RingTable.entry($0) }
    CapyCallKit.shared.ring(room: rung?.room, name: rung?.name ?? "Capy", done: completion)
  }

  private func hex(_ data: Data) -> String {
    data.map { String(format: "%02x", $0) }.joined()
  }
}

// a closed Capy is started for a VoIP push: the registry has to be there before the push is handed over
public class CapyVoipAppDelegate: ExpoAppDelegateSubscriber {
  public func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    if CapyVoip.on { CapyVoip.shared.start() }
    return true
  }
}

// the table src/push/rules.ts tableOf writes for the notification extension (capy-push)
enum RingTable {
  struct Entry {
    let room: String
    let name: String
  }

  private struct Table: Decodable {
    let quiet: Bool?
    let sound: Bool?
    let names: Bool?
    let words: [String: String]?
    let topics: [String: Topic]
  }

  private struct Topic: Decodable {
    let room: String
    let kind: String
    let name: String?
  }

  static func entry(_ topic: String) -> Entry? {
    guard let group = Bundle.main.object(forInfoDictionaryKey: "CapyAppGroup") as? String,
      !group.isEmpty,
      let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group),
      let data = try? Data(contentsOf: dir.appendingPathComponent("capy-push-table.json")),
      let table = try? JSONDecoder().decode(Table.self, from: data),
      let found = table.topics[topic], found.kind == "ring",
      table.quiet != true, table.sound == true
    else { return nil }
    let name = table.names == true ? found.name : nil
    return Entry(room: found.room, name: name ?? table.words?["capy"] ?? "Capy")
  }
}
