// A ringing call's vibration, run from JavaScript (state/ring.ts; test/ringBuzz.test.ts): a double
// buzz once every loop of the ringtone (media/tones.ts RING_PERIOD, 2.4 s), the first at once, for
// as long as the ring lasts, as the desktop's card rings and pulses. React Native's Vibration does
// it: Android plays a waveform that repeats by itself until it is cancelled; iOS has one fixed
// system vibration of about 0.4 s and ignores any durations, so each buzz is its own vibrate() on a
// timer. With no clock, platform or Vibration of its own, so the timing can be checked anywhere.
export const BUZZ_CYCLE = 2400 // ms, one loop of the ringtone
// Android: wait, on, off, on, off (ms), repeated from the start: 400 + 200 + 400 + 1400 = BUZZ_CYCLE
export const ANDROID_PATTERN = [0, 400, 200, 400, 1400]
// iOS: when each buzz starts within a cycle (ms); 600 apart leaves a 200 ms gap after a 0.4 s buzz
export const IOS_TAPS = [0, 600]

type Timer = unknown

export type BuzzEnv = {
  os: string
  // Vibration.vibrate(pattern, repeat) on Android, Vibration.vibrate() on iOS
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

  // iOS: this cycle's buzzes, then the next cycle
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

// What the phone lets a ring's vibration do, from what the native ringer read of it (Android's
// Do Not Disturb and ringer mode; iOS says nothing of Silent mode or a Focus, and applies its own
// Haptics setting to the vibration itself)
export function phoneLetsBuzz(why: string | undefined) {
  return why !== 'dnd' && why !== 'silent'
}
