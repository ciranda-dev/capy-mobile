import { useSyncExternalStore } from 'react'
import { t } from '../../i18n'
import * as bus from '../../worker/bus'
import { typeName, type Device } from './deviceList'

const HOUR = 60 * 60 * 1000
const KEY = /^[0-9a-f]{64}$/
const CODE = /^[ybndrfg8ejkmcpqxot1uwisza345h769]{6}$/
const FAILED = 'Something went wrong. Try again.'
const Z32 = 'ybndrfg8ejkmcpqxot1uwisza345h769'

export type SendState = {
  state: string
  device: string
  name: string
  platform: string
  code: string
  expires: number
  slow: boolean
  why: string
}

export type Snapshot = { state: SendState; failed: string; cancelFailed: string }

export const NO_SEND: SendState = {
  state: 'none',
  device: '',
  name: '',
  platform: '',
  code: '',
  expires: 0,
  slow: false,
  why: ''
}
const EMPTY: Snapshot = { state: NO_SEND, failed: '', cancelFailed: '' }
let current: Snapshot = EMPTY
const listeners = new Set<() => void>()

function set(next: Partial<Snapshot>) {
  current = { ...current, ...next }
  for (const fn of listeners) fn()
}

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '')
const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

// the worker's deviceCode: the first six z-base-32 letters of the key
export function codeOf(key: string) {
  if (!KEY.test(key)) return ''
  const bits = parseInt(key.slice(0, 8), 16)
  let code = ''
  for (let shift = 27; shift >= 2; shift -= 5) code += Z32[(bits >>> shift) & 31]
  return code
}

export function sendStateOf(message: Record<string, unknown>, now = Date.now()): SendState {
  const device = text(message.device, 64)
  const code = text(message.code, 6)
  return {
    state: text(message.state, 20) || 'none',
    device: KEY.test(device) ? device : '',
    name: text(message.name, 100),
    platform: text(message.platform, 20),
    code: CODE.test(code) ? code : codeOf(device),
    expires: Math.min(number(message.expires), now + HOUR),
    slow: message.slow === true,
    why: text(message.why, 300)
  }
}

export function sendPhaseOf(state: string) {
  if (state === 'waiting') return 'waiting'
  if (state === 'asked') return 'asked'
  if (state === 'sending') return 'busy'
  if (state === 'sent') return 'done'
  if (['declined', 'expired', 'cancelled', 'failed'].includes(state)) return 'ended'
  return 'idle'
}

export const isLive = (phase: string) =>
  phase === 'waiting' || phase === 'asked' || phase === 'busy'

export function sendViewOf(snap: Snapshot, code = '') {
  const state = !code || snap.state.code === code ? snap.state : NO_SEND
  const phase = sendPhaseOf(state.state)
  if (isLive(phase)) return { phase, state, note: snap.cancelFailed }
  if (snap.failed) return { phase: 'failed', state, note: snap.failed }
  return { phase, state, note: '' }
}

export function takers(devices: Device[] | null) {
  return (devices || []).filter(
    (device) =>
      !device.me &&
      !device.words &&
      device.opened &&
      !device.platform.startsWith('watchos') &&
      KEY.test(device.key)
  )
}

export function receiverOf(state: Pick<SendState, 'name' | 'platform' | 'code'>) {
  if (state.name) return state.name
  const type = typeName(state.platform, t('Device'))
  return state.code ? type + ' · ' + state.code : type
}

bus.on((message) => {
  if (message.type === 'words-send-state') {
    const state = sendStateOf(message)
    set({
      state,
      ...(sendPhaseOf(state.state) !== 'idle' ? { failed: '' } : {}),
      ...(state.state !== current.state.state ? { cancelFailed: '' } : {})
    })
  } else if (message.type === 'error' && message.request === 'words-send-cancel') {
    set({ cancelFailed: text(message.message, 300) || FAILED })
  } else if (
    message.type === 'error' &&
    (message.request === 'words-send-start' || message.request === 'get-words-send')
  ) {
    set({ failed: text(message.message, 300) || FAILED })
  } else if (message.type === 'identity' && message.state === 'none') {
    set(EMPTY)
  }
})

export function snapshot() {
  return current
}

export function useWordsSend() {
  return useSyncExternalStore((fn) => {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  }, snapshot)
}

// the worker sends the words on words-send-start alone, so the lock has to pass first
export async function sendAfter(
  device: string,
  gate: () => Promise<boolean>,
  canTake: (device: string) => boolean
): Promise<'sent' | 'refused' | 'gone'> {
  if (!KEY.test(device) || !canTake(device)) return 'gone'
  if (!(await gate())) return 'refused'
  if (!canTake(device)) return 'gone'
  set(EMPTY)
  bus.send({ type: 'words-send-start', device })
  return 'sent'
}

export function cancelSend() {
  set({ cancelFailed: '' })
  bus.send({ type: 'words-send-cancel' })
}

export function askSend() {
  bus.send({ type: 'get-words-send' })
}

export function forgetSend() {
  set(EMPTY)
}
