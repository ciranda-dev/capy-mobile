// Where this phone stands with its rooms right after Capy opens or comes back from the background
// (0.0.3 item 7): what it's waiting for and what came, as the worker and this store count it
// (capy-worker 1.0.15 'get-sync'), never a time guessed. While it catches up the worker is asked
// twice a second for:
//   connections: the devices this phone has a connection to now (your rooms' people and yours)
//   holders: the always-on copies of your rooms it reaches (they keep a room while everyone is away)
//   opening: the rooms still opening on this phone
//   applied: how far the open rooms are (it grows with every piece that came and was applied)
// and the new messages that came meanwhile are counted here. It's over once something answered and
// nothing more came for a few seconds, or a while after nothing could be reached (the rooms then say
// who is online, as always).
import { useSyncExternalStore } from 'react'
import * as bus from '../worker/bus'
import { onEvent, peersOnline } from './rooms'

export type Sync = {
  catching: boolean // the strip shows
  why: 'start' | 'back' | null // Capy opened, or came back from the background
  since: number // when the catching up began (ms, this phone's clock)
  reached: boolean // a device or a copy of your rooms answered
  opening: number
  fresh: number // new messages that came since it began
  alone: boolean // nothing reached in ALONE_MS: nobody of your rooms can be reached now
}

const POLL_MS = 500
const QUIET_MS = 4000 // something reached, and nothing more came this long: caught up
const ALONE_MS = 20 * 1000 // nothing reached in this long: the strip says so
const ALONE_SHOWN_MS = 8 * 1000 // and goes after this long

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
let applied = -1 // the rooms' applied count at the last look
let movedAt = 0 // when something last came (or something was first reached)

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
  set({ ...IDLE, catching: true, why, since: Date.now() })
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
    answer = null // a busy worker, or one before 1.0.15: the rooms' own people online tell
  }
  asking = false
  if (!current.catching) return
  const now = Date.now()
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
    const reached = current.reached || reachedNow
    set({ reached, opening, alone: !reached && opening === 0 && now - current.since >= ALONE_MS })
    if (reached && opening === 0 && now - movedAt >= QUIET_MS) return stop()
  }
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
// Once (App.tsx): the catching up begins when the rooms first come after Capy opens, and when the
// worker comes back from the background; a log out ends it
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
  // the new messages that came while it catches up (the rooms' own count of new ones)
  onEvent((event) => {
    if (event.type !== 'fresh' || !current.catching) return
    movedAt = Date.now()
    // what came was sent by someone this phone reached, whatever the next look says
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

// Only whether it catches up: a screen that shows nothing more redraws only when that changes
export function useCatching() {
  return useSyncExternalStore(subscribe, () => current.catching)
}
