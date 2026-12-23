import { AppState, Platform } from 'react-native'
import * as Notifications from 'expo-notifications'
import { roomTitle, rooms, subscribe as onRooms } from '../store/rooms'
import { isMuted } from '../store/roomPrefs'
import { unreadCount } from '../store/roomList'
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
const LANDS_MS = 3000

let wired = false
let settle: (() => void) | null = null
let posting: Promise<void> | null = null
let again = false
const notices = createNotices()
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
      name: room.broken || room.name === null ? null : roomTitle(room),
      muted: isMuted(room),
      secure: room.secure !== null
    }
    const unread = unreadCount(room)
    own.set(room.id, countOf(badge.badgeRoomOf(room)))
    words.set(room.id, noticeOf({ room: facts, unread, names, capy: 'Capy', count }))
    const rules = { active: false, staying: on, dnd, room: facts }
    if (notices.next({ id: room.id, unread }, rules)) fresh.push(room.id)
  }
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
    up.delete(id)
    await show(id, number, sound, words.get(id)!)
  }
  for (const id of plan.again) await show(id, plan.numbers.get(id)!, false, words.get(id))
  await badge.sync()
}

async function show(
  id: string,
  number: number,
  sound: boolean,
  words: { title: string; body: string } | undefined
) {
  if (!words || AppState.currentState === 'active') return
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
