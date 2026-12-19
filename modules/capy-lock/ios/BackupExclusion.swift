import Foundation

enum BackupExclusion {
  static let folders: [FileManager.SearchPathDirectory] = [
    .applicationSupportDirectory, .documentDirectory,
  ]

  @discardableResult
  static func apply() -> [String: Bool] {
    let manager = FileManager.default
    var out: [String: Bool] = [:]
    for folder in folders {
      guard let url = manager.urls(for: folder, in: .userDomainMask).first else { continue }
      try? manager.createDirectory(at: url, withIntermediateDirectories: true)
      exclude(url)
      let children =
        (try? manager.contentsOfDirectory(
          at: url, includingPropertiesForKeys: nil, options: [])) ?? []
      for child in children { exclude(child) }
      out[url.lastPathComponent] = excluded(url)
    }
    return out
  }

  private static func exclude(_ url: URL) {
    var target = url
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    try? target.setResourceValues(values)
  }

  private static func excluded(_ url: URL) -> Bool {
    return (try? url.resourceValues(forKeys: [.isExcludedFromBackupKey]))?.isExcludedFromBackup
      ?? false
  }
}
