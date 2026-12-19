// The link this phone shows a new device (1.0.12, 16.1), when it keeps the 24 words: the worker
// makes it ('device-link-start' → 'device-link' { link, expires, size, rows }: capy://device/… and
// its QR code's rows), it works once, for 10 minutes, whether or not Add a device is open (Back
// only leaves the screen; Cancel link ends it), and it says where it stands as it goes
// ('device-link-state' { state, expires, name, platform, code }: open, taken, asked, accepting,
// adding, added, declined, two, expired, cancelled, failed). A device that asks while Add a device
// is closed shows as a card at the top of Rooms (AskCards.tsx), never both. The desktop's
// views/settings/device-link.js. 1.0.12: the device that asks is named by its type, and its code
// once it's added (askerOf), never by the name it gives itself, which may be its owner's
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
  code: string // the device's code once it's added (from its writer in the account), else ''
}

type Snapshot = { made: Made | null; state: LinkState; open: boolean; failed: string }

const NONE: LinkState = { state: 'none', expires: 0, name: '', platform: '', code: '' }
const CODE = /^[ybndrfg8ejkmcpqxot1uwisza345h769]{6}$/ // z32, as the worker cuts it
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
    set({ made: null, state: NONE, failed: '' }) // logged out: no link lives
  }
})

// The device that asks, as the desktop's askerOf says it: its type, and its code once it's added
// ("iPhone · 9kq2xa"); never the name it gives itself (an older device's is the computer's own)
export function askerOf(state: LinkState) {
  const type = typeName(state.platform, t('Device'))
  return state.code ? type + ' · ' + state.code : type
}

// Its platform's name under its type, when that says more than the type ("iOS" under "iPhone",
// nothing under "Windows")
export function askerKindOf(state: LinkState) {
  const kind = platformName(state.platform)
  return kind === typeName(state.platform, t('Device')) ? '' : kind
}

// A link's state as a card or the screen shows it: 'live' (it works and waits), 'asked' (a device
// asks: the person decides), 'busy' (accepted, going over), or the end it came to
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

// Add a device opens: on the link that lives, or a new one (fresh, or when none lives)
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

// The person's answer, from the screen or the Rooms card
export function answer(accept: boolean) {
  bus.send({ type: 'device-link-answer', accept: accept === true })
}

export function cancelLink() {
  bus.send({ type: 'device-link-cancel' })
}

// Where the link stands, asked of the worker (a screen that opens again while one lives)
export function askLinkState() {
  bus.send({ type: 'get-device-link' })
}

// The card dismissed: the link ended and the person saw it
export function forgetEnded() {
  set({ state: NONE, made: phaseOf(current.state.state) === 'live' ? current.made : null })
}
