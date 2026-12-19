#!/usr/bin/env node
// Fails when anything of Capy could go into a backup again (0.0.2: the words and the worker's
// storage were in Android's Auto Backup and in iCloud backups). Run by `npm test`, so CI fails too.
//   node scripts/check-backup.js                  the config, the plugin and the iOS exclusion
//   node scripts/check-backup.js path/to/app.apk  also the merged manifest of a built APK (aapt2)
// Android: app.json's android.allowBackup is false, plugins/with-no-backup is in the plugins, and
// Expo's own evaluation of the config (`expo config --type introspect`, the manifest every prebuild
// writes) has allowBackup="false" with both rule files, which exclude every domain; a prebuilt
// android/ is checked the same way when it's there. iOS: the lock module marks Application Support
// and Documents excluded from backups when it's created.
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const root = path.join(__dirname, '..')
const problems = []
const fail = (text) => problems.push(text)
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')

const plugin = require('../plugins/with-no-backup')
const { ATTRIBUTES, CLOUD_DOMAINS } = plugin

// app.json
const app = JSON.parse(read('app.json')).expo
if (app.android?.allowBackup !== false) fail('app.json: expo.android.allowBackup must be false')
const plugins = (app.plugins || []).map((entry) => (Array.isArray(entry) ? entry[0] : entry))
if (!plugins.includes('./plugins/with-no-backup')) {
  fail('app.json: ./plugins/with-no-backup is missing from expo.plugins')
}

// The plugin's own values
if (ATTRIBUTES['android:allowBackup'] !== 'false') fail('with-no-backup: allowBackup is not false')
for (const domain of ['root', 'file', 'database', 'sharedpref', 'external']) {
  if (!CLOUD_DOMAINS.includes(domain)) fail(`with-no-backup: the ${domain} domain isn't excluded`)
}

function checkApplication(where, attributes) {
  if (attributes['android:allowBackup'] !== 'false') {
    fail(`${where}: android:allowBackup is "${attributes['android:allowBackup']}", not "false"`)
  }
  for (const name of ['android:fullBackupContent', 'android:dataExtractionRules']) {
    if (attributes[name] !== ATTRIBUTES[name]) fail(`${where}: ${name} is not ${ATTRIBUTES[name]}`)
  }
}

function checkRules(where, xml, sections) {
  for (const section of sections) {
    const body = section
      ? (xml.match(new RegExp(`<${section}>([\\s\\S]*?)</${section}>`)) || [])[1]
      : xml
    if (!body) {
      fail(`${where}: no <${section}> section`)
      continue
    }
    if (/<include\b/.test(body)) fail(`${where}: <${section || 'rules'}> includes something`)
    for (const domain of CLOUD_DOMAINS) {
      if (!new RegExp(`<exclude domain="${domain}" path="\\." */>`).test(body)) {
        fail(`${where}: <${section || 'rules'}> doesn't exclude the ${domain} domain`)
      }
    }
  }
}

// What every prebuild writes: Expo's evaluation of the config's mods
try {
  const out = execFileSync('npx', ['expo', 'config', '--type', 'introspect', '--json'], {
    cwd: root,
    encoding: 'utf8',
    timeout: 120000,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, EXPO_NO_TELEMETRY: '1' }
  })
  const config = JSON.parse(out.slice(out.indexOf('{')))
  const manifest = config._internal?.modResults?.android?.manifest
  const application = manifest?.manifest?.application?.[0]?.$
  if (!application) fail('expo config --type introspect: no AndroidManifest application')
  else checkApplication('the introspected AndroidManifest', application)
} catch (err) {
  fail(`expo config --type introspect failed: ${String(err.message || err).split('\n')[0]}`)
}

// A prebuilt android/ (gitignored), when there is one
const manifestFile = 'android/app/src/main/AndroidManifest.xml'
if (fs.existsSync(path.join(root, manifestFile))) {
  const xml = read(manifestFile)
  const tag = (xml.match(/<application\b[^>]*>/) || [''])[0]
  const attributes = {}
  for (const [, name, value] of tag.matchAll(/([\w:]+)="([^"]*)"/g)) attributes[name] = value
  checkApplication(manifestFile, attributes)
  const res = 'android/app/src/main/res/xml/'
  for (const [file, sections] of [
    ['capy_full_backup_content.xml', [null]],
    ['capy_data_extraction_rules.xml', ['cloud-backup', 'device-transfer']]
  ]) {
    if (!fs.existsSync(path.join(root, res + file))) fail(`${res + file} is missing`)
    else checkRules(res + file, read(res + file), sections)
  }
}

// A built APK's merged manifest (every library's manifest merged in), when one is given
const apk = process.argv[2]
if (apk) {
  const sdk = process.env.ANDROID_HOME || path.join(process.env.HOME || '', 'Library/Android/sdk')
  const tools = path.join(sdk, 'build-tools')
  const versions = fs.existsSync(tools) ? fs.readdirSync(tools).sort() : []
  const aapt2 = versions.length ? path.join(tools, versions[versions.length - 1], 'aapt2') : 'aapt2'
  const tree = execFileSync(aapt2, ['dump', 'xmltree', '--file', 'AndroidManifest.xml', apk], {
    encoding: 'utf8'
  })
  const tag = tree.slice(tree.indexOf('E: application'))
  const value = (name) =>
    (tag.match(
      new RegExp(`A: http://schemas.android.com/apk/res/android:${name}\\(0x[0-9a-f]+\\)=([^\\s]+)`)
    ) || [])[1]
  if (value('allowBackup') !== 'false') fail(`${apk}: allowBackup is ${value('allowBackup')}`)
  if (!value('fullBackupContent')) fail(`${apk}: no fullBackupContent`)
  if (!value('dataExtractionRules')) fail(`${apk}: no dataExtractionRules`)
}

// iOS: Application Support and Documents out of iCloud and computer backups
const swift = read('modules/capy-lock/ios/BackupExclusion.swift')
if (!/isExcludedFromBackup = true/.test(swift)) fail('BackupExclusion.swift no longer excludes')
for (const folder of ['.applicationSupportDirectory', '.documentDirectory']) {
  if (!swift.includes(folder)) fail(`BackupExclusion.swift: ${folder} isn't excluded`)
}
const lockModule = read('modules/capy-lock/ios/CapyLockModule.swift')
const onCreate = (lockModule.match(/OnCreate \{([\s\S]*?)\n {4}\}/) || [])[1] || ''
if (!onCreate.includes('BackupExclusion.apply()')) {
  fail('CapyLockModule.swift: OnCreate no longer calls BackupExclusion.apply()')
}

if (problems.length) {
  console.error('check-backup: Capy could go into a backup again:')
  for (const problem of problems) console.error('  - ' + problem)
  process.exit(1)
}
console.log('check-backup: nothing of Capy goes into a backup' + (apk ? ` (and ${apk})` : ''))
