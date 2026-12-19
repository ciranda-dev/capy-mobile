// Notifications while Capy is closed or behind other apps (mobile 0.0.4, item 17;
// NEXT-ROUND-MOBILE-0.0.4 §J), the way Holepunch said to build it, one way per platform:
// - iOS (./ios.ts, modules/capy-push): blind-push. A member's device asks the room's blind peer to
//   push a sealed Hypercore proof of what it just wrote, for each member who isn't online (capy-worker
//   push.js); the blind peer hands it to Capy's push gateway (blind-push-gateway-cli on the team's
//   VPS), which sends it through Firebase to Apple. The topic is opaque, the proof sealed, the words
//   written on the iPhone by the Notification Service Extension. Apple, Google and the gateway learn
//   that this iPhone gets a push for some room and when, never what, who or which room.
// - Android (./stay.ts, ./background.ts, modules/capy-stay): no Firebase at all. Stay connected in
//   the background keeps the worker alive with a foreground service and a wakelock, and new messages
//   become local notifications; calls ring as with Capy open.
// Both off until the person turns them on (Settings → Notifications). Never for a secure room, never
// for a muted one, Do not disturb kept, no room named while the privacy screen or Lock Capy hides
// names. Nothing goes to the system's call history, Siri, Spotlight or iCloud.
import { Platform } from 'react-native'
import * as ios from './ios'
import * as stay from './stay'
import * as background from './background'

export { usePushStatus } from './state'

export function init() {
  if (Platform.OS === 'ios') ios.init()
  if (Platform.OS === 'android') {
    stay.init()
    background.init()
  }
}

export const available = () => (Platform.OS === 'ios' ? ios.available() : stay.available())
export const turnOn = () => (Platform.OS === 'ios' ? ios.turnOn() : stay.turnOn())
export const turnOff = () =>
  Platform.OS === 'ios' ? ios.turnOff() : Promise.resolve(stay.turnOff())
