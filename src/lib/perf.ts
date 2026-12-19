/* global __DEV__ */
import { useLayoutEffect } from 'react'
// Timings for finding what makes the app stall (0.0.2's call and camera freezes): marks with the
// milliseconds since a flow began, how long a step took, and the JavaScript thread's own stalls
// (a timer that comes late by more than STALL ms). On in dev builds, and in a release built with
// EXPO_PUBLIC_CAPY_PERF=1; off (nothing runs) otherwise. Lines say step names and numbers only:
// never a name, a room, a key or a frame.
const ON = __DEV__ || process.env.EXPO_PUBLIC_CAPY_PERF === '1'

const STALL = 100 // ms late that counts as a stall of the JavaScript thread
const TICK = 50

let flow = ''
let began = 0
let last = 'idle'
let watching: ReturnType<typeof setInterval> | null = null
let expected = 0
let worst = 0
let lateSum = 0 // ms the watcher's ticks came late, since the last load line
let loadFrom = 0
let loadTimer: ReturnType<typeof setInterval> | null = null
const LOAD_EVERY = 5000
// messages over the pipes since the last load line: 'channel type' -> [count, bytes]
const traffic = new Map<string, [number, number]>()

const now = () =>
  typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now()

function log(text: string) {
  console.log('[perf] ' + text)
}

// Whether these lines are written at all (a dev build, or a release built to measure)
export const on = ON

// Whether no flow is being measured now (a screen's own flow must not end a call's)
export const idle = () => ON && !flow

// A flow begins (a call opening, a camera starting): later marks count from here
export function begin(name: string) {
  if (!ON) return
  flow = name
  began = now()
  last = name
  worst = 0
  log(name + ' begin')
  watch()
}

// A message crossed a pipe (channel: 'worker>' 'worker<' 'media>' 'media<'), counted for the load
// line while a flow runs
export function count(channel: string, type: string | undefined, bytes: number) {
  if (!ON || !flow) return
  const key = channel + ' ' + (type || '?')
  const entry = traffic.get(key)
  if (entry) {
    entry[0]++
    entry[1] += bytes
  } else traffic.set(key, [1, bytes])
}

// Every LOAD_EVERY ms of a flow: how late the JavaScript thread's timers ran (its busy share, near
// enough), what crossed the pipes per second, and how often the screens rendered and the call's
// signals changed
function load() {
  const at = now()
  const span = Math.max(1, at - loadFrom)
  loadFrom = at
  const busy = Math.min(100, Math.round((lateSum / span) * 100))
  lateSum = 0
  const rate = (n: number) => ((n * 1000) / span).toFixed(0) + '/s'
  let messages = 0
  let bytes = 0
  const pipes: string[] = []
  const screens: string[] = []
  for (const [key, [n, b]] of [...traffic].sort((a, b) => b[1][0] - a[1][0])) {
    if (key.startsWith('render ') || key.startsWith('signal ')) {
      screens.push(key + ' ' + rate(n))
      continue
    }
    messages += n
    bytes += b
    if (pipes.length < 10) {
      pipes.push(key + ' ' + rate(n) + ' ' + Math.round((b * 1000) / span / 1024) + 'KB/s')
    }
  }
  traffic.clear()
  const total = rate(messages) + ', ' + Math.round((bytes * 1000) / span / 1024) + ' KB/s'
  log(flow + ' load: JS late ' + busy + '% · ' + total + ' · ' + pipes.join(' · '))
  if (screens.length) log(flow + ' renders: ' + screens.join(' · '))
  if (updates.size) {
    const parts = [...updates].map(
      ([name, [n, ms, most]]) =>
        name + ' ' + n + '× avg ' + (ms / n).toFixed(1) + 'ms worst ' + Math.round(most) + 'ms'
    )
    updates.clear()
    log(flow + ' updates: ' + parts.join(' · '))
  }
}

// A step of the flow happened
export function mark(step: string) {
  if (!ON || !flow) return
  last = step
  log(flow + ' ' + step + ' +' + Math.round(now() - began) + 'ms')
}

// A step that takes a while: its own duration, and when it ended
export async function span<T>(step: string, run: () => Promise<T> | T): Promise<T> {
  if (!ON || !flow) return await run()
  const from = now()
  last = step
  try {
    return await run()
  } finally {
    const took = Math.round(now() - from)
    log(flow + ' ' + step + ' took ' + took + 'ms, at +' + Math.round(now() - began) + 'ms')
  }
}

// A screen's part (the chat, its list, the composer): each render counted, and how long it held
// the JavaScript thread from its render to its commit, said with the load line. Off, nothing runs
// but one effect when it mounts
const updates = new Map<string, [number, number, number]>() // name -> [count, ms, worst ms]
export function useUpdates(name: string) {
  count('render', name, 0)
  const from = ON && flow ? now() : 0
  useLayoutEffect(
    () => {
      if (!from || !flow) return
      const ms = now() - from
      const entry = updates.get(name)
      if (entry) {
        entry[0]++
        entry[1] += ms
        entry[2] = Math.max(entry[2], ms)
      } else updates.set(name, [1, ms, ms])
    },
    ON ? undefined : []
  )
}

// A synchronous step (it holds the JavaScript thread for as long as it takes)
export function sync<T>(step: string, run: () => T): T {
  if (!ON || !flow) return run()
  const from = now()
  try {
    return run()
  } finally {
    const took = Math.round(now() - from)
    log(
      flow +
        ' ' +
        step +
        ' held the JS thread ' +
        took +
        'ms, at +' +
        Math.round(now() - began) +
        'ms'
    )
  }
}

// The flow is over: the worst stall seen during it. With a name, only if that flow is the one on
export function end(step = 'end', name?: string) {
  if (!ON || !flow || (name && flow !== name)) return
  log(flow + ' ' + step + ' +' + Math.round(now() - began) + 'ms, worst JS stall ' + worst + 'ms')
  flow = ''
  if (watching) clearInterval(watching)
  watching = null
  if (loadTimer) clearInterval(loadTimer)
  loadTimer = null
  traffic.clear()
  updates.clear()
}

function watch() {
  if (watching) clearInterval(watching)
  expected = now() + TICK
  lateSum = 0
  loadFrom = now()
  traffic.clear()
  if (loadTimer) clearInterval(loadTimer)
  loadTimer = setInterval(load, LOAD_EVERY)
  watching = setInterval(() => {
    const at = now()
    const late = Math.round(at - expected)
    expected = at + TICK
    if (late > 0) lateSum += late
    if (late < STALL || !flow) return
    worst = Math.max(worst, late)
    log(
      flow +
        ' JS stall ' +
        late +
        'ms before +' +
        Math.round(at - began) +
        'ms (after ' +
        last +
        ')'
    )
  }, TICK)
  // a flow nobody ends stops being watched after five minutes
  const mine = began
  setTimeout(() => {
    if (flow && began === mine) end('timeout')
  }, 5 * 60000)
}
