// A log out under way, as the app sees it (NEXT-ROUND-MOBILE-0.0.4 item 13; the desktop's 1.0.17
// views/leaving.js; the rules are src/lib/leaving.ts's). From the confirm's tap on, nothing of the
// account may be touched: the confirm's button turns busy at once, the cover (src/ui/LeavingCover)
// comes over everything a moment later and nothing closes it (no back, no tab bar, no notification's
// tap or link: navigate() goes nowhere while one is under way), a call is left as on a quit, and it
// lifts once the worker says nobody is signed in, over the first screen. The worker's error turns it
// into a card with Back to Capy and Try again.
import { useSyncExternalStore } from 'react'
import * as bus from '../worker/bus'
import * as me from './me'
import { createLeaving, type LeaveKind, type Leaving } from '../lib/leaving'

export type { LeaveKind, Leaving } from '../lib/leaving'

const listeners = new Set<() => void>()
const starts = new Set<() => void>()
let after: (() => void) | null = null // what the phone forgets of the identity once it went

const core = createLeaving({
  send: (erase) => bus.send(erase ? { type: 'logout', erase: true } : { type: 'logout' }),
  onChange: (_, ended) => {
    if (ended?.ok) {
      const fn = after
      after = null
      try {
        fn?.()
      } catch (err) {
        console.error('leaving: after', err)
      }
    } else if (ended) after = null
    for (const fn of [...listeners]) fn()
  }
})

let wired = false
function wire() {
  if (wired) return
  wired = true
  bus.on((message) => {
    if (message.type === 'error' && message.request === 'logout') core.failed(message.message)
  })
  me.subscribe(() => {
    if (core.current() && me.snapshot().state === 'none') core.done()
  })
}

// Starts a log out: kind 'logout', 'erase' (Log out and erase) or 'leave' (a linked phone's Log
// out). `done` runs once nobody is signed in (what this phone kept of the identity outside the
// worker goes then, not before: a log out that fails keeps it). False when one is under way already
export function leave(kind: LeaveKind, { done }: { done?: () => void } = {}) {
  wire()
  if (core.current()) return false
  after = done ?? null
  for (const fn of [...starts]) {
    try {
      fn()
    } catch (err) {
      console.error('leaving: start', err)
    }
  }
  return core.leave(kind)
}

export const again = () => core.again()
export const back = () => core.back()

export function current(): Leaving | null {
  return core.current()
}

export function isLeaving() {
  return core.current() !== null
}

export function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function useLeaving(): Leaving | null {
  return useSyncExternalStore(subscribe, current)
}

// What has to stop the moment a log out starts (the call: left as on a quit)
export function onLeaving(fn: () => void) {
  starts.add(fn)
  return () => {
    starts.delete(fn)
  }
}
