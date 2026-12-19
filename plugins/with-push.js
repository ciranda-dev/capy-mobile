const fs = require('fs')
const path = require('path')
const {
  withDangerousMod,
  withEntitlementsPlist,
  withInfoPlist,
  withPodfileProperties,
  withXcodeProject
} = require('expo/config-plugins')
const { pushPlist, APP_GROUP, EXTENSION } = require('./push-config')

const SOURCE = path.join(__dirname, '..', 'modules', 'capy-push', 'notification-service')
const DEPLOYMENT_TARGET = '15.1'
// Firebase's Swift pods import the Objective-C ones, which static pods without use_frameworks need modular headers for
const PODS = [
  'FirebaseCore',
  'FirebaseCoreInternal',
  'FirebaseInstallations',
  'FirebaseMessaging',
  'GoogleDataTransport',
  'GoogleUtilities',
  'nanopb'
]
const MARK = '# capy push (plugins/with-push.js)'

module.exports = function withPush(config) {
  const plist = pushPlist(config)
  if (!plist) return config
  const root = config._internal?.projectRoot || process.cwd()
  config.ios = { ...config.ios, googleServicesFile: path.relative(root, plist) }

  config = withInfoPlist(config, (config) => {
    Object.assign(config.modResults, {
      CapyAppGroup: APP_GROUP,
      FirebaseAppDelegateProxyEnabled: false,
      FirebaseMessagingAutoInitEnabled: false,
      FirebaseDataCollectionDefaultEnabled: false
    })
    return config
  })

  config = withEntitlementsPlist(config, (config) => {
    const groups = config.modResults['com.apple.security.application-groups'] || []
    if (!groups.includes(APP_GROUP)) groups.push(APP_GROUP)
    config.modResults['com.apple.security.application-groups'] = groups
    return config
  })

  config = withPodfileProperties(config, (config) => {
    config.modResults['capy.push'] = 'true'
    return config
  })

  config = withDangerousMod(config, [
    'ios',
    (config) => {
      const ios = config.modRequest.platformProjectRoot
      const dir = path.join(ios, EXTENSION)
      fs.mkdirSync(dir, { recursive: true })
      for (const name of ['NotificationService.swift', 'Info.plist']) {
        fs.copyFileSync(path.join(SOURCE, name), path.join(dir, name))
      }
      fs.writeFileSync(path.join(dir, EXTENSION + '.entitlements'), entitlements())
      const podfile = path.join(ios, 'Podfile')
      fs.writeFileSync(podfile, addFirebasePods(fs.readFileSync(podfile, 'utf8')))
      return config
    }
  ])

  return withXcodeProject(config, (config) => {
    const project = config.modResults
    if (project.pbxTargetByName(EXTENSION)) return config
    const bundleId = config.ios.bundleIdentifier + '.NotificationService'
    const objects = project.hash.project.objects
    objects.PBXTargetDependency = objects.PBXTargetDependency || {}
    objects.PBXContainerItemProxy = objects.PBXContainerItemProxy || {}

    const files = ['NotificationService.swift', 'Info.plist', EXTENSION + '.entitlements']
    const group = project.addPbxGroup(files, EXTENSION, EXTENSION)
    const main = project.getFirstProject().firstProject.mainGroup
    project.addToPbxGroup(group.uuid, main)

    const target = project.addTarget(EXTENSION, 'app_extension', EXTENSION, bundleId)
    project.addBuildPhase(
      ['NotificationService.swift'],
      'PBXSourcesBuildPhase',
      'Sources',
      target.uuid
    )
    project.addBuildPhase([], 'PBXResourcesBuildPhase', 'Resources', target.uuid)
    project.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', target.uuid)

    const team = config.ios.appleTeamId
    const configurations = project.pbxXCBuildConfigurationSection()
    for (const key of Object.keys(configurations)) {
      const settings = configurations[key].buildSettings
      if (!settings || settings.PRODUCT_NAME !== `"${EXTENSION}"`) continue
      Object.assign(settings, {
        INFOPLIST_FILE: `${EXTENSION}/Info.plist`,
        CODE_SIGN_ENTITLEMENTS: `${EXTENSION}/${EXTENSION}.entitlements`,
        CODE_SIGN_STYLE: 'Automatic',
        IPHONEOS_DEPLOYMENT_TARGET: DEPLOYMENT_TARGET,
        TARGETED_DEVICE_FAMILY: '"1,2"',
        SWIFT_VERSION: '5.0',
        GENERATE_INFOPLIST_FILE: 'NO',
        MARKETING_VERSION: config.version,
        CURRENT_PROJECT_VERSION: config.ios.buildNumber || '1',
        CAPY_APP_GROUP: APP_GROUP,
        APPLICATION_EXTENSION_API_ONLY: 'YES'
      })
      if (team) settings.DEVELOPMENT_TEAM = team
    }
    if (team) project.addTargetAttribute('DevelopmentTeam', team, target)
    return config
  })
}

function addFirebasePods(text) {
  if (text.includes(MARK)) return text
  const lines = PODS.map((pod) => `  pod '${pod}', :modular_headers => true`).join('\n')
  const out = text.replace(/(\n\s*use_expo_modules!.*\n)/, `$1  ${MARK}\n${lines}\n`)
  if (!out.includes(MARK)) throw new Error('with-push: use_expo_modules! not in the Podfile')
  return out
}

function entitlements() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>com.apple.security.application-groups</key>
  <array>
    <string>${APP_GROUP}</string>
  </array>
</dict>
</plist>
`
}

module.exports.addFirebasePods = addFirebasePods
