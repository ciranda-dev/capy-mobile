// Capy leaving the screen with something on its way (0.0.3; the 0.0.2 list's item 24). The worklets
// are suspended with Capy in the background (worklet.ts), which pauses the worker's connections:
// a message still going out, a file on its way or rooms coming over from another device would wait
// for Capy to come back to the front. So while something is on its way the suspension waits, within
// what the phone allows, and the worklets are always suspended before the phone stops Capy (so the
// worker pauses and resumes its connections in order, as before):
//  - iOS: a background task, about 30 s, asked of iOS and given back once it's done (IOS_MOST_MS);
//  - Android: no time is asked, but a cached app is frozen about 10 s after it leaves the screen
//    (Android 14's freezer; measured on the emulator), so at most ANDROID_MOST_MS. React Native runs
//    no JavaScript timer there in the background, so the checks are woken natively (wakeIn), and a
//    worklet's frame or a send ending looks again at once (poke).
// A build without the native side suspends at once, as before. No server and no push: a phone that
// stops Capy stops it. A call keeps going by itself (the worker cancels its own suspension in one),
// and so does the worker while Android's Stay connected in the background runs (`suspends`).
// Plain logic (test/linger.test.ts); worklet.ts gives it the worklets and the native side, busy.ts
// what's on its way.

// The worklet Android's Stay connected in the background keeps running with Capy in the back
// (src/push/stay.ts, worklet.ts keepWorkerWhile): the worker, which holds the connections to the
// rooms' peers, so their messages and calls still come. The codec and AI worklets are suspended as
// before: nothing of theirs runs for a phone in a pocket
export const KEPT_WORKLET = 'worker'

// Whether worklet `id` is suspended now: Capy away, and not the worker kept by Stay connected
export function suspends(id: string, away: boolean, kept: boolean) {
  return away && !(kept && id === KEPT_WORKLET)
}

export const IOS_MOST_MS = 25 * 1000 // iOS gives a background task about 30 s: the rest is the suspend's
export const ANDROID_MOST_MS = 8 * 1000 // before Android's freezer stops Capy (about 10 s)
export const CHECK_MS = 1000 // how often what's on its way is looked at again
export const SETTLE_MS = 2000 // the worklets told to suspend, then the task is given back

type Timer = unknown

export type LingerDeps = {
  busy(): boolean
  away(on: boolean): void // the worklets suspended (true) or running (false)
  begin(): Promise<number | null> // the platform's time in the background: a task id, or null
  end(id: number): void
  most: number // ms at most
  now?: () => number
  later?: (fn: () => void, ms: number) => Timer
  cancel?: (timer: Timer) => void
}

export type Linger = {
  change(state: string): void // AppState's
  poke(): void
  expired(id: number): void // the platform took its time back
  readonly state: 'front' | 'lingering' | 'away'
}

export function createLinger(deps: LingerDeps): Linger {
  const now = deps.now ?? Date.now
  const later = deps.later ?? ((fn: () => void, ms: number): Timer => setTimeout(fn, ms))
  const cancel = deps.cancel ?? ((timer: Timer) => clearTimeout(timer as any))
  let state: Linger['state'] = 'front'
  let turn = 0 // each trip to the background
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

  // Still something on its way, and time left? Else the worklets suspend now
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
          if (id !== null) deps.end(id) // back in front meanwhile
          return
        }
        if (id === null) return goAway() // no time to be had: as before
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
    // lingering too: the platform may have suspended the worklets itself as its time ran out
    if (was !== 'front') deps.away(false)
  }

  return {
    change(next) {
      if (next === 'active') front()
      else if (next === 'background') background()
    },
    // Something happened (a frame from a worklet, a send done): looked at again now
    poke: evaluate,
    expired(id) {
      if (id !== task) return
      task = null // the platform ended it
      if (state === 'lingering') goAway()
    },
    get state() {
      return state
    }
  }
}

// What's on its way, as busy.ts registers it: Capy lingers while any says so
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
