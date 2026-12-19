// Meeting reminders (8.1) as a phone can give them: the desktop's schedule/reminders.js rings
// from a window that keeps running, but a phone suspends Capy in the background (spec §6), so the
// phone itself schedules a LOCAL notification for each meeting coming up that you haven't said you
// can't go to, at the moment Settings → Notifications' "Remind me" says (off, at the start, or 5,
// 10 (the default) or 15 minutes before: the desktop's 'meetingReminder'). It is the one thing that
// rings with Capy closed, and nothing leaves the phone for it. Every time the list of what's coming
// up changes (or the setting does), the phone's schedule is made to match: new ones added, moved
// or cancelled ones taken off. A meeting whose moment is already past but hasn't started yet when
// the phone first hears of it rings at once, as the desktop's does. A tap opens the meeting
// (src/notifications.ts routes data.screen). With the privacy screen on, or while you share your
// screen in a call, a reminder names no meeting and no room.
// Source: Expo's expo-notifications docs (scheduleNotificationAsync with a DATE trigger,
// setNotificationChannelAsync, requestPermissionsAsync); the Pear docs don't cover notifications.
// Android: no exact alarms (Google Play keeps SCHEDULE_EXACT_ALARM for alarm and calendar apps;
// app.json's android.blockedPermissions keeps it and USE_EXACT_ALARM out of the manifest, whatever a
// library asks for), so from Android 12 on expo-notifications sets an inexact alarm and a reminder
// may ring a little late; before 12 an exact one needs no permission. iOS rings on time. The one
// notification handler (what shows while Capy is in front, and where a tap goes) is the
// foundation's src/notifications.ts; nothing here sets another.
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
const LATE = 60 * 1000 // a reminder still rings until just after the start
const MAX_PENDING = 48 // iOS keeps 64 pending local notifications per app; the rest is Capy's margin
const KEEP = 3 * 24 * 60 * 60 * 1000 // how long a fired reminder is remembered

// What was scheduled already (identifier@lead@start -> when it rings), so a reminder that rang
// while Capy was closed doesn't ring again when it opens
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
  // With Lock Capy on, a notification says only "Capy" (1.0.12, 16d; the desktop's main does it)
  if (lockOn()) {
    return {
      title: 'Capy',
      body: '',
      sound: settings.get('sound') !== false ? 'default' : false,
      data: { kind: 'meeting', screen: 'tab/upcoming' }
    }
  }
  // 0.0.4 item 6: also while you share your screen (the shade is on the shared screen too)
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

// Makes the phone's schedule match what's coming up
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
  // only the reminder's own Off and Do not disturb stop it (the old "All messages" switch, which
  // said it was for messages, no longer silences reminders: P12)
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
  if (!isLoaded()) return // the list hasn't come: keep what is scheduled
  const now = Date.now()
  const wanted = new Map<string, { item: Item; at: number; key: string }>()
  for (const item of upcomingItems()) {
    if (item.cancelled || item.answer === 'no' || item.callId) continue
    const at = item.start - lead * 60000
    if (now > item.start + LATE || now >= item.end) continue
    const id = idOf(item)
    const key = id + '@' + lead + '@' + item.start
    if (at <= now && fired[key]) continue // it rang already
    wanted.set(id, { item, at, key })
    if (wanted.size >= MAX_PENDING) break
  }
  // Taken off: cancelled, declined, moved (it comes back below at its new time), or past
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
// Wired once, when the meetings area loads: the list, the setting, and the privacy screen move it
export function startReminders() {
  if (started) return
  started = true
  subscribe(soon)
  // at once, not after soon()'s wait: what is already scheduled says no names from now on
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
