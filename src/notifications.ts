import * as Notifications from 'expo-notifications'
import { navigate } from './navigation'

let wired = false

export function initNotifications() {
  if (wired) return
  wired = true
  Notifications.setNotificationHandler({
    handleNotification: (notification) => {
      const meeting = notification.request.content.data?.kind === 'meeting'
      return Promise.resolve({
        shouldShowBanner: meeting,
        shouldShowList: meeting,
        shouldPlaySound: meeting,
        shouldSetBadge: false
      })
    }
  })
  const open = (response: Notifications.NotificationResponse | null) => {
    const data = (response?.notification.request.content.data || {}) as Record<string, any>
    if (typeof data.screen === 'string') navigate(data.screen, data.params || undefined)
    else if (typeof data.roomId === 'string') navigate('chat.Chat', { roomId: data.roomId })
  }
  Notifications.addNotificationResponseReceivedListener(open)
  Notifications.getLastNotificationResponseAsync()
    .then(open)
    .catch(() => {})
}
