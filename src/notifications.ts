// The app's one notification handler (expo-notifications' handler is global). Most notifications
// are local ones the phone schedules itself, such as a meeting's reminder; since 0.0.4 (item 17,
// src/push) a closed iPhone also gets pushes whose words its extension writes, with { roomId } as
// their data, and Android's Stay connected posts a room's new messages with { roomId }. Rule: a meeting's (data.kind === 'meeting') shows a banner with sound even
// with Capy in front; anything else is left to the app's own in-app banners while it is in front.
// A tapped notification opens what its data names: { screen, params } (a registered screen, e.g.
// 'meetings.Details' with { roomId, meetingId }), else a room ({ roomId } → the room's chat).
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
  // Capy opened by a tap on one
  Notifications.getLastNotificationResponseAsync()
    .then(open)
    .catch(() => {})
}
