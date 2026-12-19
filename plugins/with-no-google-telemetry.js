const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins')

const REMOVED = {
  provider: ['com.google.firebase.provider.FirebaseInitProvider'],
  service: [
    'expo.modules.notifications.service.ExpoFirebaseMessagingService',
    'com.google.firebase.messaging.FirebaseMessagingService',
    'com.google.android.datatransport.runtime.backends.TransportBackendDiscovery'
  ],
  receiver: ['com.google.firebase.iid.FirebaseInstanceIdReceiver'],
  'meta-data': ['com.google.mlkit.vision.DEPENDENCIES']
}

module.exports = function withNoGoogleTelemetry(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = AndroidConfig.Manifest.ensureToolsAvailable(config.modResults)
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(manifest)
    for (const [kind, names] of Object.entries(REMOVED)) {
      const list = (application[kind] = application[kind] || [])
      for (const name of names) {
        if (list.some((item) => item.$['android:name'] === name)) continue
        list.push({ $: { 'android:name': name, 'tools:node': 'remove' } })
      }
    }
    return config
  })
}
