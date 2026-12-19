// The PIN lock on an iPhone, as the desktop's electron/pin.js keeps it on a computer, with the
// phone's keystore under it:
//  - the record is a Keychain item of this iPhone only (CapyKeychain: never in a backup, never on
//    another phone), so a copy of it can't be tried anywhere else, and the hash in it is
//    PBKDF2-HMAC-SHA256 at OWASP's 600,000 iterations (Password Storage Cheat Sheet), a 16-byte
//    random salt and a 32-byte key, its parameters kept so they can be raised; CommonCrypto is
//    the platform's own, and has no scrypt;
//  - the tries are counted here and written before each verdict: a try is down as wrong before
//    its hash is worked out, so quitting Capy mid-check never gives it back; a right one clears
//    the count. 5 wrong, then 30 s, 1 min, 5 min, 15 min, then 1 h each; 100 in a row and the PIN
//    opens nothing (NIST SP 800-63B's ceiling), "Forgot your PIN?" then being the way in;
//  - a wait runs on the clock that counts since the phone started, sleep included (CLOCK_MONOTONIC
//    on Darwin), as long as the phone hasn't restarted: a wall clock set back or forward changes
//    nothing. After a restart it goes on from the wall clock (one set back counts from now, never
//    longer than the wait), and from there on the new start's clock;
//  - a record that is damaged or can't be opened locks: there is no way past it but "Forgot your
//    PIN?". JavaScript hears { ok, waitMs, left }, plus whether one is set or broken.
import CommonCrypto
import Foundation

enum PinLockError: Error {
  case random
  case kdf
}

final class PinLock {
  static let shared = PinLock()

  static let length = 6
  static let free = 5
  static let waits: [Int64] = [30_000, 60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000]
  static let maxFails = 100
  static let iterations = 600_000
  static let saltBytes = 16
  static let keyBytes = 32

  private let queue = DispatchQueue(label: "dev.ciranda.capy.lock.pin")

  struct Record: Codable {
    var v: Int
    var kdf: String
    var iterations: Int
    var salt: String
    var hash: String
    var fails: Int
    var waitMs: Int64
    var waitFrom: Int64  // wall clock, ms
    var boot: String  // the phone's start the wait began in ('' for none)
    var monoFrom: Int64  // that start's clock, ms, when the wait began
  }

  enum Loaded {
    case none
    case set(Record)
    case broken
  }

  static func isPin(_ value: String) -> Bool {
    return value.count == length && value.allSatisfy { $0 >= "0" && $0 <= "9" }
  }

  static func waitFor(_ fails: Int) -> Int64 {
    if fails < free { return 0 }
    return waits[min(fails - free, waits.count - 1)]
  }

  // MARK: clocks

  private func wall() -> Int64 {
    return Int64(Date().timeIntervalSince1970 * 1000)
  }

  private func mono() -> Int64 {
    return Int64(clock_gettime_nsec_np(CLOCK_MONOTONIC) / 1_000_000)
  }

  // This start of the phone: a new one after every restart
  private func boot() -> String {
    var size = 0
    if sysctlbyname("kern.bootsessionuuid", nil, &size, nil, 0) != 0 || size == 0 { return "" }
    var bytes = [CChar](repeating: 0, count: size)
    if sysctlbyname("kern.bootsessionuuid", &bytes, &size, nil, 0) != 0 { return "" }
    return String(cString: bytes)
  }

  // MARK: the record

  private func load() throws -> Loaded {
    guard let data = try CapyKeychain.read(CapyKeychain.pinRecord) else { return .none }
    guard data.count <= 16 * 1024, let record = try? JSONDecoder().decode(Record.self, from: data),
      valid(record)
    else { return .broken }
    return .set(record)
  }

  private func valid(_ record: Record) -> Bool {
    guard record.v == 1, record.kdf == "pbkdf2-sha256" else { return false }
    guard record.iterations >= 100_000, record.iterations <= 100_000_000 else { return false }
    guard let salt = Data(base64Encoded: record.salt), salt.count == PinLock.saltBytes else {
      return false
    }
    guard let hash = Data(base64Encoded: record.hash), hash.count == PinLock.keyBytes else {
      return false
    }
    guard record.fails >= 0, record.waitMs >= 0, record.waitMs <= PinLock.waits.last! else {
      return false
    }
    return record.waitFrom >= 0
  }

  private func write(_ record: Record) throws {
    let data = try JSONEncoder().encode(record)
    try CapyKeychain.write(CapyKeychain.pinRecord, data, whenUnlocked: true)
  }

