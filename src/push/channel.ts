// Android never changes a channel's badge, sound or importance once it exists, so the badge needs a new one
import * as Notifications from 'expo-notifications'
import { t } from '../i18n'
import { messagesChannelOf } from './rules'

export const CHANNEL = 'capy-messages-2'
const BEFORE = 'capy-messages'

let madeAs = ''

export async function messagesChannel() {
  const name = t('New messages')
  if (madeAs === name) return
  const now = await Notifications.getNotificationChannelAsync(CHANNEL)
  if (now) {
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
