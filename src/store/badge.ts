// 0.0.4 (item 20): the unread count on Capy's home-screen icon, from what the rooms store holds
// (unreadCount and unreadMentions, read to where the account says: a message read on another device
// of yours leaves here too, 15.13), by the rule in src/lib/badge.ts: a muted room counts only its
// mentions, a secure room nothing, nothing when all is read or nobody is signed in. Set a moment
// after the rooms or the read marks change (the changes of that moment in one call), never twice
// the same number, and again whenever Capy comes to the front. Nothing is set before the worker says
// who uses the phone, so a launch doesn't wipe the number first (on iOS the one the extension left,
// on Android the notifications a 0 would cancel). That moment is a JavaScript timer, which runs only
// while Capy is in front: behind other apps, React Native holds its timers until Capy is back, and
// with Capy closed none of this runs. Where it doesn't, each platform carries the same count its own
// way:
// - iPhone: iOS shows a badge only once notifications are allowed (the first count above zero asks
//   once). With Capy suspended or closed the number moves with the pushes (0.0.5): each count set
//   here is also written to the App Group's container (modules/capy-push writeBadge, only while the
//   extension has its table, on the phone only, out of backups), and the Notification Service
//   Extension adds one to it for each push it shows for a room's new messages (src/lib/badge.ts
//   badgeAfterPush) and writes it back. When Capy runs again (launched, or back in front) the exact
//   count goes back on the icon and in that file, so the two never drift. A push that comes while
//   Capy is in front changes only the file (the handler in src/notifications.ts sets no badge),
//   which is why it is written again then and as Capy leaves the front.
// - Android: there is no such extension, and nothing is written for one. setBadgeCountAsync goes
//   through ShortcutBadger, which writes the number where some makers' launchers read it (its code
//   knows Samsung's, Huawei's, Sony's, HTC's, LG's, ASUS's, OPPO's, vivo's, ZTE's, Xiaomi's older
//   MIUI and Nova); Android's own launchers since 8.0 (a Pixel's) read nothing of it and draw the
//   badge from Capy's notifications instead. With Capy behind other apps and Stay connected on (also
//   once it is swiped away from Recents, which leaves the process and the service running),
//   src/push/background.ts posts a room's new messages from a native timer, gives those
//   notifications numbers that add up to this count (lib/badge.ts `carry`) and sets it here too
//   (`sync`); with Stay connected off, or Capy stopped, nothing runs until Capy is opened. Nothing is
//   asked for: a launcher badge needs no permission, and with notifications not allowed none is set.
import { AppState, Platform } from 'react-native'
import * as Notifications from 'expo-notifications'
import * as settings from './settings'
import * as me from './me'
import {
  rooms,
  subscribe as onRooms,
  isMuted,
  unreadCount,
  unreadMentions,
  type Room
} from './rooms'
import { badgeCount, type BadgeRoom } from '../lib/badge'
import { push } from '../push/native'

const SETTLE_MS = 300
// What src/push/background.ts names its rooms' notifications, which go when the count reaches 0
export const ROOM_NOTICE = 'capy-room-'
// expo-notifications' name for a notification it didn't post: on Android, the ongoing ones of Capy's
// own foreground services (Stay connected, a call), which no cancel takes away
const FOREIGN = 'expo-notifications://foreign_notifications'

let wired = false
let timer: ReturnType<typeof setTimeout> | null = null
let shown: number | null = null // the number on the icon, as this run last set it
let kept: number | null = null // iOS: the count the extension adds to, as this run last wrote it
let asked = false
let allowed: boolean | null = null

