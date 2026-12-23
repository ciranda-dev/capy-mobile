import * as Notifications from 'expo-notifications'
import * as bus from '../worker/bus'
import * as settings from '../store/settings'
import * as me from '../store/me'
import { roomTitle, rooms, subscribe as onRooms } from '../store/rooms'
import { isMuted } from '../store/roomPrefs'
import { get as pref, set as setPref } from '../screens/settings/prefs'
import { lockOn } from '../lock/state'
import { keepForPushes } from '../store/badge'
import { t } from '../i18n'
import { push } from './native'
import { setStatus, current } from './state'
import { diffTopics, tableOf, wantedTopics, type RoomFacts } from './rules'
import { onVoipToken, stopVoip, syncVoip, voipGateway } from './voip'
import pkg from '../../package.json'

const SETTLE_MS = 1500
const ASK_MS = 10000
const HELD = 'pushTopics'
const GATEWAY = voipGateway((pkg.capy as { callGateway?: unknown }).callGateway)

let wired = false
let timer: ReturnType<typeof setTimeout> | null = null
let syncing: Promise<void> | null = null
let again = false
let started = false
let lastTable = ''
let asked = false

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
  setStatus(pref('pushWhenClosed') === true ? 'on' : 'off')
  onRooms(soon)
  settings.subscribe(soon)
  onVoipToken(soon)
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
  await stopVoip(GATEWAY)
  settings.set(HELD, [])
}

async function start() {
  if (started) return
  const token = await Notifications.getDevicePushTokenAsync()
  if (token.type !== 'ios' || typeof token.data !== 'string') throw new Error('No APNs token')
  await push!.start(token.data)
  started = true
}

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
    topics = []
  }
  const wanted = wantedTopics(topics, facts)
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
    keepForPushes()
  }
  // Do not disturb and Sound off keep a ring a silent notification, as before
  const rings =
    pref('dnd') === true || pref('sound') === false
      ? []
      : [...wanted].filter(([, { kind }]) => kind === 'ring').map(([topic]) => topic)
  // a ring the VoIP gateway took rings as a call, so Firebase's would be a second one
  const calls = await syncVoip(rings, GATEWAY)
  const held: string[] = settings.get(HELD) || []
  const { add, drop } = diffTopics(
    held,
    [...wanted.keys()].filter((topic) => !calls.has(topic))
  )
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
      name: room.broken || room.name === null ? null : roomTitle(room),
      muted: isMuted(room),
      secure: room.secure !== null
    })
  }
  return out
}
