// Android's channel for the messages that come with Capy in the background (./background.ts), named
// in the app's language. Made before the notification permission is asked too: Android 13 shows its
// prompt only once a channel exists. Settings → Notifications → Sound off makes each notification
// silent (./background.ts); the channel itself sounds as the phone's settings for it say.
// Since 0.0.5 the channel allows the launcher's badge (./rules.ts messagesChannelOf): 0.0.4's
// `capy-messages` was made with showBadge false, and Android never changes a channel's badge, sound
// or importance once it exists, so the badge needs a channel of its own. The first time, it is made
// with what the person set for 0.0.4's (off, quieter, silent, vibrating), which then goes.
// Sources: Expo's expo-notifications docs (setNotificationChannelAsync, getNotificationChannelAsync,
// deleteNotificationChannelAsync; "Android 13+ ... prompt will not appear until at least one
// notification channel is created"; "After a channel has been created, you can modify only its
// name and description"); Android's NotificationChannel (setShowBadge, setSound, setImportance: "Only
// modifiable before the channel is submitted to NotificationManager.createNotificationChannel").
import * as Notifications from 'expo-notifications'
import { t } from '../i18n'
import { messagesChannelOf } from './rules'

export const CHANNEL = 'capy-messages-2'
const BEFORE = 'capy-messages' // 0.0.4's, made with showBadge false

let madeAs = '' // the name it was last made or renamed with, this run

export async function messagesChannel() {
  const name = t('New messages')
  if (madeAs === name) return
  const now = await Notifications.getNotificationChannelAsync(CHANNEL)
  if (now) {
    // Only the name follows the app's language: the rest is the person's, and Android's to keep
    if (now.name !== name) {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name,
        importance: now.importance
      })
    }
  } else {
    const before = await Notifications.getNotificationChannelAsync(BEFORE).catch(() => null)
    await Notifications.setNotificationChannelAsync(CHANNEL, messagesChannelOf(before, name))
    if (before) await Notifications.deleteNotificationChannelAsync(BEFORE).catch(() => {})
  }
  madeAs = name
}
