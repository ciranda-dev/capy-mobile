let ear = false
let endedAt = -Infinity
const aways = new Set<() => void>()

export function atEar(): boolean {
  return ear
}

export const EAR_BACK_MS = 2000

export function backFromEar(now: number = performance.now()): boolean {
  return ear || now - endedAt <= EAR_BACK_MS
}

export function onAway(fn: () => void): () => void {
  aways.add(fn)
  return () => {
    aways.delete(fn)
  }
}

export function setEar(next: boolean, away = false) {
  if (ear && !next) endedAt = performance.now()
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
