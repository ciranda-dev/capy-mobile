import { useSyncExternalStore } from 'react'
import * as bus from '../worker/bus'
import * as me from './me'
import { createLeaving, type LeaveKind, type Leaving } from '../lib/leaving'

export type { LeaveKind, Leaving } from '../lib/leaving'

const listeners = new Set<() => void>()
const starts = new Set<() => void>()
let after: (() => void) | null = null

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

export function onLeaving(fn: () => void) {
  starts.add(fn)
  return () => {
    starts.delete(fn)
  }
}
