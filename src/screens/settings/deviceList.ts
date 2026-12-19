// The devices logged in with these 24 words (5.0), as the worker lists them: 'get-devices' →
// { type: 'devices', devices: [{ key, name, platform, at, seen, opened, me, words, linked, by,
// current, since }] } (1.0.12: words, whether it keeps the 24 words; linked, whether the words
// device linked it; by, the name of the device that added it; current, a 1.0.12 device, which a
// removal signs out and erases; since, when it said what it is), pushed again when
// one comes or goes. Each device is read as the types it should be (the list is the account's,
// but a modified Capy of yours writes it too), the desktop's views/settings/devices.js cleanDevice.
import { useEffect, useSyncExternalStore } from 'react'
import * as bus from '../../worker/bus'

export type Device = {
  key: string
  name: string
  platform: string
  at: number | null
  seen: number | null
  opened: boolean
  me: boolean
  words: boolean
  linked: boolean
  by: string | null
  current: boolean
  since: number | null
  // 1.0.12 device codes (a capy-worker after rc.4): a short code from its writer key, and the name
  // the person gave it ('' none). Empty from a worker before them, which has no Rename
  code: string
  nickname: string
}

const CODE = /^[ybndrfg8ejkmcpqxot1uwisza345h769]{6}$/ // z32, as the worker cuts it

const MAX_DEVICES = 500
let devices: Device[] | null = null
const listeners = new Set<() => void>()

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '')
const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null)

function clean(raw: any): Device | null {
  if (!raw || typeof raw !== 'object') return null
  return {
    key: text(raw.key, 200),
    name: text(raw.name, 100),
    platform: text(raw.platform, 20),
    at: num(raw.at),
    seen: num(raw.seen),
    opened: raw.opened === true,
    me: raw.me === true,
    // a worker before 1.0.12 says nothing of the words: every device had them then
    words: raw.words !== false,
    linked: raw.linked === true,
    by: typeof raw.by === 'string' && raw.by ? raw.by.slice(0, 100) : null,
    current: raw.current === true,
    since: num(raw.since),
    code: typeof raw.code === 'string' && CODE.test(raw.code) ? raw.code : '',
    nickname: text(raw.nickname, 40).trim()
  }
}

bus.on((message) => {
  // a rename went (or failed): the list as the worker has it now
  if (message.type === 'error' && message.request === 'rename-device') {
    bus.send({ type: 'get-devices' })
    return
  }
  if (message.type === 'devices' && Array.isArray(message.devices)) {
    devices = message.devices
      .slice(0, MAX_DEVICES)
      .map(clean)
      .filter((device: Device | null): device is Device => device !== null)
    for (const fn of listeners) fn()
  } else if (message.type === 'unopened-removed') {
    bus.send({ type: 'get-devices' })
  } else if (message.type === 'error' && message.request === 'remove-device') {
    bus.send({ type: 'get-devices' }) // a removal the worker refused: the list says what is
  }
})

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

// The list (null until the worker says), asked for whenever a screen that shows it opens
export function useDevices() {
  useEffect(() => {
    bus.send({ type: 'get-devices' })
  }, [])
  return useSyncExternalStore(subscribe, () => devices)
}

// The ones let in that never opened the account (never this device)
export function unopened(list: Device[]) {
  return list.filter((device) => !device.opened && !device.me)
}

// A device's type, as the desktop's device-label.js says it: products' names, the same in every
// language
const TYPES: Record<string, string> = {
  darwin: 'Mac',
  win32: 'Windows',
  linux: 'Linux',
  ios: 'iPhone',
  android: 'Android'
}
export function typeName(platform: string, fallback: string) {
  if (platform.startsWith('ios')) return TYPES.ios
  return Object.hasOwn(TYPES, platform) ? TYPES[platform] : fallback
}

// "Work laptop · i1hp55", "Mac · i1hp55" (the name you gave it, else its type, and its code)
export function labelWith(device: Device, nickname: string, fallback: string) {
  return (nickname.trim() || typeName(device.platform, fallback)) + ' · ' + device.code
}

// Gives a device a name of your own ('' takes it off); the worker signs it in your account, where
// only your devices read it, and sends the list again
export function renameDevice(key: string, name: string) {
  bus.send({ type: 'rename-device', key, name })
  setTimeout(() => bus.send({ type: 'get-devices' }), 800)
}
