// iOS ignores vibration durations and has one fixed 0.4 s buzz, so each buzz is its own vibrate()
export const BUZZ_CYCLE = 2400
export const ANDROID_PATTERN = [0, 400, 200, 400, 1400]
export const IOS_TAPS = [0, 600]

type Timer = unknown

export type BuzzEnv = {
  os: string
  vibrate(pattern?: number[], repeat?: boolean): void
  cancel(): void
  setTimeout(run: () => void, ms: number): Timer
  clearTimeout(timer: Timer): void
}

export function createBuzzer(env: BuzzEnv) {
  let on = false
  let timers: Timer[] = []

  const later = (run: () => void, ms: number) => {
    const timer = env.setTimeout(() => {
      timers = timers.filter((other) => other !== timer)
      if (on) run()
    }, ms)
    timers.push(timer)
  }

  const cycle = () => {
    for (const at of IOS_TAPS) {
      if (at === 0) env.vibrate()
      else later(() => env.vibrate(), at)
    }
    later(cycle, BUZZ_CYCLE)
  }

  return {
    running: () => on,

    start() {
      if (on) return
      on = true
      if (env.os === 'android') env.vibrate(ANDROID_PATTERN, true)
      else cycle()
    },

    stop() {
      if (!on) return
      on = false
      for (const timer of timers) env.clearTimeout(timer)
      timers = []
      env.cancel()
    }
  }
}

export function phoneLetsBuzz(why: string | undefined) {
  return why !== 'dnd' && why !== 'silent'
}
