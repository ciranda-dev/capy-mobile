// The ring's notification, while a call rings with Capy out of sight (the desktop's ring.js: "With
// the window in the back, a system notification says so too"). Only while Capy runs (a closed
// iPhone's push is src/push's, and says only that a call started), so this is a local notification
// the phone posts itself, and
// only once notifications were allowed (nothing is asked from a ring). It makes no sound of its
// own: the ring plays (CapyRinger), and the system's Do Not Disturb or a Focus filters the banner
// as it does every app's. A tap opens Capy, where the ring has Join and Decline. Source: Expo's
// expo-notifications docs (scheduleNotificationAsync with a null trigger or a channelId,
// setNotificationChannelAsync, dismissNotificationAsync); the Pear docs don't cover notifications.
import { Platform } from 'react-native'
import * as Notifications from 'expo-notifications'
import { t } from '../../../i18n'

const ID = 'capy-ring'
const CHANNEL = 'capy-ring'

let shown = 0 // which show() is the latest: a hide() meanwhile wins over a show() still going
let channelMade = false

async function channel() {
  if (Platform.OS !== 'android' || channelMade) return
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: t('Calls that ring'),
    importance: Notifications.AndroidImportance.HIGH,
    // the ring plays and vibrates by itself, as far as the phone allows
    sound: null,
    enableVibrate: false,
    vibrationPattern: null,
    showBadge: false
  })
  channelMade = true
}

export async function show({
  title,
  body,
  roomId
}: {
  title: string
  body: string
  roomId: string
}) {
  const turn = ++shown
  try {
    const { granted } = await Notifications.getPermissionsAsync()
    if (!granted || turn !== shown) return
    await channel()
    await Notifications.scheduleNotificationAsync({
      identifier: ID,
      content: { title, body, sound: false, data: { kind: 'ring', roomId } },
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null
    })
    if (turn !== shown) await Notifications.dismissNotificationAsync(ID)
  } catch (err) {
    console.warn('ring notification:', err)
  }
}

export function hide() {
  shown++
  Notifications.dismissNotificationAsync(ID).catch(() => {})
}
