// Android puts a call in a small window only for an activity that says it can (modules/capy-media CapyPip)
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins')

// without these the activity is made again on the way into the small window, and the call screen with it
const CHANGES = ['screenSize', 'smallestScreenSize', 'screenLayout', 'orientation']

function pictureInPicture(activity) {
  activity.$['android:supportsPictureInPicture'] = 'true'
  const changes = new Set((activity.$['android:configChanges'] || '').split('|').filter(Boolean))
  for (const change of CHANGES) changes.add(change)
  activity.$['android:configChanges'] = [...changes].join('|')
  return activity
}

module.exports = function withPictureInPicture(config) {
  return withAndroidManifest(config, (config) => {
    pictureInPicture(AndroidConfig.Manifest.getMainActivityOrThrow(config.modResults))
    return config
  })
}
module.exports.pictureInPicture = pictureInPicture
