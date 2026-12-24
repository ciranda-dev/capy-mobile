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
  again: boolean
  slow: boolean
  reason: string
}

type Snapshot = { state: WatchLinkState; failed: string; sent: boolean }

export const NONE: WatchLinkState = {
  state: 'none',
  expires: 0,
  name: '',
  code: '',
  rooms: 0,
  added: 0,
  again: false,
  slow: false,
  reason: ''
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
    added: count(message.added),
    again: message.again === true,
    slow: message.slow === true,
    reason: text(message.reason, 20)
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
// an again link the person started, or took over from the app: its steps are the screen's
let mine = false
let next: (() => void) | null = null
let asking = false
let dropping = false
// the running again link is the app's, carrying rooms the watch lacks
let own = false
let delivered = true
// the person's first link was sent and the worker hasn't answered it yet
let awaiting = false
// a first link to the account's first watch carries every room joined before it
let alone = false
let joined = 0
let since = 0

export const isWatch = (device: any) =>
  typeof device?.platform === 'string' && device.platform.startsWith('watchos')

const dropCode = () => native?.cancelLink().catch((err) => console.warn('watch:', err))

const personLinking = () =>
  starting || awaiting || (current.state.state !== 'none' && !ENDED.includes(current.state.state))

async function linkAgain() {
  if (trying) missed = true
  if (!native || unknown || !wanted || trying || running || next || asking || !watches) return
  if (personLinking()) return
  trying = true
  try {
    const { reachable } = await native.status()
    const code = reachable ? await native.newCode() : null
    // the person may have begun a link of their own meanwhile
    if (
      code &&
      wanted &&
      watches > 0 &&
      !running &&
      !mine &&
      !next &&
      !asking &&
      !personLinking()
    ) {
      wanted = false
      running = unanswered = own = true
      bus.send({ type: 'watch-link-start', ...code, again: true })
      // read by a Link again that takes it over before the send ends
      delivered = false
      delivered = await native.sendLink(code.nameplate, code.secret, true)
      // the person may have taken it over meanwhile
      if (mine) set({ sent: delivered })
      if (!delivered) {
        wanted = true
        if (!mine && running && !personLinking()) {
          dropping = true
          bus.send({ type: 'watch-link-cancel' })
        }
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
  running = dropping = false
  if (!personLinking()) dropCode()
  goOn(state)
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
      joined++
    }
    rooms = ids
    linkAgain()
  } else if (message.type === 'devices' && Array.isArray(message.devices)) {
    watches = message.devices.filter(isWatch).length
    linkAgain()
  } else if (message.type === 'watch-link-state' && message.again === true) {
    const state = stateOf(message)
    // the link a start replaced ends before the worker answers that start
    if (unanswered && state.state === 'cancelled') return goOn(state.state)
    unanswered = asking = false
    if (mine) set({ state })
    // the worker says an ended one again each time it is asked
    if (running && ENDED.includes(state.state)) {
      mine = false
      againEnded(state.state, message.reason)
    } else {
      goOn(state.state)
      linkAgain()
    }
  } else if (message.type === 'watch-link-state' && unanswered) {
    asking = false
    const { state } = stateOf(message)
    // an ended one is an answer from before the start
    if (state === 'none' || ENDED.includes(state)) return goOn(state)
    // a worker from before these links took it for a first link: stopped, and never asked again
    if (mine) set({ failed: 'Something went wrong. Try again.' })
    running = unanswered = mine = false
    next = null
    unknown = true
    bus.send({ type: 'watch-link-cancel' })
  } else if (message.type === 'watch-link-state') {
    asking = false
    const state = stateOf(message)
    // what comes before the answer to the person's start is the replaced link's end, or an older answer
    if (awaiting && (state.state === 'none' || ENDED.includes(state.state))) return
    awaiting = false
    set({ state })
    const ended = ENDED.includes(state.state)
    if (ended) dropCode()
    if (state.state === 'added' && alone && joined === since) wanted = false
    // the person's next link first: the app's own waits behind it
    goOn(state.state)
    linkAgain()
  } else if (
    message.type === 'error' &&
    typeof message.request === 'string' &&
    message.request.startsWith('watch-link-')
  ) {
    const failed = text(message.message, 300) || 'Something went wrong. Try again.'
    if (message.request === 'watch-link-start') awaiting = false
    if (unanswered && message.request === 'watch-link-start' && !mine) {
      running = unanswered = false
      if (!retried) retried = wanted = true
      // no link of the app's is left to end
      if (dropping) {
        dropping = false
        goOn('failed')
      }
    } else {
      // the person's again link refused: tried once more on the next change, as the app's own
      const again = unanswered && message.request === 'watch-link-start'
      if (again) {
        running = unanswered = mine = false
        if (!retried) retried = wanted = true
      }
      // the code of a start the worker refused is no use to the watch
      if (message.request === 'watch-link-start') dropCode()
      next = null
      set({ failed })
      if (!again) linkAgain()
    }
  } else if (message.type === 'identity' && message.state !== 'ready') {
    rooms = null
    watches = 0
    wanted = running = unanswered = retried = mine = asking = dropping = own = awaiting = false
    next = null
    if (message.state === 'none') set({ state: NONE, failed: '', sent: false })
  }
})

export function useWatchLink() {
  return useSyncExternalStore((fn) => {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  }, watchLinkNow)
}

export const watchLinkNow = () => current

// a restart waits for the worker to say its link ended: that end's cancelLink then can't take the new code
function goOn(state: string) {
  if (!next) return
  if (state !== 'none' && !ENDED.includes(state)) {
    // the rooms the app's own link carried go once the person's is done
    if (running && own) wanted = true
    return bus.send({ type: 'watch-link-cancel' })
  }
  const start = next
  next = null
  start()
}

// the iPhone picks the code, types it into its own link and hands it to the watch over WatchConnectivity
export async function startWatchLink() {
  if (!native) return
  // the person's own link replaces one the app started, whose answer is no longer awaited, and its rooms
  if (running && own) wanted = true
  running = unanswered = mine = dropping = own = false
  alone = watches === 0
  since = joined
  next = null
  starting = true
  try {
    set({ state: NONE, failed: '', sent: false })
    const code = await native.newCode()
    awaiting = true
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

// a watch already linked takes the rooms joined since; one the app is linking again is shown instead
export async function relinkWatch() {
  if (!native) return
  // one the app is stopping is let end first
  if (dropping) {
    next = relinkWatch
    return
  }
  next = null
  mine = true
  if (running) {
    set({ state: NONE, failed: '', sent: delivered })
    return askWatchLink()
  }
  starting = true
  try {
    set({ state: NONE, failed: '', sent: false })
    const code = await native.newCode()
    running = unanswered = true
    own = false
    bus.send({ type: 'watch-link-start', ...code, again: true })
    set({ sent: await native.sendLink(code.nameplate, code.secret, true) })
  } catch (err) {
    console.warn('watch:', err)
    mine = false
    cancelWatchLink()
    set({ failed: 'Something went wrong. Try again.' })
  } finally {
    starting = false
  }
}

export async function restartWatchLink(again: boolean) {
  const start = again ? relinkWatch : startWatchLink
  // a link running, or an answer on its way that a start would be taken for
  if (!personLinking() && !asking) return start()
  next = start
  if (!asking) askWatchLink()
}

// while the watch hasn't answered: what the screen says, and the link its button starts
export function waitOf(state: WatchLinkState, sent: boolean, linked: boolean, canAdd: boolean) {
  if (!sent) return { note: 'unsent', retry: state.again ? 'again' : 'first' }
  if (state.again && state.slow) {
    return canAdd ? { note: 'unlinked', retry: 'new' } : { note: 'slow', retry: 'again' }
  }
  if (state.again) return { note: 'again', retry: null }
  if (state.slow) return { note: linked ? 'linkedSlow' : 'slow', retry: 'first' }
  return { note: linked ? 'linked' : 'first', retry: null }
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

// a restart the person left the screen before is not started for them
export function forgetRestart() {
  next = null
}

export function cancelWatchLink() {
  next = null
  if (running && own) wanted = true
  bus.send({ type: 'watch-link-cancel' })
  dropCode()
}

export function askWatchLink() {
  if (unanswered) return
  asking = true
  bus.send({ type: 'get-watch-link' })
}