  private func hashOf(_ pin: String, salt: Data, iterations: Int) throws -> Data {
    let password = Array(pin.utf8).map { CChar(bitPattern: $0) }
    var out = [UInt8](repeating: 0, count: PinLock.keyBytes)
    let saltBytes = [UInt8](salt)
    let status = CCKeyDerivationPBKDF(
      CCPBKDFAlgorithm(kCCPBKDF2), password, password.count, saltBytes, saltBytes.count,
      CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256), UInt32(iterations), &out, out.count)
    guard status == Int32(kCCSuccess) else { throw PinLockError.kdf }
    return Data(out)
  }

  private func fresh(_ pin: String) throws -> Record {
    var salt = [UInt8](repeating: 0, count: PinLock.saltBytes)
    guard SecRandomCopyBytes(kSecRandomDefault, salt.count, &salt) == errSecSuccess else {
      throw PinLockError.random
    }
    let hash = try hashOf(pin, salt: Data(salt), iterations: PinLock.iterations)
    return Record(
      v: 1, kdf: "pbkdf2-sha256", iterations: PinLock.iterations,
      salt: Data(salt).base64EncodedString(), hash: hash.base64EncodedString(), fails: 0, waitMs: 0,
      waitFrom: 0, boot: "", monoFrom: 0)
  }

  // Equal bytes, compared in a time that doesn't depend on where they differ
  private func same(_ a: Data, _ b: Data) -> Bool {
    if a.count != b.count { return false }
    var diff: UInt8 = 0
    for i in 0..<a.count { diff |= a[a.startIndex + i] ^ b[b.startIndex + i] }
    return diff == 0
  }

  // What is left of the record's wait. Within the start it began in, by that start's clock; after
  // a restart, by the wall clock (one set back counts from now), and the wait moves onto the new
  // start's clock so the wall clock never counts again
  private func waitLeft(_ record: inout Record) throws -> Int64 {
    if record.waitMs <= 0 { return 0 }
    let now = boot()
    var elapsed: Int64
    if !now.isEmpty && record.boot == now {
      elapsed = max(0, mono() - record.monoFrom)
    } else {
      elapsed = min(record.waitMs, max(0, wall() - record.waitFrom))
      record.boot = now
      record.monoFrom = mono() - elapsed
      record.waitFrom = wall() - elapsed
      try write(record)
    }
    return max(0, record.waitMs - elapsed)
  }

  private func leftOf(_ record: Record, _ wait: Int64) -> Int {
    if wait > 0 { return 0 }
    return record.fails < PinLock.free ? PinLock.free - record.fails : 1
  }

  private func answer(_ ok: Bool, _ waitMs: Int64, _ left: Int) -> [String: Any] {
    return ["ok": ok, "waitMs": Double(waitMs), "left": left]
  }

  private let brokenAnswer: [String: Any] = ["ok": false, "waitMs": 0.0, "left": 0, "broken": true]

  // The check itself: wrong first, written down, then the hash
  private func check(_ pin: String) throws -> (answer: [String: Any], ok: Bool) {
    let loaded = try load()
    guard case .set(var record) = loaded else {
      if case .broken = loaded { return (brokenAnswer, false) }
      return (["ok": false, "set": false, "waitMs": 0.0, "left": 0], false)
    }
    if record.fails >= PinLock.maxFails { return (brokenAnswer, false) }
    let wait = try waitLeft(&record)
    if wait > 0 { return (answer(false, wait, 0), false) }
    if !PinLock.isPin(pin) { return (answer(false, 0, leftOf(record, 0)), false) }
    var counted = record
    counted.fails = record.fails + 1
    let next = PinLock.waitFor(counted.fails)
    counted.waitMs = next
    counted.waitFrom = next > 0 ? wall() : 0
    counted.boot = next > 0 ? boot() : ""
    counted.monoFrom = next > 0 ? mono() : 0
    try write(counted)
    guard let salt = Data(base64Encoded: record.salt), let expected = Data(base64Encoded: record.hash)
    else { return (brokenAnswer, false) }
    let hash = try hashOf(pin, salt: salt, iterations: record.iterations)
    if same(hash, expected) {
      var cleared = record
      cleared.fails = 0
      cleared.waitMs = 0
      cleared.waitFrom = 0
      cleared.boot = ""
      cleared.monoFrom = 0
      try write(cleared)
      return (answer(true, 0, PinLock.free), true)
    }
    return (answer(false, next, leftOf(counted, next)), false)
  }

  // MARK: what JavaScript may ask

  func status() throws -> [String: Any] {
    return try queue.sync {
      switch try load() {
      case .none:
        return ["set": false, "broken": false, "waitMs": 0.0, "left": PinLock.free]
      case .broken:
        return ["set": true, "broken": true, "waitMs": 0.0, "left": 0]
      case .set(var record):
        if record.fails >= PinLock.maxFails {
          return ["set": true, "broken": true, "waitMs": 0.0, "left": 0]
        }
        let wait = try waitLeft(&record)
        return [
          "set": true, "broken": false, "waitMs": Double(wait), "left": leftOf(record, wait)
        ]
      }
    }
  }

  // A new PIN, only where none is set (a damaged one is replaced only by forget)
  func set(_ pin: String) throws -> [String: Any] {
    return try queue.sync {
      if !PinLock.isPin(pin) { return ["ok": false, "reason": "invalid"] }
      if case .none = try load() {
        try write(try fresh(pin))
        return ["ok": true]
      }
      return ["ok": false, "reason": "set"]
    }
  }

  func verify(_ pin: String) throws -> [String: Any] {
    return try queue.sync { try check(pin).answer }
  }

  func change(_ current: String, _ next: String) throws -> [String: Any] {
    return try queue.sync {
      if !PinLock.isPin(next) { return ["ok": false, "reason": "invalid", "waitMs": 0.0, "left": 0] }
      let result = try check(current)
      if !result.ok { return result.answer }
      try write(try fresh(next))
      return answer(true, 0, PinLock.free)
    }
  }

  func remove(_ current: String) throws -> [String: Any] {
    return try queue.sync {
      let result = try check(current)
      if !result.ok { return result.answer }
      try CapyKeychain.delete(CapyKeychain.pinRecord)
      return answer(true, 0, PinLock.free)
    }
  }

  func forget() throws -> Bool {
    return try queue.sync {
      try CapyKeychain.delete(CapyKeychain.pinRecord)
      return true
    }
  }
}
