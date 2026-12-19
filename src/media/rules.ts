import b4a from 'b4a'

const HOLD = 2
const HOLD_MS = 40
const RESTART = 50

export function createReorder<T>(deliver: (item: T, lost: number) => void) {
  const waiting = new Map<number, T>()
  let next: number | null = null
  let lost = 0
  let timer: ReturnType<typeof setTimeout> | null = null

  function release(giveUp: boolean) {
    if (timer) clearTimeout(timer)
    timer = null
    while (waiting.size > 0 && next !== null) {
      if (waiting.has(next)) {
        const item = waiting.get(next) as T
        waiting.delete(next)
        deliver(item, lost)
        lost = 0
        giveUp = false
      } else if (giveUp || waiting.size >= HOLD) {
        lost++
      } else {
        timer = setTimeout(() => release(true), HOLD_MS)
        return
      }
      next = (next + 1) >>> 0
    }
  }

  return {
    push(seq: number, item: T) {
      const ahead = next === null ? 0 : (seq - next) | 0
      if (next === null || Math.abs(ahead) > RESTART) {
        waiting.clear()
        lost = 0
        next = seq
      } else if (ahead < 0 || waiting.has(seq)) {
        return
      }
      waiting.set(seq, item)
      release(false)
    },
    close() {
      if (timer) clearTimeout(timer)
      waiting.clear()
    }
  }
}

export const RATE_STEP_MS = 2000
export const RATE_SET_MS = 4000
export const RATE_UP = 0.1
export const RATE_DOWN = 0.7
export const RATE_ASKS = 2
export const KEY_GAP_MS = 2000

export function createRate({ start, min, max }: { start: number; min: number; max: number }) {
  let target = Math.max(min, Math.min(max, start))
  let applied = target
  let stepAt: number | null = null
  let setAt: number | null = null
  let asks = 0
  return {
    get bitrate() {
      return applied
    },
    ask() {
      asks++
    },
    cap(value: number) {
      max = Math.max(min, value)
      target = Math.min(target, max)
      if (applied <= max) return false
      applied = max
      return true
    },
    update(level: string | null, now: number): number | null {
      if (stepAt === null) stepAt = now
      if (setAt === null) setAt = now
      if (now - stepAt < RATE_STEP_MS) return null
      stepAt = now
      const lossy = asks >= RATE_ASKS
      asks = 0
      const down = level === 'poor' || lossy
      if (down) target = Math.max(min, Math.round(target * RATE_DOWN))
      else if (level === 'good') target = Math.min(max, Math.round(target + (max - min) * RATE_UP))
      if (target === applied) return null
      if (!down && now - setAt < RATE_SET_MS) return null
      applied = target
      setAt = now
      return applied
    }
  }
}

export function keyDue({
  wanted,
  sinceKey,
  keyEvery,
  lastKeyAt,
  now
}: {
  wanted: boolean
  sinceKey: number
  keyEvery: number
  lastKeyAt: number | null
  now: number
}) {
  if (lastKeyAt === null) return true
  if (sinceKey >= keyEvery) return true
  return wanted === true && now - lastKeyAt >= KEY_GAP_MS
}

export const CAMERA_SEND = 2400000
export const CAMERA_STEPS = [
  { bits: 500000, width: 1280, framerate: 24 },
  { bits: 300000, width: 960, framerate: 20 },
  { bits: 200000, width: 640, framerate: 15 },
  { bits: 0, width: 480, framerate: 15 }
]

export function shareFor(
  audience: number | null | undefined,
  options: { bitrate: number; min: number; framerate: number; longest: number }
) {
  const n = Math.max(1, Number.isInteger(audience) ? (audience as number) : 1)
  const max = Math.max(options.min, Math.min(options.bitrate, Math.floor(CAMERA_SEND / n)))
  const step =
    CAMERA_STEPS.find((item) => max >= item.bits) ?? CAMERA_STEPS[CAMERA_STEPS.length - 1]
  return {
    max,
    longest: Math.min(options.longest, step.width),
    framerate: Math.min(options.framerate, step.framerate)
  }
}

