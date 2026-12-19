// What the worker asks main to seal on a computer (capy-worker's seal.js: a secure room's
// room.json, a linked device's device-identity.json; 0.0.3: the 24 words, words.js), sealed here instead: AES-GCM (CryptoKit)
// under a 256-bit key made on this iPhone the first time and kept in the Keychain, never in a
// backup and never on another phone. A file sealed here opens only on this iPhone, with this
// install of Capy: copied anywhere else it is nobody's (the worker then treats it as gone).
import CryptoKit
import Foundation

enum CapySeal {
  private static let lock = NSLock()

  private static func key() throws -> SymmetricKey {
    lock.lock()
    defer { lock.unlock() }
    if let data = try CapyKeychain.read(CapyKeychain.sealKey), data.count == 32 {
      return SymmetricKey(data: data)
    }
    let made = SymmetricKey(size: .bits256)
    let bytes = made.withUnsafeBytes { Data($0) }
    try CapyKeychain.write(CapyKeychain.sealKey, bytes, whenUnlocked: false)
    return made
  }

  static func seal(_ text: String) -> String? {
    guard let data = text.data(using: .utf8), let key = try? key() else { return nil }
    guard let box = try? AES.GCM.seal(data, using: key), let combined = box.combined else {
      return nil
    }
    return combined.base64EncodedString()
  }

  static func open(_ sealed: String) -> String? {
    guard let data = Data(base64Encoded: sealed), let key = try? key() else { return nil }
    guard let box = try? AES.GCM.SealedBox(combined: data),
      let plain = try? AES.GCM.open(box, using: key)
    else { return nil }
    return String(data: plain, encoding: .utf8)
  }
}
