import { useSyncExternalStore } from 'react'
import * as bus from '../worker/bus'
import { native } from './native'

const ENDED = ['added', 'declined', 'wrong', 'nocode', 'expired', 'cancelled', 'failed']

export type WatchLinkState = {
  state: string
  expires: number
  name: string
  code: string
  rooms: number
  added: number
}

type Snapshot = { state: WatchLinkState; failed: string; sent: boolean }

export const NONE: WatchLinkState = {
  state: 'none',
  expires: 0,
  name: '',
  code: '',
  rooms: 0,
  added: 0
}
let current: Snapshot = { state: NONE, failed: '', sent: false }
const listeners = new Set<() => void>()

function set(next: Partial<Snapshot>) {
  current = { ...current, ...next }
  for (const fn of listeners) fn()
}

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '')
const count = (value: unknown) =>
  Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : 0

export function stateOf(message: Record<string, unknown>): WatchLinkState {
  const expires =
    typeof message.expires === 'number' && Number.isFinite(message.expires) ? message.expires : 0
  return {
    state: text(message.state, 20) || 'none',
    expires,
    name: text(message.name, 100),
    code: text(message.code, 6),
    rooms: count(message.rooms),
    added: count(message.added)
  }
}

export function phaseOf(state: string) {
  if (state === 'connecting') return 'waiting'
  if (state === 'asking') return 'asked'
  if (state === 'accepting' || state === 'adding') return 'busy'
  if (state === 'added') return 'done'
  if (state === 'declined' || state === 'cancelled' || state === 'none') return 'idle'
  return 'failed'
}

// a watch linked before a room was joined isn't in it: the iPhone links it again by itself, and the worker asks nobody
let rooms: Set<string> | null = null
let watches = 0
let wanted = false
let trying = false
let running = false
let unanswered = false
let starting = false
let missed = false
let retried = false
let unknown = false

const personLinking = () =>
  starting || (current.state.state !== 'none' && !ENDED.includes(current.state.state))

async function linkAgain() {
  if (trying) missed = true
  if (!native || unknown || !wanted || trying || running || watches === 0 || personLinking()) return
  trying = true
  try {
    const { reachable } = await native.status()
    const code = reachable ? await native.newCode() : null
    // the person may have begun a link of their own meanwhile
    if (code && wanted && !personLinking()) {
      wanted = false
      running = unanswered = true
      bus.send({ type: 'watch-link-start', ...code, again: true })
      if (!(await native.sendLink(code.nameplate, code.secret, true))) {
        wanted = true
        if (!personLinking()) bus.send({ type: 'watch-link-cancel' })
      }
    }
  } catch (err) {
    console.warn('watch:', err)
  }
  trying = false
  if (missed) {
    missed = false
    linkAgain()
  }
}

native?.addListener('status', () => {
  linkAgain()
})

// one that didn't reach the watch is tried once more, when the devices or its reach change; then only for a new room
function againEnded(state: string, reason: unknown) {
  running = false
  if (!personLinking()) native?.cancelLink().catch(() => {})
  const lost = ['expired', 'nocode'].includes(state) || (state === 'failed' && reason !== 'account')
  if (lost && !retried) {
    retried = wanted = true
    return
  }
  if (!lost) retried = false
  linkAgain()
}

bus.on((message) => {
  if (message.type === 'rooms' && Array.isArray(message.rooms)) {
    const ids = new Set<string>(message.rooms.map((room: any) => room?.id))
    if (!rooms && native) bus.send({ type: 'get-devices' })
    if (!rooms || [...ids].some((id) => !rooms!.has(id))) {
      wanted = true
      retried = false
    }
    rooms = ids
    linkAgain()
  } else if (message.type === 'devices' && Array.isArray(message.devices)) {
    watches = message.devices.filter(
      (device: any) => typeof device?.platform === 'string' && device.platform.startsWith('watchos')
    ).length
    linkAgain()
  } else if (message.type === 'watch-link-state' && message.again === true) {
    unanswered = false
    const { state } = stateOf(message)
    // the worker says an ended one again each time it is asked
    if (running && ENDED.includes(state)) againEnded(state, message.reason)
  } else if (message.type === 'watch-link-state' && unanswered) {
    // a worker from before these links took it for a first link: stopped, and never asked again
    running = unanswered = false
    unknown = true
    bus.send({ type: 'watch-link-cancel' })
  } else if (message.type === 'watch-link-state') {
    const state = stateOf(message)
    set({ state })
    if (ENDED.includes(state.state)) {
      native?.cancelLink().catch(() => {})
      // a first link carried every room
      if (state.state === 'added') wanted = false
      linkAgain()
    }
  } else if (
    message.type === 'error' &&
    typeof message.request === 'string' &&
    message.request.startsWith('watch-link-')
  ) {
    if (unanswered && message.request === 'watch-link-start') {
      running = unanswered = false
      if (!retried) retried = wanted = true
    } else set({ failed: text(message.message, 300) || 'Something went wrong. Try again.' })
  } else if (message.type === 'identity' && message.state !== 'ready') {
    rooms = null
    watches = 0
    wanted = running = unanswered = retried = false
    if (message.state === 'none') set({ state: NONE, failed: '', sent: false })
  }
})

export function useWatchLink() {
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

// the iPhone picks the code, types it into its own link and hands it to the watch over WatchConnectivity
export async function startWatchLink() {
  if (!native) return
  // the person's own link replaces one the app started, whose answer is no longer awaited
  running = unanswered = false
  starting = true
  try {
    set({ state: NONE, failed: '', sent: false })
    const code = await native.newCode()
    bus.send({ type: 'watch-link-start', nameplate: code.nameplate, secret: code.secret })
    set({ sent: await native.sendLink(code.nameplate, code.secret, false) })
  } catch (err) {
    console.warn('watch:', err)
    cancelWatchLink()
    set({ failed: 'Something went wrong. Try again.' })
  } finally {
    starting = false
  }
}

export function answerWatchLink(accept: boolean) {
  bus.send({ type: accept === true ? 'watch-link-accept' : 'watch-link-decline' })
}

export async function acceptAfter(gate: () => Promise<boolean>) {
  const { state, code } = current.state
  if (state !== 'asking') return false
  if (!(await gate())) return false
  if (current.state.state !== 'asking' || current.state.code !== code) return false
  answerWatchLink(true)
  return true
}

export function cancelWatchLink() {
  bus.send({ type: 'watch-link-cancel' })
  native?.cancelLink().catch(() => {})
}

export function askWatchLink() {
  if (unanswered) return
  bus.send({ type: 'get-watch-link' })
}
