// Sheets and the system's pickers, one at a time (0.0.2, items 11–13). On iOS every sheet (a React
// Native Modal) and every picker (files, photos and videos, the camera) is presented by a view
// controller that shows one thing at a time and can't be asked while it is sliding something in
// or away:
//  - a picker asked for while a sheet is still closing is dropped without a word, and its promise
//    never settles; expo-document-picker then refuses every later pick ("Different document
//    picking in progress", what the "+" menu's File showed), here or on Recovery's saved file;
//  - a sheet asked to open while another is moving is dropped too, and React Native's Modal still
//    counts itself as shown, so its button does nothing from then on (the "+" that opened only
//    sometimes);
//  - a sheet asked to open again while it is still sliding away is presented twice, which UIKit
//    answers by ending the app.
// So each Sheet says when it moves (from asked to shown, by its own onShow, and from closed to
// gone, by its own onDismiss; Android's Modal has no onDismiss and closes at once), a sheet opens
// only once nothing else moves, and a picker waits for every sheet to settle and runs alone. Every
// wait ends by a callback; a callback that never comes (a presentation iOS dropped all the same)
// is let go after SETTLE_MS, so nothing here can wait for ever.
/* global __DEV__ */
// The hook a Modal goes through is usePresentation.ts; this file is plain logic (test/present.test.ts).

export const SETTLE_MS = 1500 // longer than any sheet's slide; only for a callback that never came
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

// A sheet starts to slide in or away: until settle(id), others wait. `then` runs if its callback
// never comes (after SETTLE_MS, or `ms`)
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

// The sheet is shown, or gone (its own callback said so)
export function settle(id: symbol) {
  const timer = moving.get(id)
  if (timer === undefined) return
  clearTimeout(timer)
  moving.delete(id)
  late.delete(id)
  flush()
}

export const isMoving = () => moving.size > 0

// Resolves once no sheet is sliding in or away (at once when none is)
export function whenSettled(): Promise<void> {
  if (moving.size === 0) return Promise.resolve()
  return new Promise((resolve) => waiting.push(resolve))
}

// ---- The system's pickers

// The picker that runs now, if any: when it was asked for, and its turn (a later one wins)
let current: { at: number; turn: number } | null = null
let turns = 0
export const DOUBLE_TAP_MS = 1500 // a picker takes about half a second to show: a second tap before is the same ask

export type Picked<T> = { ran: true; value: T } | { ran: false }

// Opens one of the system's pickers once every sheet settled, one at a time. A second ask while
// one is on its way is the same ask (a double tap). A tap that reaches Capy later, while a picker
// is said to be open, means that picker isn't on the screen (it covers Capy when it is): iOS
// dropped it, so its promise is let go and this one opens. The guard is given back however the
// picker ends: a pick, Cancel, a swipe down, an error.
export async function presentPicker<T>(open: () => Promise<T>): Promise<Picked<T>> {
  const now = Date.now()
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

// What a picker's error was, for the error log: its message only (the log redacts it)
export function rawOf(err: unknown) {
  if (err instanceof Error) return err.message
  return String(err ?? '')
}

// expo-document-picker's refusal while it still waits for an earlier pick (iOS and Android)
export const isPickInProgress = (err: unknown) => /picking in progress/i.test(rawOf(err))
