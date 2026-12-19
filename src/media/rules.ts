// The desktop's media rules, ported as they are, so a phone in a call behaves as a computer does:
// - reorder: renderer/js/media/reorder.js, the order someone's voice is decoded in
// - createRate / keyDue / shareFor: renderer/js/media/adapt.js, the camera's bitrate, its
//   keyframes and what each person who takes it gets in a big call
// - decodable: renderer/js/media/guard.js, the keyframes a decoder may be handed
// and the phone's own: how often someone's picture is drawn (createDrawGate)
import b4a from 'b4a'

// ---- reorder.js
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

// ---- adapt.js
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
    // 1.0.15: the ceiling moves (a big call, shareFor); a lower one takes the bitrate down at once,
    // and says whether it did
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

// ---- adapt.js shareFor (1.0.15): a big call
// Every device sends its camera to each person who takes it (a full mesh, no server), so what it
// sends each of them shrinks as there are more of them: the camera's whole send stays under
// CAMERA_SEND, with a smaller picture and fewer frames as each gets less. A phone's uplink is the
// first to give out: without this, five people took 600 kbit/s each from it
export const CAMERA_SEND = 2400000
export const CAMERA_STEPS = [
  { bits: 500000, width: 1280, framerate: 24 },
  { bits: 300000, width: 960, framerate: 20 },
  { bits: 200000, width: 640, framerate: 15 },
  { bits: 0, width: 480, framerate: 15 }
]

// What the camera sends each of the `audience` people who take it: { max, longest, framerate }
// (the desktop's width is a landscape picture's long side; a phone's is portrait, so the long side)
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

// ---- someone's picture, drawn
// Each remote picture crosses the JavaScript thread on its way to the native view, so how many a
// second are drawn is capped. 0.0.3 drew one only once `every` ms had passed since the last one
// drawn, which halves a camera that comes a little faster than that (a desktop's 20 a second, 50 ms
// apart, past a 60 ms gate: 10 drawn, one in two). This lets them through at the rate they come up
// to `fps` a second, a credit that refills with time, so a camera under the cap is drawn whole (two
// that come together after a hiccup of the network too) and one over it loses frames evenly
export const DRAW_FPS = 30
const DRAW_CREDIT = 2

export function createDrawGate({ fps = DRAW_FPS }: { fps?: number } = {}) {
  const step = 1000 / fps
  let credit = 1
  let at: number | null = null
  return {
    // Whether the picture that came now is drawn (counted if so)
    take(now: number) {
      if (at !== null) credit = Math.min(DRAW_CREDIT, credit + Math.max(0, now - at) / step)
      at = now
      if (credit < 1) return false
      credit -= 1
      return true
    },
    // A view appeared: its next picture is drawn whatever came before
    reset() {
      credit = 1
      at = null
    }
  }
}

// ---- your camera, watched (0.0.4 item 7)
// The camera on, Capy in front, and no frame for `stallMs`: it is started again once ('restart'),
// and if that brings nothing back for `stallMs` more, it isn't sending ('stalled'). Any frame
// clears it. A camera that stops again within `restartEvery` of a restart goes straight to
// 'stalled' (no restart loop). The call drives it: frame() on each frame, tick() each second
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
    // The camera went on, or Capy came to the front: it has stallMs to give a frame
    begin(now: number) {
      from = now
      frameAt = 0
      state = null
    },
    // A frame came: whatever was said is over
    frame(now: number) {
      frameAt = now
      const was = state
      state = null
      return was !== null
    },
    // Each second, while the camera is on and Capy in front: what to do now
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

// ---- guard.js
export const MAX_SIDE = 4096
export const MAX_AREA = 1920 * 4096

// The size a VP8 keyframe says it has, from the first bytes of its base64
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

// ---- the camera's frames at the encoder (camera.js MAX_IN_FLIGHT)
// The desktop counts with WebCodecs' encodeQueueSize, which always comes back down; here each frame
// the codec worklet turns into VP8 frees its place, so a frame nothing comes back for (one the
// encoder made nothing of, a write the native side dropped, a worklet that started over) would hold
// its place for good and, `most` of them later, stop the camera for the rest of the call. Such a
// place is given back after `lostAfter` ms
export const LOST_FRAME_MS = 1000

export function createInFlight({
  most,
  lostAfter = LOST_FRAME_MS
}: {
  most: number
  lostAfter?: number
}) {
  let sent: number[] = [] // when each frame still waiting went, oldest first
  return {
    // Whether a frame may go now (and it is counted if so)
    take(now: number) {
      while (sent.length > 0 && now - sent[0] >= lostAfter) sent.shift()
      if (sent.length >= most) return false
      sent.push(now)
      return true
    },
    // The encoder answered the oldest one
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

// The camera on a phone: the desktop's CAMERA (camera.js), at most 640 px on its long side (each
// frame crosses the JavaScript thread on its way to the encoder: a desktop's 1280 would be four
// times the bytes). `framerate` is the most it sends (shareFor gives fewer in a big call; the native
// module takes them evenly from what the sensor gives: 20 of a 60 fps sensor, 15 of a 30), never
// 30: a worker up to 1.0.18 takes at most 60 frames of one person's camera in 2 s (presence.js
// MEDIA_IN), so 30 would lose the frames of any 2 s that come a little fast. A keyframe at least
// every KEY_EVERY_MS
export const CAMERA = {
  bitrate: 600000,
  start: 300000,
  min: 150000,
  framerate: 24,
  fps: 24, // the connection test's shape (lib/connection.ts SHAPE): what it sends at best
  longest: 640
}
export const KEY_EVERY_MS = 3000

// The frames of the camera's 3 s between keyframes at `framerate` (the desktop's 72 at 24)
export function keyEveryOf(framerate: number) {
  return Math.max(1, Math.round((framerate * KEY_EVERY_MS) / 1000))
}

// A shared screen (0.0.4 item 6): the desktop's SCREEN (camera.js), its picture at most `longest`
// on its long side (a phone's portrait screen keeps its text readable at 1280) and its frames as
// the desktop's, a keyframe every 30 (3 s at 10 a second)
export const SCREEN = {
  bitrate: 2500000,
  start: 1200000,
  min: 500000,
  fps: 10,
  keyEvery: 30,
  longest: 1280
}

// adapt.js SCREEN_SEND and shareFor's screen (1.0.15): the screen sends everyone together at most
// this many bits a second, so each of `audience` people gets a share of it, between SCREEN's min
// and its bitrate, keeping its size (text must stay readable)
export const SCREEN_SEND = 8000000

export function screenShareFor(audience: number) {
  const n = Math.max(1, Number.isInteger(audience) ? audience : 1)
  return Math.max(SCREEN.min, Math.min(SCREEN.bitrate, Math.floor(SCREEN_SEND / n)))
}
