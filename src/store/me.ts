// Who uses this phone, as the desktop's renderer/js/me.js keeps it: the worker's 'identity'
// message (state 'none', 'pairing', 'linking' or 'ready', and me: { key, tag, name, look, status,
// photo, words }). 'linking' (1.0.12): a new device asking with a device link (no me yet), or a
// linked one waiting to be let in; words: whether this phone keeps the 24 words. wordsLocked
// (0.0.3): nobody is in because the words here are sealed by the keychain and it didn't open them
// (capy-worker's words.js): the welcome offers Recovery instead (onboarding/Locked.tsx).
// subscribe/snapshot like settings.ts, and useMe() for screens. init() wires it to the bus once
// (App.tsx). state is 'boot' until the worker's first identity message.
import { useSyncExternalStore } from 'react'
import * as bus from '../worker/bus'

export type Me = {
  key: string // the identity key, hex
  tag: string // its first four characters, the #tag
  name: string | null // null after a restore on a phone that never saw this identity's profile
  look: number // 0-4
  status: string
  photo: string | null // a WebP data URL, or null for the letter
  words: boolean // 1.0.12: this phone keeps the 24 words (false: it was linked from another)
}

export type IdentityState = 'boot' | 'none' | 'pairing' | 'linking' | 'ready'

type Snapshot = {
  state: IdentityState
  me: Me | null
  failed: string | null
  wordsLocked: boolean
}

let current: Snapshot = { state: 'boot', me: null, failed: null, wordsLocked: false }
const listeners = new Set<() => void>()

function set(next: Partial<Snapshot>) {
  current = { ...current, ...next }
  for (const fn of listeners) fn()
}

let wired = false
export function init() {
  if (wired) return
  wired = true
  bus.on((message) => {
    if (message.type === 'identity') {
      const me = message.me && typeof message.me === 'object' ? message.me : null
      set({
        state: message.state,
        // a worker before 1.0.12 says nothing of the words: they're here, as they always were
        me: message.state === 'none' || !me ? null : { ...me, words: me.words !== false },
        wordsLocked: message.state === 'none' && message.wordsLocked === true
      })
    } else if (message.type === 'worker-failed') {
      set({ failed: String(message.message || 'The worker could not start') })
    }
  })
}

export function snapshot() {
  return current
}

export function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

// The signed-in identity, or null
export function getMe() {
  return current.me
}

// The #tag of any identity key, as the desktop writes it
export const tagOf = (key?: string | null) => (typeof key === 'string' ? key.slice(0, 4) : '')

// { state, me, failed, wordsLocked } and a redraw whenever the identity or its profile changes
export function useMe() {
  return useSyncExternalStore(subscribe, snapshot)
}
