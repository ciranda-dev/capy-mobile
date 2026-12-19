// iOS: notifications while Capy is closed (mobile 0.0.4, item 17), on unless the person turns them
// off in Settings → Notifications (the system's permission is asked once, after sign-in). Holepunch's way (blind-push, src/push/index.ts): this file asks
// the worker for this identity's push topics in each room (capy-worker push.js), subscribes the
// ones the person may be woken by at Firebase (modules/capy-push), and keeps the table the
// Notification Service Extension writes a push's words from (and, since 0.0.5, puts the icon's count
// beside it: src/store/badge.ts). Firebase stays dormant until then; off (or logged out) it forgets
// its token, its topics and its installation id, and the table and the count go.
// Source: Expo's expo-notifications docs (getPermissionsAsync, requestPermissionsAsync,
// getDevicePushTokenAsync, which gives the APNs token on iOS); Firebase's own topic API in the module.
import * as Notifications from 'expo-notifications'
import * as bus from '../worker/bus'
import * as settings from '../store/settings'
import * as me from '../store/me'
import { rooms, subscribe as onRooms, isMuted } from '../store/rooms'
import { get as pref, set as setPref } from '../screens/settings/prefs'
import { lockOn } from '../lock/state'
import { keepForPushes } from '../store/badge'
import { t } from '../i18n'
import { push } from './native'
import { setStatus, current } from './state'
import { diffTopics, tableOf, wantedTopics, type RoomFacts } from './rules'

const SETTLE_MS = 1500
const ASK_MS = 10000 // an older worker answers nothing
const HELD = 'pushTopics' // the topics Firebase holds for this phone, as far as it said yes

let wired = false
let timer: ReturnType<typeof setTimeout> | null = null
let syncing: Promise<void> | null = null
let again = false
let started = false // Firebase got this launch's APNs token
let lastTable = ''
let asked = false // the system's permission asked for the switch's default this run

export function available() {
  try {
    return !!push && push.available()
  } catch {
    return false
  }
}

export function init() {
  if (wired) return
  wired = true
  if (!available()) {
    setStatus('unavailable')
    return
  }
  // On as the person left it; the first sync says otherwise if the permission or Firebase fails
  setStatus(pref('pushWhenClosed') === true ? 'on' : 'off')
  onRooms(soon)
  settings.subscribe(soon) // the mutes, the language, Do not disturb, the sound, the privacy screen
  // Logged out (not the boot before the worker says who, nor words the keychain didn't open):
  // Firebase forgets this phone, and the switch is back at its default for whoever signs in next.
  // Signed in with the switch on and the permission never asked: asked once, then it starts
  me.subscribe(() => {
    if (loggedOut() && pref('pushWhenClosed') === true && current() !== 'off') {
      turnOff()
        .then(() => setPref('pushWhenClosed', true))
        .catch(() => {})
    } else if (me.snapshot().state === 'ready' && !asked && pref('pushWhenClosed') === true) {
      asked = true
      Notifications.getPermissionsAsync()
        .then((now) => (!now.granted && now.canAskAgain ? turnOn() : soon()))
        .catch(() => {})
    } else soon()
  })
  soon()
}

function soon() {
  if (timer) return
  timer = setTimeout(() => {
    timer = null
    sync().catch(() => {})
  }, SETTLE_MS)
}

// The switch on: the system's permission (asked once), the APNs token, Firebase started, then the
// topics. Resolves with where it stands
export async function turnOn() {
  if (!available()) return setStatus('unavailable')
  setStatus('starting')
  try {
    let permission = await Notifications.getPermissionsAsync()
    if (!permission.granted && permission.canAskAgain) {
      permission = await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowSound: true, allowBadge: true }
      })
    }
    if (!permission.granted) {
      setPref('pushWhenClosed', false)
      return setStatus('denied')
    }
    await start()
    setPref('pushWhenClosed', true)
    await sync()
    setStatus('on')
  } catch (err) {
    console.warn('push:', err)
    setPref('pushWhenClosed', false)
    await forget()
    setStatus('error')
  }
}

// The switch off (or a log out): every topic goes with Firebase's token, the table goes
export async function turnOff() {
  if (!available()) return
  setStatus('stopping')
  setPref('pushWhenClosed', false)
  await forget()
  setStatus('off')
}

async function forget() {
  started = false
  lastTable = ''
  try {
    push!.clearTable()
    await push!.stop()
  } catch (err) {
    console.warn('push:', err)
  }
  settings.set(HELD, [])
}

async function start() {
  if (started) return
  const token = await Notifications.getDevicePushTokenAsync()
  if (token.type !== 'ios' || typeof token.data !== 'string') throw new Error('No APNs token')
  await push!.start(token.data)
  started = true
}

// One at a time; a change meanwhile runs it again after
function sync(): Promise<void> {
  if (syncing) {
    again = true
    return syncing
  }
  syncing = run().finally(() => {
    syncing = null
    if (again) {
      again = false
      soon()
    }
  })
  return syncing
}

async function run() {
  if (!available() || pref('pushWhenClosed') !== true || !me.getMe()) return
  if (current() === 'stopping') return
  try {
    const permission = await Notifications.getPermissionsAsync()
    if (!permission.granted) return setStatus('denied')
    await start()
  } catch (err) {
    console.warn('push:', err)
    return setStatus('error')
  }
  const facts = roomFacts()
  let topics: unknown = []
  try {
    const reply = await bus.request({ type: 'get-push-topics' }, 'push-topics', { timeout: ASK_MS })
    topics = reply.topics
  } catch {
    topics = [] // a worker from before push: nothing to subscribe to
  }
  const wanted = wantedTopics(topics, facts)
  // The words first, so a push that comes meanwhile finds them
  const table = JSON.stringify(
    tableOf({
      wanted,
      rooms: facts,
      names: pref('privacyScreen') !== true && !lockOn(),
      quiet: pref('dnd') === true,
      sound: pref('sound') !== false,
      words: { capy: 'Capy', message: t('New messages'), ring: t('A call started') }
    })
  )
  if (table !== lastTable && push!.writeTable(table)) {
    lastTable = table
    keepForPushes() // and the icon's count, which the extension adds a push's one to (0.0.5)
  }
  const held: string[] = settings.get(HELD) || []
  const { add, drop } = diffTopics(held, wanted.keys())
  const now = new Set(held)
  for (const topic of drop) {
    try {
      await push!.unsubscribe(topic)
      now.delete(topic)
    } catch {}
  }
  let failed = false
  for (const topic of add) {
    try {
      await push!.subscribe(topic)
      now.add(topic)
    } catch {
      failed = true
    }
  }
  if (add.length > 0 || drop.length > 0) settings.set(HELD, [...now])
  setStatus(failed && now.size === 0 && wanted.size > 0 ? 'error' : 'on')
}

function loggedOut() {
  const { state, wordsLocked } = me.snapshot()
  return state === 'none' && !wordsLocked
}

function roomFacts() {
  const out = new Map<string, RoomFacts>()
  for (const room of rooms.values()) {
    out.set(room.id, {
      name: room.broken ? null : room.name,
      muted: isMuted(room),
      secure: room.secure !== null
    })
  }
  return out
}
