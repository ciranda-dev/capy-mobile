// Google Play keeps exact alarms for alarm and calendar apps, so Android 12+ reminders may ring late
import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'
import { File, Paths } from 'expo-file-system'
import * as settings from '../../store/settings'
import { t } from '../../i18n'
import type { Item } from './sane'
import { roomName, subscribe, upcomingItems, isLoaded } from './state'
import { timeRange } from './time'
import { lockOn } from '../../lock/state'
import { isSharing, onSharing } from '../../store/sharing'

const PREFIX = 'meeting:'
const CHANNEL = 'meetings'
const LATE = 60 * 1000
const MAX_PENDING = 48 // iOS keeps 64 pending local notifications per app; the rest is Capy's margin
const KEEP = 3 * 24 * 60 * 60 * 1000

let fired: Record<string, number> = {}
const store = (() => {
  try {
    return new File(Paths.document, 'capy-meeting-reminders.json')
  } catch {
    return null
  }
})()
try {
  if (store?.exists) fired = JSON.parse(store.textSync()) || {}
} catch {
  fired = {}
}

function keep() {
  const now = Date.now()
  for (const [key, at] of Object.entries(fired)) if (at < now - KEEP) delete fired[key]
  try {
    store?.write(JSON.stringify(fired))
  } catch {}
}

export function leadMinutes() {
  const value = String(settings.get('meetingReminder') ?? '10')
  return value === 'off' ? null : Number(value)
}

function idOf(item: Item) {
  return PREFIX + item.roomId + ':' + item.meetingId + '@' + item.occurrence
}

function contentOf(item: Item, lead: number): Notifications.NotificationContentInput {
  if (lockOn()) {
    return {
      title: 'Capy',
      body: '',
      sound: settings.get('sound') !== false ? 'default' : false,
      data: { kind: 'meeting', screen: 'tab/upcoming' }
    }
  }
  const hidden = settings.get('privacyScreen') === true || isSharing()
  const title =
    lead <= 0
      ? t('{title} is starting', { title: item.title })
      : t('{title} starts in {count} min', { title: item.title, count: lead })
  return {
    title: hidden ? t('Meeting reminder') : title,
    body: hidden ? '' : roomName(item.roomId) + ' · ' + timeRange(item),
    sound: settings.get('sound') !== false ? 'default' : false,
    data: {
      kind: 'meeting',
      screen: 'meetings.Details',
      params: { roomId: item.roomId, meetingId: item.meetingId, occurrence: item.occurrence }
    }
  }
}

let channelMade = false
async function channel() {
  if (Platform.OS !== 'android' || channelMade) return
  await Notifications.setNotificationChannelAsync(CHANNEL, {
    name: t('Meeting reminders'),
    importance: Notifications.AndroidImportance.HIGH
  })
  channelMade = true
}

let asked = false
async function allowed() {
  const now = await Notifications.getPermissionsAsync()
  if (now.granted || now.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) {
    return true
  }
  if (asked || !now.canAskAgain) return false
  asked = true
  const answer = await Notifications.requestPermissionsAsync()
  return answer.granted
}

let running = false
let again = false

export async function sync() {
  if (running) {
    again = true
    return
  }
  running = true
  try {
    await syncOnce()
  } catch (err) {
    console.warn('meeting reminders:', err)
  } finally {
    running = false
    if (again) {
      again = false
      sync()
    }
  }
}

async function syncOnce() {
  const lead = leadMinutes()
  const off = lead === null || settings.get('dnd') === true
  const scheduled = (await Notifications.getAllScheduledNotificationsAsync()).filter((request) =>
    request.identifier.startsWith(PREFIX)
  )
  if (off) {
    for (const request of scheduled) {
      await Notifications.cancelScheduledNotificationAsync(request.identifier)
    }
    return
  }
  if (!isLoaded()) return
  const now = Date.now()
  const wanted = new Map<string, { item: Item; at: number; key: string }>()
  for (const item of upcomingItems()) {
    if (item.cancelled || item.answer === 'no' || item.callId) continue
    const at = item.start - lead * 60000
    if (now > item.start + LATE || now >= item.end) continue
    const id = idOf(item)
    const key = id + '@' + lead + '@' + item.start
    if (at <= now && fired[key]) continue
    wanted.set(id, { item, at, key })
    if (wanted.size >= MAX_PENDING) break
  }
  for (const request of scheduled) {
    const want = wanted.get(request.identifier)
    const was = (request.content.data as any)?.key
    if (!want || was !== want.key || request.content.title !== contentOf(want.item, lead).title) {
      await Notifications.cancelScheduledNotificationAsync(request.identifier)
    }
  }
  const still = new Set(
    (await Notifications.getAllScheduledNotificationsAsync()).map((request) => request.identifier)
  )
  if (wanted.size === 0) return
  if (!(await allowed())) return
  await channel()
  for (const [id, { item, at, key }] of wanted) {
    if (still.has(id)) continue
    const content = contentOf(item, lead)
    content.data = { ...content.data, key }
    const soon = at <= now + 1000
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content,
      trigger: soon
        ? Platform.OS === 'android'
          ? { channelId: CHANNEL }
          : null
        : {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: at,
            ...(Platform.OS === 'android' ? { channelId: CHANNEL } : {})
          }
    })
    fired[key] = at
  }
  keep()
}

let timer: ReturnType<typeof setTimeout> | null = null
function soon() {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    sync()
  }, 1500)
}

let started = false
let lastSettings = ''
export function startReminders() {
  if (started) return
  started = true
  subscribe(soon)
  onSharing(() => sync())
  settings.subscribe(() => {
    const now = [
      settings.get('meetingReminder'),
      settings.get('dnd'),
      settings.get('privacyScreen'),
      settings.get('sound')
    ].join('|')
    if (now !== lastSettings) {
      lastSettings = now
      soon()
    }
  })
}
