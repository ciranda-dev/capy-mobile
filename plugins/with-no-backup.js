// Auto Backup would upload the worker's storage and the sealed words; Android 12+ transfers ignore allowBackup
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
