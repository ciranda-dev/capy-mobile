import { useSyncExternalStore } from 'react'
import * as bus from '../worker/bus'

export type Me = {
  key: string
  tag: string
  name: string | null
  look: number
  status: string
  clears?: number
  photo: string | null
  words: boolean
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

export function getMe() {
  return current.me
}

export const tagOf = (key?: string | null) => (typeof key === 'string' ? key.slice(0, 4) : '')

export function useMe() {
  return useSyncExternalStore(subscribe, snapshot)
}
