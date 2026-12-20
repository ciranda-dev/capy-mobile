// iOS presents one thing at a time: a sheet or picker asked for while another slides is dropped
/* global __DEV__ */

export const SETTLE_MS = 1500
const dev = () => typeof __DEV__ !== 'undefined' && __DEV__

const moving = new Map<symbol, ReturnType<typeof setTimeout>>()
const late = new Map<symbol, () => void>()
let waiting: (() => void)[] = []

function flush() {
  if (moving.size > 0) return
  const ready = waiting
  waiting = []
  for (const fn of ready) fn()
}

export function move(id: symbol, then?: () => void, ms = SETTLE_MS) {
  clearTimeout(moving.get(id))
  if (then) late.set(id, then)
  else late.delete(id)
  moving.set(
    id,
    setTimeout(() => {
      if (dev() && ms === SETTLE_MS) console.warn('present: a sheet never said it settled')
      const after = late.get(id)
      settle(id)
      after?.()
    }, ms)
  )
}

export function settle(id: symbol) {
  const timer = moving.get(id)
  if (timer === undefined) return
  clearTimeout(timer)
  moving.delete(id)
  late.delete(id)
  flush()
}

export const isMoving = () => moving.size > 0

export function whenSettled(): Promise<void> {
  if (moving.size === 0) return Promise.resolve()
  return new Promise((resolve) => waiting.push(resolve))
}

let current: { at: number; turn: number } | null = null
let turns = 0
export const DOUBLE_TAP_MS = 1500

export type Picked<T> = { ran: true; value: T } | { ran: false }

export async function presentPicker<T>(open: () => Promise<T>): Promise<Picked<T>> {
  const now = performance.now()
  if (current && now - current.at < DOUBLE_TAP_MS) return { ran: false }
  const turn = ++turns
  current = { at: now, turn }
  try {
    await whenSettled()
    const value = await open()
    return turn === turns ? { ran: true, value } : { ran: false }
  } finally {
    if (current?.turn === turn) current = null
  }
}

export function rawOf(err: unknown) {
  if (err instanceof Error) return err.message
  return String(err ?? '')
}

export const isPickInProgress = (err: unknown) => /picking in progress/i.test(rawOf(err))
