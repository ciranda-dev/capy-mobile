const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { execFileSync } = require('child_process')
const { withDangerousMod, withXcodeProject } = require('expo/config-plugins')

const RELEASES = 'https://github.com/ciranda-dev/capy-watch/releases/download'
const SDKS = ['watchos', 'watchsimulator']
const DIR = 'CapyWatch'
const PHASE = 'Embed Capy for Apple Watch'

function pinned() {
  const { watch } = require('../package.json').capy
  if (!/^\d+\.\d+\.\d+$/.test(watch?.version || '')) {
    throw new Error('capy.watch.version is not a version')
  }
  for (const sdk of SDKS) {
    if (!/^[0-9a-f]{64}$/.test(watch.sha256?.[sdk] || '')) {
      throw new Error('capy.watch.sha256.' + sdk + ' is not a SHA-256')
    }
  }
  return watch.from ? { ...watch, from: path.resolve(__dirname, '..', watch.from) } : watch
}

function urlOf(base, version, sdk) {
  return `${base}/v${version}/CapyWatch-${version}-${sdk}.zip`
}

async function zipOf({ version, from }, sdk, base) {
  // a test build may take the zips from a folder, still checked against the pinned SHA-256
  if (from) return fs.readFileSync(path.join(from, `CapyWatch-${version}-${sdk}.zip`))
  const res = await fetch(urlOf(base, version, sdk))
  if (!res.ok) throw new Error(`Capy for Apple Watch ${version} (${sdk}): HTTP ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

// the zip as capy-watch's release built it, or no build at all
async function fetchApp(dir, watch, sdk, base = RELEASES) {
  const { version, sha256 } = watch
  const zip = await zipOf(watch, sdk, base)
  const hash = crypto.createHash('sha256').update(zip).digest('hex')
  if (hash !== sha256[sdk]) {
    throw new Error(`Capy for Apple Watch ${version} (${sdk}): SHA-256 ${hash}, not the pinned one`)
  }
  const out = path.join(dir, sdk)
  fs.rmSync(out, { recursive: true, force: true })
  fs.mkdirSync(out, { recursive: true })
  const file = path.join(dir, sdk + '.zip')
  fs.writeFileSync(file, zip)
  execFileSync('unzip', ['-q', file, '-d', out])
  fs.rmSync(file)
  if (!fs.existsSync(path.join(out, 'CapyWatch.app', 'Info.plist'))) {
    throw new Error(`Capy for Apple Watch ${version} (${sdk}): no CapyWatch.app in the zip`)
  }
  return path.join(out, 'CapyWatch.app')
}

// App Store Connect wants the watch app's version and build to be the iPhone app's
const SCRIPT = [
  'app="$TARGET_BUILD_DIR/$INFOPLIST_PATH"',
  'version=$(/usr/libexec/PlistBuddy -c "Print CFBundleShortVersionString" "$app")',
  'build=$(/usr/libexec/PlistBuddy -c "Print CFBundleVersion" "$app")',
  'sdk=watchos',
  '[ "$PLATFORM_NAME" = iphonesimulator ] && sdk=watchsimulator',
  'dest="$TARGET_BUILD_DIR/$CONTENTS_FOLDER_PATH/Watch"',
  'rm -rf "$dest/CapyWatch.app"',
  'mkdir -p "$dest"',
  `ditto "$PROJECT_DIR/${DIR}/$sdk/CapyWatch.app" "$dest/CapyWatch.app"`,
  'for plist in "$dest/CapyWatch.app/Info.plist" "$dest"/CapyWatch.app/PlugIns/*.appex/Info.plist; do',
  '  plutil -replace CFBundleShortVersionString -string "$version" "$plist"',
  '  plutil -replace CFBundleVersion -string "$build" "$plist"',
  'done'
].join('\n')

function withWatchFiles(config) {
  return withDangerousMod(config, [
    'ios',
    async (mod) => {
      const watch = pinned()
      const dir = path.join(mod.modRequest.platformProjectRoot, DIR)
      for (const sdk of SDKS) await fetchApp(dir, watch, sdk)
      return mod
    }
  ])
}

function withEmbedPhase(config) {
  return withXcodeProject(config, (mod) => {
    const project = mod.modResults
    const phases = project.hash.project.objects.PBXShellScriptBuildPhase || {}
    if (Object.values(phases).some((phase) => phase?.name === `"${PHASE}"`)) return mod
    project.addBuildPhase([], 'PBXShellScriptBuildPhase', PHASE, project.getFirstTarget().uuid, {
      shellPath: '/bin/sh',
      shellScript: SCRIPT
    })
    return mod
  })
}

module.exports = function withWatchApp(config) {
  config = withWatchFiles(config)
  return withEmbedPhase(config)
}
module.exports.fetchApp = fetchApp
module.exports.urlOf = urlOf
module.exports.SCRIPT = SCRIPT
