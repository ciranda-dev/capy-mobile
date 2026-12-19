// iOS: nothing of Capy goes into an iCloud or a computer backup. Both of the app's folders that a
// backup takes hold what must never leave this iPhone:
//  - Library/Application Support: bare-storage's persistent directory, the worker's whole storage
//    (pear-runtime/corestore with the rooms, app-storage with the 24 words, sealed since 0.0.3,
//    the device's keys and every room's message keys);
//  - Documents: the settings file (drafts, the error log) and the models QVAC downloads.
// Each is marked isExcludedFromBackup (Apple's "Optimizing Your App's Data for iCloud Backup"): set
// on a directory, it keeps the directory and everything in it out, files made later included. It is
// set again at every start (Apple: some file operations reset it), from the lock module's OnCreate,
// before the worker starts. The identity comes back to a new iPhone from the 24 words or a link from
// another device, never from a backup. scripts/check-backup.js fails `npm test` if this goes.
import Foundation

enum BackupExclusion {
  static let folders: [FileManager.SearchPathDirectory] = [
    .applicationSupportDirectory, .documentDirectory,
  ]

  // Marks each folder (made first if it isn't there yet) and its first level; answers, per
  // folder, whether it reads as excluded now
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