export function init() {
  if (wired) return
  wired = true
  onRooms(soon)
  settings.subscribe(soon) // the read marks, the mutes
  me.subscribe(soon)
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      // iOS: while Capy was away the extension may have put another number on the icon and in its
      // file. Android's number moved only with this run's own calls (src/push/background.ts)
      if (Platform.OS === 'ios') {
        shown = null
        kept = null
      }
      soon()
    } else if (state === 'background') keepForPushes()
  })
  // iOS: a push shown while Capy is in front added one to the extension's file but not to the icon
  if (Platform.OS === 'ios') {
    Notifications.addNotificationReceivedListener(() => {
      kept = null
      soon()
    })
  }
  soon()
}

function soon() {
  if (timer) return
  timer = setTimeout(() => {
    timer = null
    sync().catch(() => {})
  }, SETTLE_MS)
}

// Whether the worker said who uses the phone (or that nobody does)
const known = () => me.snapshot().state !== 'boot'

// A room as the rule reads it
export function badgeRoomOf(room: Room): BadgeRoom {
  return {
    listed: room.name !== null && !room.broken,
    secure: room.secure !== null,
    muted: isMuted(room),
    unread: unreadCount(room),
    mentions: unreadMentions(room)
  }
}

// The rooms as the rule reads them
export function current(): number {
  if (!me.getMe()) return 0
  return badgeCount([...rooms.values()].map(badgeRoomOf))
}

// The count set now (also from src/push/background.ts, whose native timer runs with Capy in the
// back on Android), and on iOS written for the extension too (`keep`), whatever the permission
// says. Nothing before the worker says who uses the phone. On Android, expo-notifications'
// setBadgeCountAsync(0) also cancels every notification Capy has up (its BadgeHelper calls
// NotificationManager.cancelAll), a meeting's reminder or a ringing call's included: while someone
// is signed in, 0 waits there until nothing else is up (the rooms' notifications go with it anyway)
// and is tried again the next time the count changes or Capy comes to the front. Signed out, it
// goes at once: nothing of the account that left stays up
export async function sync(count = current()) {
  if (!known()) return
  keep(count)
  if (count === shown) return
  if (count > 0 && !(await canBadge())) return
  if (count === 0 && Platform.OS === 'android' && me.getMe() && !(await onlyRoomsUp())) return
  shown = count
  try {
    await Notifications.setBadgeCountAsync(count)
  } catch {
    shown = null
  }
}

// Android: whether nothing but the rooms' notifications (and the foreground services') is up
async function onlyRoomsUp() {
  try {
    const up = await Notifications.getPresentedNotificationsAsync()
    return up.every(({ request: { identifier } }) =>
      [ROOM_NOTICE, FOREIGN].some((start) => identifier.startsWith(start))
    )
  } catch {
    return false
  }
}

// iOS: the count the Notification Service Extension adds one to for each push it shows while Capy
// is closed. Only a build from 0.0.5 on has it (`push` is CapyPush, iOS's alone: null on Android,
// src/push/native.ts); the module writes it only while push is on (its table is there) and says so,
// and nothing is asked again until the count changes, Capy comes back to the front or the table is
// written (src/push/ios.ts)
function keep(count: number, again = false) {
  if (Platform.OS !== 'ios' || !push?.writeBadge || (!again && count === kept)) return
  try {
    push.writeBadge(count)
  } catch {}
  kept = count
}

// iOS: the exact count written for the extension now: as Capy leaves the front, and when the push's
// table has just been written. Nothing on Android
export function keepForPushes() {
  if (known()) keep(current(), true)
}

// Whether the phone lets Capy set its badge: iOS asks once (the system's own sheet), the first
// time there is something to show; Android needs no permission for a launcher badge and asks
// nothing, but sets none while notifications aren't allowed
async function canBadge() {
  if (allowed === true) return true
  try {
    const now = await Notifications.getPermissionsAsync()
    if (now.granted || now.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) {
      allowed = true
      return true
    }
    if (Platform.OS === 'android' || asked || !now.canAskAgain) return false
    asked = true
    const answer = await Notifications.requestPermissionsAsync({ ios: { allowBadge: true } })
    allowed = answer.granted
    return answer.granted
  } catch {
    return false
  }
}
