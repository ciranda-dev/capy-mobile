import { useSyncExternalStore } from 'react'
import { t } from '../../i18n'
import * as bus from '../../worker/bus'
import { platformName } from '../onboarding/linking'
import { typeName } from './deviceList'

const HOUR = 60 * 60 * 1000

export type Made = { link: string; expires: number; size: number; rows: string[] }
export type LinkState = {
  state: string
  expires: number
  name: string
  platform: string
  code: string
}

type Snapshot = { made: Made | null; state: LinkState; open: boolean; failed: string }

const NONE: LinkState = { state: 'none', expires: 0, name: '', platform: '', code: '' }
const CODE = /^[ybndrfg8ejkmcpqxot1uwisza345h769]{6}$/
let current: Snapshot = { made: null, state: NONE, open: false, failed: '' }
const listeners = new Set<() => void>()

function set(next: Partial<Snapshot>) {
  current = { ...current, ...next }
  for (const fn of listeners) fn()
}

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '')
const number = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : 0)

bus.on((message) => {
  if (message.type === 'device-link') {
    const link = text(message.link, 1000)
    if (!link.startsWith('capy://device/')) return
    set({
      made: {
        link,
        expires: Math.min(number(message.expires), Date.now() + HOUR),
        size: number(message.size),
        rows: Array.isArray(message.rows) ? message.rows : []
      },
      failed: ''
    })
  } else if (message.type === 'device-link-state') {
    set({
      state: {
        state: text(message.state, 20) || 'none',
        expires: Math.min(number(message.expires), Date.now() + HOUR),
        name: text(message.name, 100),
        platform: text(message.platform, 20),
        code: CODE.test(text(message.code, 6)) ? text(message.code, 6) : ''
      }
    })
  } else if (
    message.type === 'error' &&
    (message.request === 'device-link-start' || message.request === 'device-link-answer')
  ) {
    set({ failed: text(message.message, 300) || 'Something went wrong. Try again.' })
  } else if (message.type === 'identity' && message.state === 'none') {
    set({ made: null, state: NONE, failed: '' })
  }
})

export function askerOf(state: LinkState) {
  const type = typeName(state.platform, t('Device'))
  return state.code ? type + ' · ' + state.code : type
}

export function askerKindOf(state: LinkState) {
  const kind = platformName(state.platform)
  return kind === typeName(state.platform, t('Device')) ? '' : kind
}

export function phaseOf(state: string) {
  if (state === 'open' || state === 'taken') return 'live'
  if (state === 'asked') return 'asked'
  if (state === 'accepting' || state === 'adding') return 'busy'
  return state || 'none'
}

export function snapshot() {
  return current
}

export function useDeviceLink() {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },
    () => current
  )
}

export function startLink({ fresh = false }: { fresh?: boolean } = {}) {
  const live =
    current.made !== null &&
    ['live', 'asked', 'busy'].includes(phaseOf(current.state.state)) &&
    current.made.expires > Date.now()
  if (!fresh && live) return
  set({ made: null, state: NONE, failed: '' })
  bus.send({ type: 'device-link-start' })
}

export function setScreenOpen(open: boolean) {
  set({ open })
}

export function answer(accept: boolean, words = false) {
  bus.send({
    type: 'device-link-answer',
    accept: accept === true,
    ...(accept === true && words === true ? { words: true } : {})
  })
}

// the worker sends no code while asking, so the link's expiry and the asker tell one ask apart
const askerKey = ({ expires, name, platform }: LinkState) => [expires, name, platform].join('\n')

export async function acceptAfter(gate: () => Promise<boolean>, words = false) {
  const asker = askerKey(current.state)
  if (!(await gate())) return false
  if (phaseOf(current.state.state) !== 'asked' || askerKey(current.state) !== asker) return false
  answer(true, words)
  return true
}

export function cancelLink() {
  bus.send({ type: 'device-link-cancel' })
}

export function askLinkState() {
  bus.send({ type: 'get-device-link' })
}

export function forgetEnded() {
  set({ state: NONE, made: phaseOf(current.state.state) === 'live' ? current.made : null })
}
