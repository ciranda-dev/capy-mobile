/* global __DEV__ */
// How smooth the JavaScript thread kept a motion (0.0.3 item 12): for `ms` after start(name), each
// requestAnimationFrame's distance from the one before. A frame that comes later than 1.5 frames
// (25 ms at 60 Hz) is a dropped one: the screen waited on JavaScript (a list redrawing, a sheet's
// first render). Logs one [frames] line: the frames, the dropped ones, the worst gap and the 95th
// percentile, and how many times each part rendered meanwhile (count). Dev builds, or a release built
// with EXPO_PUBLIC_CAPY_PERF=1; nothing runs otherwise. Numbers and part names only.
const ON = __DEV__ || process.env.EXPO_PUBLIC_CAPY_PERF === '1'

const FRAME = 1000 / 60
const DROPPED = FRAME * 1.5

let running: { name: string; until: number; last: number; gaps: number[] } | null = null
const renders = new Map<string, number>()

const now = () =>
  typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()

export function start(name: string, ms = 2000) {
  if (!ON) return
  renders.clear()
  const at = now()
  running = { name, until: at + ms, last: at, gaps: [] }
  const step = () => {
    if (!running) return
    const t = now()
    running.gaps.push(t - running.last)
    running.last = t
    if (t < running.until) requestAnimationFrame(step)
    else finish()
  }
  requestAnimationFrame(step)
}

// A part rendered (while a measure runs)
export function count(part: string) {
  if (!ON || !running) return
  renders.set(part, (renders.get(part) || 0) + 1)
}

function finish() {
  if (!running) return
  const { name, gaps } = running
  running = null
  const sorted = [...gaps].sort((a, b) => a - b)
  const dropped = gaps.filter((gap) => gap > DROPPED).length
  const worst = Math.round(sorted[sorted.length - 1] || 0)
  const p95 = Math.round(sorted[Math.floor(sorted.length * 0.95)] || 0)
  const parts = [...renders].map(([part, n]) => part + ' ' + n).join(' · ')
  console.log(
    `[frames] ${name}: ${gaps.length} frames, ${dropped} dropped, worst ${worst} ms, p95 ${p95} ms` +
      (parts ? ' · renders ' + parts : '')
  )
}
