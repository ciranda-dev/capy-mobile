// A log out holds the app until the worker answers (NEXT-ROUND-MOBILE-0.0.4 item 13; the desktop's
// 1.0.17 views/leaving.js). Log out and Log out and erase run in the worker for seconds (every room
// closed, and for an erase every core purged and the store compacted), and the app used to stay
// usable meanwhile. The core of it, pure (test/leaving.test.ts runs it in Node; store/leaving.ts wires
// it to the worker and the screens):
// - leave(kind): the confirm's button turns busy at once (phase 'busy') and the worker gets its
//   `logout`; LATER ms on, the cover comes over the whole app ('covered') unless the worker already
//   answered; SLOW_MS on, its quiet line says it is taking longer than usual (`slow`)
// - failed(message): the worker's { type: 'error', request: 'logout' }: the cover turns into a card
//   ('failed') with what went wrong, that nothing went, Back to Capy and Try again
// - done(): nobody is signed in any more: it lifts, over the first screen
// - again(): Try again; back(): Back to Capy, the account as it was
// kind: 'logout' (the words phone's Log out: the rooms stay here), 'erase' (Log out and erase) and
// 'leave' (a linked phone's Log out, which leaves the account and erases what it kept)

export type LeaveKind = 'logout' | 'erase' | 'leave'

export type Leaving = {
  kind: LeaveKind
  phase: 'busy' | 'covered' | 'failed'
  slow: boolean
  message: string | null // the worker's sentence, once it failed
}

export const LATER = 300 // ms: the busy button answers the tap; the cover comes only after it
export const SLOW_MS = 30000

type Timer = ReturnType<typeof setTimeout>

export function createLeaving({
  send,
  onChange,
  later = LATER,
  slowMs = SLOW_MS,
  setTimer = (fn: () => void, ms: number) => setTimeout(fn, ms),
  clearTimer = (timer: Timer) => clearTimeout(timer)
}: {
  send: (erase: boolean) => void // the worker's `logout`
  onChange: (state: Leaving | null, ended?: { ok: boolean }) => void
  later?: number
  slowMs?: number
  setTimer?: (fn: () => void, ms: number) => Timer
  clearTimer?: (timer: Timer) => void
}) {
  let state: Leaving | null = null
  let timers: Timer[] = []

  function set(next: Leaving | null, ended?: { ok: boolean }) {
    state = next
    onChange(state, ended)
  }

  function clear() {
    for (const timer of timers) clearTimer(timer)
    timers = []
  }

  function go() {
    if (!state) return
    send(state.kind !== 'logout')
    timers.push(
      setTimer(() => {
        if (state && state.phase !== 'failed') set({ ...state, slow: true })
      }, slowMs)
    )
  }

  return {
    current: () => state,
    // Starts it; false when one is already under way (a second tap does nothing)
    leave(kind: LeaveKind) {
      if (state) return false
      set({ kind, phase: 'busy', slow: false, message: null })
      go()
      timers.push(
        setTimer(() => {
          if (state?.phase === 'busy') set({ ...state, phase: 'covered' })
        }, later)
      )
      return true
    },
    failed(message: unknown) {
      if (!state) return
      clear()
      set({
        ...state,
        phase: 'failed',
        slow: false,
        message: typeof message === 'string' && message ? message : null
      })
    },
    again() {
      if (state?.phase !== 'failed') return
      set({ ...state, phase: 'covered', slow: false, message: null })
      go()
    },
    back() {
      if (!state) return
      clear()
      set(null, { ok: false })
    },
    done() {
      if (!state) return
      clear()
      set(null, { ok: true })
    }
  }
}
