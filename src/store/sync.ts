import { useSyncExternalStore } from 'react'
import * as bus from '../worker/bus'
import { onEvent, peersOnline } from './rooms'

export type Sync = {
  catching: boolean
  why: 'start' | 'back' | null
  since: number
  reached: boolean
  opening: number
  fresh: number
  alone: boolean
}

const POLL_MS = 500
const QUIET_MS = 4000
const ALONE_MS = 20 * 1000
const ALONE_SHOWN_MS = 8 * 1000
// a room the worker can't finish opening (its first reads wait on peers) must not keep the strip up forever
const OPENING_STUCK_MS = 60 * 1000

const IDLE: Sync = {
  catching: false,
  why: null,
  since: 0,
  reached: false,
  opening: 0,
  fresh: 0,
  alone: false
}
let current: Sync = IDLE
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setTimeout> | null = null
let asking = false
let applied = -1
let movedAt = 0
let opened = 0
let openedAt = 0

function set(next: Partial<Sync>) {
  const changed = (Object.keys(next) as (keyof Sync)[]).some((key) => current[key] !== next[key])
  if (!changed) return
  current = { ...current, ...next }
  for (const fn of [...listeners]) fn()
}

function stop() {
  if (timer) clearTimeout(timer)
  timer = null
  if (current.catching) set(IDLE)
}

function begin(why: 'start' | 'back') {
  if (timer) clearTimeout(timer)
  applied = -1
  movedAt = 0
  opened = 0
  openedAt = performance.now()
  set({ ...IDLE, catching: true, why, since: openedAt })
  timer = setTimeout(poll, 0)
}

async function poll() {
  timer = null
  if (!current.catching || asking) return
  asking = true
  let answer: bus.Message | null = null
  try {
    answer = await bus.request({ type: 'get-sync' }, 'sync', { timeout: 5000 })
  } catch {
    answer = null
  }
  asking = false
  if (!current.catching) return
  const now = performance.now()
  if (!answer && peersOnline() > 0) {
    if (!current.reached) movedAt = now
    set({ reached: true, alone: false })
    if (now - movedAt >= QUIET_MS) return stop()
  }
  if (answer) {
    const reachedNow = (Number(answer.connections) || 0) > 0 || (Number(answer.holders) || 0) > 0
    const opening = Math.max(0, Math.trunc(Number(answer.opening) || 0))
    const at = Number(answer.applied) || 0
    if (reachedNow && !current.reached) movedAt = now
    if (applied >= 0 && at > applied) movedAt = now
    applied = at
    if (opening !== opened) {
      opened = opening
      openedAt = now
    }
    const reached = current.reached || reachedNow
    set({ reached, opening, alone: !reached && opening === 0 && now - current.since >= ALONE_MS })
    if (reached && opening === 0 && now - movedAt >= QUIET_MS) return stop()
  }
  if (current.opening > 0 && now - openedAt >= OPENING_STUCK_MS) return stop()
  if (
    !current.reached &&
    current.opening === 0 &&
    now - current.since >= ALONE_MS + ALONE_SHOWN_MS
  ) {
    return stop()
  }
  timer = setTimeout(poll, POLL_MS)
}

let wired = false
export function init() {
  if (wired) return
  wired = true
  let started = false
  bus.on((message) => {
    if (message.type === 'rooms' && !started) {
      started = true
      begin('start')
    } else if (message.type === 'resumed') {
      begin('back')
    } else if (message.type === 'suspended') {
      stop()
    } else if (message.type === 'identity' && message.state !== 'ready') {
      started = false
      stop()
    }
  })
  onEvent((event) => {
    if (event.type !== 'fresh' || !current.catching) return
    movedAt = performance.now()
    set({ fresh: current.fresh + event.messages.length, reached: true, alone: false })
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

export function useSync() {
  return useSyncExternalStore(subscribe, snapshot)
}

export function useCatching() {
  return useSyncExternalStore(subscribe, () => current.catching)
}
