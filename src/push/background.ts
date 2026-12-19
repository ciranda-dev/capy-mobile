// Android, Stay connected on and Capy behind other apps (./stay.ts): a room's new messages make one
// notification per room, replaced as more come ("3 new messages"), by the rules of ./rules.ts: never
// for a muted or secure room, never with Do not disturb, the room's name only when the privacy screen
// and Lock Capy don't hide it, never who wrote or what, and only for what came after Capy left the
// front (what was unread then was on screen). Capy back in front takes them all away. A tap opens
// the room (src/notifications.ts). The worker stays connected meanwhile because Stay connected keeps
// it running (src/worker/worklet.ts keepWorkerWhile), and the settle is woken natively: React
// Native runs no setTimeout in the background, and 0.0.4's waited for Capy to come back to the
// front, where nothing is posted.
// The icon's badge (0.0.5): Android's launchers draw it from these notifications (./channel.ts lets
// them), so each carries a number and together they add up to the app's count (src/lib/badge.ts
// `carry`: a Pixel's dot and "Capy has 3 notifications", and the number on the icon where a launcher
// shows one); a room read meanwhile on another device of yours has its notification taken away, one
// whose number changes with no new message is posted again silently, and the count goes to the
// launchers ShortcutBadger knows too (src/store/badge.ts `sync`). The rooms store is current when
// the settle runs: the worker's frames reach this thread in the background as they do in front.
// Source: Expo's expo-notifications docs (setNotificationChannelAsync, scheduleNotificationAsync
// with a channelId and the content's `badge`, getPresentedNotificationsAsync,
// dismissNotificationAsync, setBadgeCountAsync); Android's "Notification badges" ("Set custom
// notification count": NotificationCompat.Builder.setNumber, which expo-notifications sets from
// `badge`). Measured on a Pixel 9 emulator, Android 16.
import { AppState, Platform } from 'react-native'
import * as Notifications from 'expo-notifications'
import { rooms, subscribe as onRooms, isMuted, unreadCount } from '../store/rooms'
import { getMe } from '../store/me'
import * as badge from '../store/badge'
import { get as pref } from '../screens/settings/prefs'
import { lockOn } from '../lock/state'
import { t } from '../i18n'
import { wakeAfter } from '../worker/worklet'
import { carry, countOf, type Notice } from '../lib/badge'
import { staying } from './stay'
import { createNotices, noticeOf, type RoomFacts } from './rules'
import { CHANNEL, messagesChannel } from './channel'

const PREFIX = badge.ROOM_NOTICE
const SETTLE_MS = 800
const LANDS_MS = 3000 // a notification just posted may not be up yet: Android shows it a moment later

let wired = false
let settle: (() => void) | null = null // cancels the settle under way
let posting: Promise<void> | null = null
let again = false // something changed while a post went on
const notices = createNotices()
// room id -> the number its notification carries and when it was posted, oldest first
const up = new Map<string, { number: number; at: number }>()

export function init() {
  if (wired || Platform.OS !== 'android') return
  wired = true
  onRooms(soon)
  AppState.addEventListener('change', (state) => {
    if (state === 'active') clearAll()
    else if (state === 'background') leave()
  })
}

function soon() {
  if (settle || AppState.currentState === 'active') return
  settle = wakeAfter(() => {
    settle = null
    run()
  }, SETTLE_MS)
}

// One post at a time: the notifications up are what the last one left
function run() {
  if (posting) {
    again = true
    return
  }
  posting = post()
    .catch(() => {})
    .then(() => {
      posting = null
      if (again) {
        again = false
        soon()
      }
    })
}

const count = (n: number) =>
  n === 1 ? t('1 new message') : t('{count} new messages', { count: n })

function leave() {
  notices.leave([...rooms.values()].map((room) => ({ id: room.id, unread: unreadCount(room) })))
}

async function post() {
  if (AppState.currentState === 'active') return
  // Signed out (logged out, or this device removed) with Capy in the back: nothing of the rooms stays
  if (!getMe()) {
    clearAll()
    await badge.sync(0)
    return
  }
  const on = staying()
  if (!on) return
  const names = pref('privacyScreen') !== true && !lockOn()
  const dnd = pref('dnd') === true
  const sound = pref('sound') !== false
  const words = new Map<string, { title: string; body: string }>()
  const own = new Map<string, number>()
  const fresh: string[] = []
  for (const room of rooms.values()) {
    const facts: RoomFacts = {
      name: room.broken ? null : room.name,
      muted: isMuted(room),
      secure: room.secure !== null
    }
    const unread = unreadCount(room)
    own.set(room.id, countOf(badge.badgeRoomOf(room)))
    words.set(room.id, noticeOf({ room: facts, unread, names, capy: 'Capy', count }))
    const rules = { active: false, staying: on, dnd, room: facts }
    if (notices.next({ id: room.id, unread }, rules)) fresh.push(room.id)
  }
  // The ones the person swiped away from the shade are gone: they carry nothing any more
  const shown = await presented()
  if (shown) {
    for (const [id, { at }] of [...up]) {
      if (!shown.has(PREFIX + id) && Date.now() - at > LANDS_MS) up.delete(id)
    }
  }
  const list: Notice[] = []
  for (const [id, { number }] of up) {
    if (!fresh.includes(id)) list.push({ id, own: own.get(id) ?? 0, number, fresh: false })
  }
  for (const id of fresh) {
    list.push({ id, own: own.get(id) ?? 0, number: up.get(id)?.number ?? 0, fresh: true })
  }
  const plan = carry(badge.current(), list)
  for (const id of plan.gone) {
    up.delete(id)
    Notifications.dismissNotificationAsync(PREFIX + id).catch(() => {})
  }
  if (fresh.length > 0 || plan.again.length > 0) await messagesChannel()
  for (const id of fresh) {
    const number = plan.numbers.get(id)
    if (number === undefined) continue
    up.delete(id) // the newest goes last
    await show(id, number, sound, words.get(id)!)
  }
  for (const id of plan.again) await show(id, plan.numbers.get(id)!, false, words.get(id))
  await badge.sync()
}

// Posted, or posted again with its new number: silent unless it brings new messages
async function show(
  id: string,
  number: number,
  sound: boolean,
  words: { title: string; body: string } | undefined
) {
  if (!words || AppState.currentState === 'active') return // back in front meanwhile: none
  up.set(id, { number, at: Date.now() })
  await Notifications.scheduleNotificationAsync({
    identifier: PREFIX + id,
    content: { ...words, sound, badge: number, data: { roomId: id } },
    trigger: { channelId: CHANNEL }
  })
}

async function presented() {
  try {
    const all = await Notifications.getPresentedNotificationsAsync()
    return new Set(all.map((item) => item.request.identifier))
  } catch {
    return null
  }
}

// Also the ones an earlier run of Capy posted before Android ended it
function clearAll() {
  settle?.()
  settle = null
  up.clear()
  const ids = new Set(notices.back().map((id) => PREFIX + id))
  Notifications.getPresentedNotificationsAsync()
    .then((shown) => {
      for (const item of shown) {
        if (item.request.identifier.startsWith(PREFIX)) ids.add(item.request.identifier)
      }
    })
    .catch(() => {})
    .then(() => {
      for (const id of ids) Notifications.dismissNotificationAsync(id).catch(() => {})
    })
}