export const DRAW_FPS = 30
const DRAW_CREDIT = 2

export function createDrawGate({ fps = DRAW_FPS }: { fps?: number } = {}) {
  const step = 1000 / fps
  let credit = 1
  let at: number | null = null
  return {
    take(now: number) {
      if (at !== null) credit = Math.min(DRAW_CREDIT, credit + Math.max(0, now - at) / step)
      at = now
      if (credit < 1) return false
      credit -= 1
      return true
    },
    reset() {
      credit = 1
      at = null
    }
  }
}

export type CameraWatchState = null | 'restarting' | 'stalled'

export function createCameraWatch({
  stallMs = 3000,
  restartEvery = 60000
}: { stallMs?: number; restartEvery?: number } = {}) {
  let frameAt = 0
  let from = 0
  let restartedAt = -Infinity
  let state: CameraWatchState = null
  return {
    get state() {
      return state
    },
    begin(now: number) {
      from = now
      frameAt = 0
      state = null
    },
    frame(now: number) {
      frameAt = now
      const was = state
      state = null
      return was !== null
    },
    tick(now: number): 'restart' | 'stalled' | null {
      if (now - Math.max(frameAt, from) < stallMs) return null
      if (state === null) {
        if (now - restartedAt < restartEvery) {
          state = 'stalled'
          return 'stalled'
        }
        restartedAt = now
        from = now
        state = 'restarting'
        return 'restart'
      }
      if (state === 'restarting') {
        state = 'stalled'
        return 'stalled'
      }
      return null
    }
  }
}

export const MAX_SIDE = 4096
export const MAX_AREA = 1920 * 4096

function vp8Size(base64: string) {
  if (typeof base64 !== 'string' || base64.length < 16) return null
  let bytes: Uint8Array
  try {
    bytes = (b4a as any).from(base64.slice(0, 16), 'base64')
  } catch {
    return null
  }
  if (bytes.length < 10) return null
  if ((bytes[0] & 1) !== 0) return null
  if (bytes[3] !== 0x9d || bytes[4] !== 0x01 || bytes[5] !== 0x2a) return null
  const width = (bytes[6] | (bytes[7] << 8)) & 0x3fff
  const height = (bytes[8] | (bytes[9] << 8)) & 0x3fff
  return { width, height }
}

export function decodable(base64: string, key: boolean) {
  if (!key) return true
  const size = vp8Size(base64)
  if (size === null) return false
  const { width, height } = size
  if (width < 1 || height < 1 || width > MAX_SIDE || height > MAX_SIDE) return false
  return width * height <= MAX_AREA
}

export const LOST_FRAME_MS = 1000

export function createInFlight({
  most,
  lostAfter = LOST_FRAME_MS
}: {
  most: number
  lostAfter?: number
}) {
  let sent: number[] = []
  return {
    take(now: number) {
      while (sent.length > 0 && now - sent[0] >= lostAfter) sent.shift()
      if (sent.length >= most) return false
      sent.push(now)
      return true
    },
    done() {
      sent.shift()
    },
    reset() {
      sent = []
    },
    get size() {
      return sent.length
    }
  }
}

// never 30 fps: an older worker takes at most 60 frames of one camera in 2 s and would drop the rest
export const CAMERA = {
  bitrate: 600000,
  start: 300000,
  min: 150000,
  framerate: 24,
  fps: 24,
  longest: 640
}
export const KEY_EVERY_MS = 3000

export function keyEveryOf(framerate: number) {
  return Math.max(1, Math.round((framerate * KEY_EVERY_MS) / 1000))
}

export const SCREEN = {
  bitrate: 2500000,
  start: 1200000,
  min: 500000,
  fps: 10,
  keyEvery: 30,
  longest: 1280
}

export const SCREEN_SEND = 8000000

export function screenShareFor(audience: number) {
  const n = Math.max(1, Number.isInteger(audience) ? audience : 1)
  return Math.max(SCREEN.min, Math.min(SCREEN.bitrate, Math.floor(SCREEN_SEND / n)))
}
