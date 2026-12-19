export const KEPT_WORKLET = 'worker'

export function suspends(id: string, away: boolean, kept: boolean) {
  return away && !(kept && id === KEPT_WORKLET)
}

export const IOS_MOST_MS = 25 * 1000
export const ANDROID_MOST_MS = 8 * 1000 // Android 14's freezer stops a cached app about 10 s after it leaves the screen
export const CHECK_MS = 1000
export const SETTLE_MS = 2000

type Timer = unknown

export type LingerDeps = {
  busy(): boolean
  away(on: boolean): void
  begin(): Promise<number | null>
  end(id: number): void
  most: number
  now?: () => number
  later?: (fn: () => void, ms: number) => Timer
  cancel?: (timer: Timer) => void
}

export type Linger = {
  change(state: string): void
  poke(): void
  expired(id: number): void
  readonly state: 'front' | 'lingering' | 'away'
}

export function createLinger(deps: LingerDeps): Linger {
  const now = deps.now ?? (() => performance.now())
  const later = deps.later ?? ((fn: () => void, ms: number): Timer => setTimeout(fn, ms))
  const cancel = deps.cancel ?? ((timer: Timer) => clearTimeout(timer as any))
  let state: Linger['state'] = 'front'
  let turn = 0
  let task: number | null = null
  let timer: Timer | null = null
  let deadline = 0

  const clear = () => {
    if (timer !== null) cancel(timer)
    timer = null
  }

  function giveBack() {
    if (task === null) return
    const id = task
    task = null
    deps.end(id)
  }

  function goAway() {
    clear()
    state = 'away'
    deps.away(true)
    if (task !== null) timer = later(giveBack, SETTLE_MS)
  }

  function evaluate() {
    if (state !== 'lingering' || task === null) return
    if (!deps.busy() || now() >= deadline) goAway()
  }

  function check() {
    timer = later(() => {
      timer = null
      if (state !== 'lingering') return
      evaluate()
      if (state === 'lingering') check()
    }, CHECK_MS)
  }

  function background() {
    if (state !== 'front') return
    if (!deps.busy()) return goAway()
    state = 'lingering'
    deadline = now() + deps.most
    const mine = ++turn
    deps.begin().then(
      (id) => {
        if (mine !== turn || state !== 'lingering') {
          if (id !== null) deps.end(id)
          return
        }
        if (id === null) return goAway()
        task = id
        check()
      },
      () => {
        if (mine === turn && state === 'lingering') goAway()
      }
    )
  }

  function front() {
    turn++
    clear()
    giveBack()
    const was = state
    state = 'front'
    if (was !== 'front') deps.away(false)
  }

  return {
    change(next) {
      if (next === 'active') front()
      else if (next === 'background') background()
    },
    poke: evaluate,
    expired(id) {
      if (id !== task) return
      task = null
      if (state === 'lingering') goAway()
    },
    get state() {
      return state
    }
  }
}

const checks = new Set<() => boolean>()

export function lingerWhile(check: () => boolean) {
  checks.add(check)
  return () => {
    checks.delete(check)
  }
}

export function busy() {
  for (const check of checks) {
    try {
      if (check()) return true
    } catch {}
  }
  return false
}
