/* global __DEV__ */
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
