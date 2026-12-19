import { Platform } from 'react-native'
import * as Notifications from 'expo-notifications'
import { t } from '../../../i18n'

const ID = 'capy-ring'
const CHANNEL = 'capy-ring'

let shown = 0
let channelMade = false

async function channel() {
  if (Platform.OS !== 'android' || channelMade) return
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: t('Calls that ring'),
    importance: Notifications.AndroidImportance.HIGH,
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
