// Android: nothing of Google's push or logging can start in Capy (privacy first: no server, no
// telemetry). expo-notifications brings Firebase Cloud Messaging and expo-camera brings ML Kit's
// barcode scanner (the invite's QR code); their libraries merge these into the app's manifest:
// - FirebaseInitProvider, which would start a FirebaseApp at launch. Capy ships no
//   google-services.json, so it logs "FirebaseApp initialization unsuccessful" and stays off; it is
//   removed so it never tries, whatever a future dependency adds
// - FCM's services and its receiver of Google Play's pushes. Capy's notifications are local ones
//   the phone schedules itself (src/notifications.ts); it never asks for a push token
// - the datatransport runtime's backend discovery: Firebase and ML Kit hand their usage logs to
//   this runtime, which uploads them to Google through the backend it finds there. With no backend
//   the runtime deletes each batch on the phone ("Unknown backend …, deleting event batch"); on
//   the emulator the scanner's logs now end in "Transport backend 'cct' is not registered"
// - the code scanner's "barcode_ui" dependency, which makes Google Play services download its
//   scanner module when Capy is installed. Capy reads the invite's QR code with the ML Kit model
//   that ships inside the app (CameraView), never with Play services' scanner
// The permissions that go with them (and exact alarms, which Play keeps for alarm and calendar
// apps: meeting reminders are inexact) are blocked in app.json's android.blockedPermissions.
// Expo's config plugins (withAndroidManifest), as the Expo docs show them; `tools:node="remove"`
// is the Android manifest merger's own way to drop a library's component.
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
