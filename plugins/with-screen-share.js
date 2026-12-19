const fs = require('fs')
const path = require('path')
const {
  withDangerousMod,
  withEntitlementsPlist,
  withInfoPlist,
  withXcodeProject
} = require('expo/config-plugins')

const TARGET = 'CapyBroadcast'
const SOURCE = path.join(__dirname, '..', 'modules', 'capy-media', 'broadcast')
const DEPLOYMENT_TARGET = '15.1'

function groupOf(config) {
  return 'group.' + config.ios.bundleIdentifier
}

function plist(entries) {
  const body = Object.entries(entries)
    .map(([key, value]) => `\t<key>${key}</key>\n${valueOf(value, '\t')}`)
    .join('\n')
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n' +
    '<plist version="1.0">\n<dict>\n' +
    body +
    '\n</dict>\n</plist>\n'
  )
}

function valueOf(value, indent) {
  if (Array.isArray(value)) {
    const items = value.map((item) => valueOf(item, indent + '\t')).join('\n')
    return `${indent}<array>\n${items}\n${indent}</array>`
  }
  if (value && typeof value === 'object') {
    const items = Object.entries(value)
      .map(([key, item]) => `${indent}\t<key>${key}</key>\n${valueOf(item, indent + '\t')}`)
      .join('\n')
    return `${indent}<dict>\n${items}\n${indent}</dict>`
  }
  return `${indent}<string>${value}</string>`
}

function withAppGroup(config) {
  const group = groupOf(config)
  config = withEntitlementsPlist(config, (mod) => {
    const key = 'com.apple.security.application-groups'
    const groups = new Set(mod.modResults[key] || [])
    groups.add(group)
    mod.modResults[key] = [...groups]
    return mod
  })
  return withInfoPlist(config, (mod) => {
    mod.modResults.CapyAppGroup = group
    return mod
  })
}

// App Store Connect refuses an extension whose version and build differ from the app's
function infoPlistOf(config) {
  return plist({
    CFBundleDevelopmentRegion: '$(DEVELOPMENT_LANGUAGE)',
    CFBundleDisplayName: config.name || 'Capy',
    CFBundleExecutable: '$(EXECUTABLE_NAME)',
    CFBundleIdentifier: '$(PRODUCT_BUNDLE_IDENTIFIER)',
    CFBundleInfoDictionaryVersion: '6.0',
    CFBundleName: '$(PRODUCT_NAME)',
    CFBundlePackageType: '$(PRODUCT_BUNDLE_PACKAGE_TYPE)',
    CFBundleShortVersionString: config.version,
    CFBundleVersion: String(config.ios?.buildNumber || '1'),
    CapyAppGroup: groupOf(config),
    NSExtension: {
      NSExtensionPointIdentifier: 'com.apple.broadcast-services-upload',
      NSExtensionPrincipalClass: '$(PRODUCT_MODULE_NAME).SampleHandler',
      RPBroadcastProcessMode: 'RPBroadcastProcessModeSampleBuffer'
    }
  })
}

function entitlementsOf(config) {
  return plist({ 'com.apple.security.application-groups': [groupOf(config)] })
}

function withExtensionFiles(config) {
  return withDangerousMod(config, [
    'ios',
    (mod) => {
      const dir = path.join(mod.modRequest.platformProjectRoot, TARGET)
      fs.mkdirSync(dir, { recursive: true })
      fs.copyFileSync(
        path.join(SOURCE, 'SampleHandler.swift'),
        path.join(dir, 'SampleHandler.swift')
      )
      fs.writeFileSync(path.join(dir, TARGET + '-Info.plist'), infoPlistOf(mod))
      fs.writeFileSync(path.join(dir, TARGET + '.entitlements'), entitlementsOf(mod))
      return mod
    }
  ])
}

function withExtensionTarget(config) {
  return withXcodeProject(config, (mod) => {
    const project = mod.modResults
    if (project.pbxTargetByName(TARGET)) return mod
    const objects = project.hash.project.objects
    // the xcode package writes these sections only when they exist, and an Expo project has none
    objects.PBXTargetDependency = objects.PBXTargetDependency || {}
    objects.PBXContainerItemProxy = objects.PBXContainerItemProxy || {}

    const files = ['SampleHandler.swift', TARGET + '-Info.plist', TARGET + '.entitlements']
    const group = project.addPbxGroup(files, TARGET, TARGET)
    project.addToPbxGroup(group.uuid, project.getFirstProject().firstProject.mainGroup)
    tidy(project, group)

    const target = project.addTarget(
      TARGET,
      'app_extension',
      TARGET,
      mod.ios.bundleIdentifier + '.broadcast'
    )
    const product = objects.PBXFileReference[target.pbxNativeTarget.productReference]
    for (const key of Object.keys(product || {})) {
      if (product[key] === undefined) delete product[key]
    }
    project.addBuildPhase(['SampleHandler.swift'], 'PBXSourcesBuildPhase', 'Sources', target.uuid)
    project.addBuildPhase([], 'PBXResourcesBuildPhase', 'Resources', target.uuid)
    project.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', target.uuid)

    let team = null
    const configurations = project.pbxXCBuildConfigurationSection()
    for (const key of Object.keys(configurations)) {
      const settings = configurations[key]?.buildSettings
      if (settings?.DEVELOPMENT_TEAM && settings.PRODUCT_NAME !== `"${TARGET}"`) {
        team = settings.DEVELOPMENT_TEAM
      }
    }
    for (const key of Object.keys(configurations)) {
      const settings = configurations[key]?.buildSettings
      if (!settings || settings.PRODUCT_NAME !== `"${TARGET}"`) continue
      Object.assign(settings, {
        APPLICATION_EXTENSION_API_ONLY: 'YES',
        CLANG_ENABLE_MODULES: 'YES',
        CODE_SIGN_ENTITLEMENTS: `${TARGET}/${TARGET}.entitlements`,
        CODE_SIGN_STYLE: 'Automatic',
        CURRENT_PROJECT_VERSION: String(mod.ios?.buildNumber || '1'),
        GENERATE_INFOPLIST_FILE: 'NO',
        IPHONEOS_DEPLOYMENT_TARGET: DEPLOYMENT_TARGET,
        MARKETING_VERSION: mod.version,
        SWIFT_VERSION: '5.0',
        TARGETED_DEVICE_FAMILY: '"1,2"'
      })
      if (team) settings.DEVELOPMENT_TEAM = team
    }
    return mod
  })
}

function tidy(project, group) {
  const objects = project.hash.project.objects
  const refs = new Set(group.pbxGroup.children.map((child) => child.value))
  for (const ref of refs) {
    const file = objects.PBXFileReference[ref]
    if (!file) continue
    for (const key of Object.keys(file)) if (file[key] === undefined) delete file[key]
    if (file.lastKnownFileType === 'unknown') file.lastKnownFileType = 'text.plist.entitlements'
  }
  for (const key of Object.keys(objects.PBXBuildFile)) {
    const entry = objects.PBXBuildFile[key]
    if (typeof entry !== 'object' || !refs.has(entry.fileRef)) continue
    if (/\.swift$/.test(entry.fileRef_comment || '')) continue
    delete objects.PBXBuildFile[key]
    delete objects.PBXBuildFile[key + '_comment']
  }
}

module.exports = function withScreenShare(config) {
  config = withAppGroup(config)
  config = withExtensionFiles(config)
  return withExtensionTarget(config)
}
module.exports.infoPlistOf = infoPlistOf
module.exports.entitlementsOf = entitlementsOf
