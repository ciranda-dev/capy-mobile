// each device is type-checked: a modified Capy on the account writes this list too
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
  code: string
  nickname: string
}

const CODE = /^[ybndrfg8ejkmcpqxot1uwisza345h769]{6}$/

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
    bus.send({ type: 'get-devices' })
  }
})

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function useDevices() {
  useEffect(() => {
    bus.send({ type: 'get-devices' })
  }, [])
  return useSyncExternalStore(subscribe, () => devices)
}

export function unopened(list: Device[]) {
  return list.filter((device) => !device.opened && !device.me)
}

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

export function labelWith(device: Device, nickname: string, fallback: string) {
  return (nickname.trim() || typeName(device.platform, fallback)) + ' · ' + device.code
}

export function renameDevice(key: string, name: string) {
  bus.send({ type: 'rename-device', key, name })
  setTimeout(() => bus.send({ type: 'get-devices' }), 800)
}
