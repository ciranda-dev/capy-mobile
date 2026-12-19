// Handset mode (0.0.11): whether the phone is at the ear now, for the lock (lock/state.ts), with
// nothing else imported so the lock pulls in none of the media. handset.ts writes it from the
// proximity sensor's readings while a call reads it; nothing of it is kept, logged or sent.

let ear = false
let endedAt = 0
const aways = new Set<() => void>()

// The sensor has the screen off now (a call reads it and the last reading was near)
export function atEar(): boolean {
  return ear
}

// The phone away from the ear, the screen is back within this long (Android: the sensor's 250 ms
// before it turns the screen on, then Capy's activity resumed)
export const EAR_BACK_MS = 2000

// Whether Capy back in front now is the sensor's doing: the phone is at the ear still, or it left
// the ear (the sensor said far, or the call let go of the sensor, which turns the screen back on) a
// moment ago
export function backFromEar(now: number = Date.now()): boolean {
  return ear || now - endedAt <= EAR_BACK_MS
}

// Capy left the screen for real during a trip that began at the ear (the phone slept, another app
// came up, the sensor failed): from then on it is a trip away like any other
export function onAway(fn: () => void): () => void {
  aways.add(fn)
  return () => {
    aways.delete(fn)
  }
}

// away: the reading was 'away' or 'error', which the lock hears whatever came before (the phone may
// have come away from the ear first, with another app on the screen by then)
export function setEar(next: boolean, away = false) {
  if (ear && !next) endedAt = Date.now()
  ear = next
  if (!away) return
  for (const fn of aways) {
    try {
      fn()
    } catch (err) {
      console.error('handset listener', err)
    }
  }
}
