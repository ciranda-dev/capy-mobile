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

bus.on((message) => {
  if (message.type === 'watch-link-state') {
    const state = stateOf(message)
    set({ state })
    if (ENDED.includes(state.state)) native?.cancelLink().catch(() => {})
  } else if (
    message.type === 'error' &&
    typeof message.request === 'string' &&
    message.request.startsWith('watch-link-')
  ) {
    set({ failed: text(message.message, 300) || 'Something went wrong. Try again.' })
  } else if (message.type === 'identity' && message.state === 'none') {
    set({ state: NONE, failed: '', sent: false })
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
  set({ state: NONE, failed: '', sent: false })
  const code = await native.newCode()
  bus.send({ type: 'watch-link-start', nameplate: code.nameplate, secret: code.secret })
  set({ sent: await native.sendLink(code.nameplate, code.secret) })
}

export function answerWatchLink(accept: boolean) {
  bus.send({ type: accept === true ? 'watch-link-accept' : 'watch-link-decline' })
}

export function cancelWatchLink() {
  bus.send({ type: 'watch-link-cancel' })
  native?.cancelLink().catch(() => {})
}

export function askWatchLink() {
  bus.send({ type: 'get-watch-link' })
}
