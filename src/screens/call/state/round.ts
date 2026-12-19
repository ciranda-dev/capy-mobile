// The call's round (11.6), the desktop's renderer/js/views/call/round.js without its DOM: everyone
// in the call speaks in turn for 1, 1:30 or 2 minutes, in an order drawn at random that is the same
// on every device; anyone presses Next, Skip, pause or End. The worker keeps the state in the call's
// presence (workers/lib/round.js) and sends it as 'round'; this only reads it and asks.
import * as bus from '../../../worker/bus'
import { createSignal } from './store'
import { listOf, numberOf, textOf } from '../lib/safe'

export const CHOICES = [60, 90, 120] // seconds each, as workers/lib/round.js offers them
const MAX_ORDER = 200
const MAX_SECS = 3600

export type Round = {
  gen: string
  order: string[]
  turn: number
  current: string
  paused: boolean
  finished: boolean
  secs: number
  warnMs: number
  elapsed: number
  since: number
}

const rounds = new Map<string, Round>()
let choice = 60
export const signal = createSignal('round')

function cleanRound(raw: any): Omit<Round, 'since'> | null {
  if (!raw || typeof raw !== 'object') return null
  const order = listOf(raw.order)
    .filter((key) => typeof key === 'string')
    .slice(0, MAX_ORDER) as string[]
  const turn = Math.max(0, Math.floor(numberOf(raw.turn, 0)))
  return {
    gen: textOf(raw.gen, 50),
    order,
    turn,
    current: typeof raw.current === 'string' ? raw.current : (order[turn] ?? ''),
    paused: raw.paused === true,
    finished: raw.finished === true,
    secs: Math.min(MAX_SECS, Math.max(1, numberOf(raw.secs, 60))),
    warnMs: Math.max(0, numberOf(raw.warnMs, 20000)),
    elapsed: Math.max(0, numberOf(raw.elapsed, 0))
  }
}

let wired = false
export function init() {
  if (wired) return
  wired = true
  bus.on((message) => {
    if (message.type !== 'round' || typeof message.roomId !== 'string') return
    const round = cleanRound(message.round)
    if (round) rounds.set(message.roomId, { ...round, since: Date.now() - round.elapsed })
    else rounds.delete(message.roomId)
    signal.changed()
  })
}

export function roundOf(roomId: string | null | undefined) {
  return roomId ? rounds.get(roomId) || null : null
}

// How the timer stands: { elapsed, total, left, phase: 'ok' | 'warn' | 'over' } or null
export function timerOf(round: Round | null, now = Date.now()) {
  if (!round || round.finished) return null
  const elapsed = round.paused ? round.elapsed : Math.max(0, now - round.since)
  const total = Math.max(1, round.secs) * 1000
  const phase: 'ok' | 'warn' | 'over' =
    elapsed >= total ? 'over' : elapsed >= total - round.warnMs ? 'warn' : 'ok'
  return { elapsed, total, left: total - elapsed, phase }
}

export function choiceNow() {
  return choice
}

export function pick(secs: number) {
  choice = secs
  signal.changed()
}

export function start(roomId: string) {
  bus.send({ type: 'round-start', roomId, secs: choice })
}

export function act(roomId: string, action: 'next' | 'skip' | 'pause' | 'resume' | 'stop') {
  bus.send({ type: 'round-act', roomId, action })
}

export function drop(roomId: string) {
  rounds.delete(roomId)
  signal.changed()
}

export function tick() {
  if (rounds.size > 0) signal.changed()
}
