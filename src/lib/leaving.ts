export type LeaveKind = 'logout' | 'erase' | 'leave'

export type Leaving = {
  kind: LeaveKind
  phase: 'busy' | 'covered' | 'failed'
  slow: boolean
  message: string | null
}

export const LATER = 300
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
  send: (erase: boolean) => void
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
