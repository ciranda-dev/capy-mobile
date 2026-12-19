import { AppState, Platform } from 'react-native'
import * as Notifications from 'expo-notifications'
import * as settings from './settings'
import * as me from './me'
import { rooms, subscribe as onRooms, type Room } from './rooms'
import { isMuted } from './roomPrefs'
import { unreadCount, unreadMentions } from './roomList'
import { badgeCount, type BadgeRoom } from '../lib/badge'
import { push } from '../push/native'

const SETTLE_MS = 300
export const ROOM_NOTICE = 'capy-room-'
const FOREIGN = 'expo-notifications://foreign_notifications'

let wired = false
let timer: ReturnType<typeof setTimeout> | null = null
let shown: number | null = null
let kept: number | null = null
let asked = false
let allowed: boolean | null = null

export function init() {
  if (wired) return
  wired = true
  onRooms(soon)
  settings.subscribe(soon)
  me.subscribe(soon)
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      if (Platform.OS === 'ios') {
        shown = null
        kept = null
      }
      soon()
    } else if (state === 'background') keepForPushes()
  })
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

const known = () => me.snapshot().state !== 'boot'

export function badgeRoomOf(room: Room): BadgeRoom {
  return {
    listed: room.name !== null && !room.broken,
    secure: room.secure !== null,
    muted: isMuted(room),
    unread: unreadCount(room),
    mentions: unreadMentions(room)
  }
}

export function current(): number {
  if (!me.getMe()) return 0
  return badgeCount([...rooms.values()].map(badgeRoomOf))
}

// Android's setBadgeCountAsync(0) cancels every notification Capy has up, so 0 waits until none else is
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

function keep(count: number, again = false) {
  if (Platform.OS !== 'ios' || !push?.writeBadge || (!again && count === kept)) return
  try {
    push.writeBadge(count)
  } catch {}
  kept = count
}

export function keepForPushes() {
  if (known()) keep(current(), true)
}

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
