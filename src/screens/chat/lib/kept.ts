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

const ASK_EVERY_MS = 1000
const FRONT_EVERY_MS = 1500
const BASELINE_MS = 3000

type Item = Followed & { roomId: string; id: string; clip: boolean; ended: boolean }

const items = new Map<string, Item>()
export const kept = keyed<string[]>()
let starting = 0
let asks: number[] = []
const waiters: ((peers: PeerStatus[]) => void)[] = []
let lastAsk = -Infinity
let last: { at: number; peers: PeerStatus[] } | null = null
let timer: ReturnType<typeof setInterval> | null = null
let wired = false

export function isKept(id: string) {
  return items.has(id)
}

export function busy() {
  if (starting === 0 && items.size === 0) return false
  if (items.size > 0) ask()
  return true
}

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

export function baseline(): Promise<Baseline | null> {
  wire()
  if (last && performance.now() - last.at < ASK_EVERY_MS) {
    return Promise.resolve(baselineOf(last.peers))
  }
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
    send(performance.now())
  })
}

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
  const now = performance.now()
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
  const now = performance.now()
  if (now - lastAsk < ASK_EVERY_MS) return
  send(now)
}

function send(now: number) {
  lastAsk = now
  asks.push(now)
  if (asks.length > 8) asks = asks.slice(-8)
  bus.send({ type: 'get-blind-peers' })
}

// in the background the linger's checks ask instead, since Android runs no JavaScript timer there
function tick() {
  const want = items.size > 0 && AppState.currentState === 'active'
  if (want && !timer) timer = setInterval(ask, FRONT_EVERY_MS)
  else if (!want && timer) {
    clearInterval(timer)
    timer = null
  }
}

function answered(peers: PeerStatus[]) {
  const now = performance.now()
  last = { at: now, peers }
  for (const fn of waiters.splice(0)) fn(peers)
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
      const kinds = Array.isArray(message.kinds) ? message.kinds : []
      if (kinds.includes('clip')) return
      const now = performance.now()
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
