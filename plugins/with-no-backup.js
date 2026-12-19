// Android: nothing of Capy goes into a backup. Auto Backup (on by default, `allowBackup="true"` with
// no rules) uploads the app's files folder to the person's Google Drive while the app's data stays
// under 25 MB, and that folder holds the worker's storage (`files/app-storage`, the rooms'
// `files/pear-runtime/corestore`) and the words file (`app-storage/identity-mnemonic.sealed` since
// 0.0.3, sealed by the Keystore; `identity-mnemonic.txt` before), and the
// settings file with the drafts. So:
//  - `android:allowBackup="false"`: no cloud backup and no `adb backup` (Android 11 and earlier);
//  - `android:fullBackupContent`: the same, as rules that exclude every domain, for a system that
//    reads the rules all the same;
//  - `android:dataExtractionRules` (Android 12 and later, where allowBackup="false" no longer stops
//    a device-to-device transfer): every domain excluded from the cloud backup and from the
//    transfer to a new phone.
// `tools:replace` keeps a library's manifest from bringing any of them back in the merge. The
// identity comes back to a new phone from the 24 words or a link from another device, never from a
// backup. Sources: Android's "Back up user data with Auto Backup" and "Behavior changes: apps
// targeting Android 12" (data extraction rules), Expo's config plugins (withAndroidManifest,
// withDangerousMod). scripts/check-backup.js fails `npm test` if any of it goes.
const fs = require('fs')
const path = require('path')
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins')

const CLOUD_DOMAINS = [
  'root',
  'file',
  'database',
  'sharedpref',
  'external',
  'device_root',
  'device_file',
  'device_database',
  'device_sharedpref'
]

const excludes = (indent) =>
  CLOUD_DOMAINS.map((domain) => `${indent}<exclude domain="${domain}" path="." />`).join('\n')

const FULL_BACKUP = `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by plugins/with-no-backup.js: nothing of Capy goes into a backup -->
<full-backup-content>
${excludes('  ')}
</full-backup-content>
`

const EXTRACTION = `<?xml version="1.0" encoding="utf-8"?>
<!-- Written by plugins/with-no-backup.js: nothing of Capy goes into a backup or to another phone -->
<data-extraction-rules>
  <cloud-backup>
${excludes('    ')}
  </cloud-backup>
  <device-transfer>
${excludes('    ')}
  </device-transfer>
</data-extraction-rules>
`

const ATTRIBUTES = {
  'android:allowBackup': 'false',
  'android:fullBackupContent': '@xml/capy_full_backup_content',
  'android:dataExtractionRules': '@xml/capy_data_extraction_rules'
}

module.exports = function withNoBackup(config) {
  config = withDangerousMod(config, [
    'android',
    async (config) => {
      const dir = path.join(config.modRequest.platformProjectRoot, 'app/src/main/res/xml')
      await fs.promises.mkdir(dir, { recursive: true })
      await fs.promises.writeFile(path.join(dir, 'capy_full_backup_content.xml'), FULL_BACKUP)
      await fs.promises.writeFile(path.join(dir, 'capy_data_extraction_rules.xml'), EXTRACTION)
      return config
    }
  ])
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest
    manifest.$['xmlns:tools'] = manifest.$['xmlns:tools'] || 'http://schemas.android.com/tools'
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults)
    Object.assign(application.$, ATTRIBUTES)
    const replaced = new Set(
      String(application.$['tools:replace'] || '')
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean)
    )
    for (const name of Object.keys(ATTRIBUTES)) replaced.add(name)
    application.$['tools:replace'] = [...replaced].join(',')
    return config
  })
}

module.exports.ATTRIBUTES = ATTRIBUTES
module.exports.CLOUD_DOMAINS = CLOUD_DOMAINS
