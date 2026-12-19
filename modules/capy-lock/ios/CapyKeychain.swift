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

  // Keychain items outlive the app but UserDefaults don't, so no mark means an earlier install's items go
  static func forgetOtherInstalls() {
    let defaults = UserDefaults.standard
    if defaults.bool(forKey: installMark) { return }
    try? delete(pinRecord)
    try? delete(sealKey)
    defaults.set(true, forKey: installMark)
  }
}
