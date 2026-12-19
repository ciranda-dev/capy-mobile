// The Keychain items of the lock module: generic passwords of the service below, readable only on
// this iPhone and only once it was unlocked (…ThisDeviceOnly: never in a backup, never moved to
// another phone). Security framework's SecItem calls, as Apple's "Storing Keys in the Keychain"
// shows them.
import Foundation
import Security

enum CapyKeychainError: Error {
  case failed(OSStatus)
}

enum CapyKeychain {
  static let service = "dev.ciranda.capy.lock"
  static let pinRecord = "pin-record"
  static let sealKey = "seal-key"
  private static let installMark = "dev.ciranda.capy.lock.install"

  private static func query(_ account: String) -> [String: Any] {
    return [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account
    ]
  }

  // The item's bytes, nil when there is none; throws when the Keychain can't answer (the phone
  // still locked since it started, say)
  static func read(_ account: String) throws -> Data? {
    var item = query(account)
    item[kSecReturnData as String] = true
    item[kSecMatchLimit as String] = kSecMatchLimitOne
    var result: AnyObject?
    let status = SecItemCopyMatching(item as CFDictionary, &result)
    if status == errSecItemNotFound { return nil }
    guard status == errSecSuccess else { throw CapyKeychainError.failed(status) }
    return result as? Data
  }

  // Written whole: the item is replaced, or made (the Keychain's own write is atomic)
  static func write(_ account: String, _ data: Data, whenUnlocked: Bool) throws {
    let access =
      whenUnlocked
      ? kSecAttrAccessibleWhenUnlockedThisDeviceOnly : kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
    let update: [String: Any] = [
      kSecValueData as String: data,
      kSecAttrAccessible as String: access
    ]
    var status = SecItemUpdate(query(account) as CFDictionary, update as CFDictionary)
    if status == errSecItemNotFound {
      var item = query(account)
      item[kSecValueData as String] = data
      item[kSecAttrAccessible as String] = access
      status = SecItemAdd(item as CFDictionary, nil)
    }
    guard status == errSecSuccess else { throw CapyKeychainError.failed(status) }
  }

  static func delete(_ account: String) throws {
    let status = SecItemDelete(query(account) as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else {
      throw CapyKeychainError.failed(status)
    }
  }

  // The app's own preferences go with the app; the Keychain doesn't. No mark: this is a new
  // install, and what an earlier one left (a PIN that locked a Capy whose rooms are gone, a seal
  // key for files that are gone) is removed before anything reads it
  static func forgetOtherInstalls() {
    let defaults = UserDefaults.standard
    if defaults.bool(forKey: installMark) { return }
    try? delete(pinRecord)
    try? delete(sealKey)
    defaults.set(true, forKey: installMark)
  }
}
