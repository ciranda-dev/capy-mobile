// What you sent that no blind peer holds yet (0.0.4 item 9). A voice message, a video message or
// files are in the room's log at once, but their bytes are a core of their own (capy-worker's
// room.js: each send's own Hyperblobs core, given to the blind peers as it's made) that has to reach
// a blind peer before the phone stops Capy: iOS suspends it seconds after it leaves the screen, and
// then nobody can play the message ("No device connected to you has it yet") until this phone opens
// Capy again. So each such send is followed until the worker has written all of it (its 'uploads',
// busy.js: a recording's pieces count until its end is written) and a blind peer holds it (asked
// with get-blind-peers, judged by keptRules.ts): until then its bubble says "Sending…" (Bubble.tsx)
// and Capy keeps going in the background, within what the phone allows (src/worker/busy.ts and
// linger.ts). A send is followed for 10 minutes at most, and only while Capy runs: nothing of it is
// kept anywhere. With no blind peers (none in package.json#capy), there is nothing to wait for.
import { AppState } from 'react-native'
import * as bus from '../../../worker/bus'
import { keyed } from './live'
import {
  baselineOf,
  judge,
  peersOf,
  type Baseline,
  type Followed,
  type PeerStatus
} from './keptRules'

const ASK_EVERY_MS = 1000 // at most this often, while something is followed
const FRONT_EVERY_MS = 1500 // how often, with Capy on screen
const BASELINE_MS = 3000 // the most a send waits for the counts before it

type Item = Followed & { roomId: string; id: string; clip: boolean; ended: boolean }

const items = new Map<string, Item>() // message id ->
// roomId -> the ids of its messages still followed (what the bubbles read)
export const kept = keyed<string[]>()
let starting = 0 // sends handed over that have no message id yet
let asks: number[] = [] // when each get-blind-peers still unanswered was sent
const waiters: ((peers: PeerStatus[]) => void)[] = [] // baseline()s waiting for the next answer
let lastAsk = 0
let last: { at: number; peers: PeerStatus[] } | null = null
let timer: ReturnType<typeof setInterval> | null = null
let wired = false

// Is this message of yours still on its way to the blind peers?
export function isKept(id: string) {
  return items.has(id)
}

// Something is on its way: a send being handed over, or one no blind peer holds yet
export function busy() {
  if (starting === 0 && items.size === 0) return false
  if (items.size > 0) ask()
  return true
}

// A send begins (before its message has an id): Capy keeps going meanwhile. Returns its end
export function starts() {
  wire()
  starting++
  let done = false
  return () => {
    if (done) return
    done = true
    starting--
  }
}

// The counts just before a send, to judge it against (null when the worker doesn't answer soon)
export function baseline(): Promise<Baseline | null> {
  wire()
  if (last && Date.now() - last.at < ASK_EVERY_MS) return Promise.resolve(baselineOf(last.peers))
  return new Promise((resolve) => {
    let late: ReturnType<typeof setTimeout> | null = null
    const done = (peers: PeerStatus[]) => {
      if (late) clearTimeout(late)
      resolve(baselineOf(peers))
    }
    late = setTimeout(() => {
      const at = waiters.indexOf(done)
      if (at !== -1) waiters.splice(at, 1)
      resolve(null)
    }, BASELINE_MS)
    waiters.push(done)
    send(Date.now())
  })
}

// Follows a send that is in the room as message `id`: files the worker has written already
// (written), or a recording whose pieces it still writes (ended() once its end was sent)
export function follow(
  roomId: string,
  id: string,
  {
    base,
    size,
    clip = false,
    written = false
  }: { base: Baseline | null; size: number; clip?: boolean; written?: boolean }
) {
  wire()
  const now = Date.now()
  items.set(id, {
    roomId,
    id,
    at: now,
    written: written ? now : null,
    base,
    size,
    clip,
    ended: !clip
  })
  kept.update(roomId, (list = []) => (list.includes(id) ? list : [...list, id]))
  tick()
}

// A recording's last piece and its end went to the worker: written once its 'uploads' stop
// counting a recording
export function ended(id: string) {
  const item = items.get(id)
  if (item) item.ended = true
}

function drop(id: string) {
  const item = items.get(id)
  if (!item) return
  items.delete(id)
  kept.update(item.roomId, (list = []) => list.filter((other) => other !== id))
  if (items.size === 0) tick()
}

function ask() {
  const now = Date.now()
  if (now - lastAsk < ASK_EVERY_MS) return
  send(now)
}

function send(now: number) {
  lastAsk = now
  asks.push(now)
  if (asks.length > 8) asks = asks.slice(-8)
  bus.send({ type: 'get-blind-peers' })
}

// With Capy on screen, asked on a timer while something is followed; in the background the
// linger's own checks ask (busy), since Android runs no JavaScript timer there
function tick() {
  const want = items.size > 0 && AppState.currentState === 'active'
  if (want && !timer) timer = setInterval(ask, FRONT_EVERY_MS)
  else if (!want && timer) {
    clearInterval(timer)
    timer = null
  }
}

function answered(peers: PeerStatus[]) {
  const now = Date.now()
  last = { at: now, peers }
  for (const fn of waiters.splice(0)) fn(peers)
  // what it answers was asked at the oldest ask still waiting; one nobody here asked (the keys
  // sent at boot) is only kept as the latest counts
  const asked = asks.shift()
  if (asked === undefined) return
  for (const item of [...items.values()]) {
    if (judge(item, peers, asked, now) !== 'wait') drop(item.id)
  }
}

function wire() {
  if (wired) return
  wired = true
  bus.on((message) => {
    if (message.type === 'blind-peers') {
      answered(peersOf(message.peers))
    } else if (message.type === 'uploads') {
      // the stores are written: a recording whose end went is all there now
      const kinds = Array.isArray(message.kinds) ? message.kinds : []
      if (kinds.includes('clip')) return
      const now = Date.now()
      for (const item of items.values()) {
        if (item.clip && item.ended && item.written === null) item.written = now
      }
    } else if (message.type === 'identity' && message.state !== 'ready') {
      for (const id of [...items.keys()]) drop(id)
    } else if (
      (message.type === 'room-left' || message.type === 'room-erased') &&
      typeof message.roomId === 'string'
    ) {
      for (const item of [...items.values()]) {
        if (item.roomId === message.roomId) drop(item.id)
      }
    }
  })
  AppState.addEventListener('change', tick)
}
