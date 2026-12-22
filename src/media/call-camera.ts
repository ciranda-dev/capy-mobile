import { AppState, Platform } from 'react-native'
import * as bus from '../worker/bus'
import {
  holdCamera,
  facingNow,
  setCameraRate,
  restartCamera,
  cameraStats,
  multitaskingCamera,
  onCameraInterrupted
} from './native'
import * as worklet from './worklet'
import {
  createRate,
  createInFlight,
  createCameraWatch,
  shareFor,
  keyEveryOf,
  CAMERA,
  KEY_GAP_MS,
  RATE_SET_MS
} from './rules'
import { frameAllowed } from './background'
import { emitter } from './emitter'
import type { VideoCounts } from './call-counts'
import type { CameraState } from './types'

const MAX_IN_FLIGHT = 2
const STALL_MS = 3000
const RESTART_EVERY = 60000
const IDLE_FPS = 2

export function createCallCamera(roomId: string, count: () => VideoCounts, stopped: () => boolean) {
  const sid = 'camera:' + roomId
  let release: (() => void) | null = null
  let user: ((data: Uint8Array) => void) | null = null
  let videoSeq = 0
  const inFlight = createInFlight({ most: MAX_IN_FLIGHT })
  let wantKey = false
  let lastKeyAt: number | null = null
  const rate = createRate({ start: CAMERA.start, min: CAMERA.min, max: CAMERA.bitrate })
  let share = shareFor(1, CAMERA)
  let picked: { longest: number; framerate: number; since: number } | null = null
  let idle = false
  let sentAt = -Infinity
  let paced = false
  const watcher = createCameraWatch({ stallMs: STALL_MS, restartEvery: RESTART_EVERY })
  let state: CameraState = null
  const states = emitter<[CameraState]>()

  function setState(next: CameraState) {
    if (next === state) return
    state = next
    states.emit(next)
  }

  function pace() {
    if (!user) return
    paced = setCameraRate(user, idle ? IDLE_FPS : share.framerate)
  }

  function setIdle(next: boolean) {
    if (next === idle) return
    if (idle && !next) lastKeyAt = null
    idle = next
    pace()
  }

  function frame(data: Uint8Array) {
    if (stopped() || !release) return
    // fail closed: while an effect is picked, a frame the engine didn't process is never encoded
    if (!frameAllowed(data)) {
      count().dropped++
      return
    }
    const now = performance.now()
    if (watcher.frame(now)) setState(null)
    count().read++
    if (idle && !wantKey) return
    if (!paced && now - sentAt < 900 / share.framerate) return
    if (!inFlight.take(now)) {
      count().dropped++
      return
    }
    sentAt = now
    const key = lastKeyAt === null || (wantKey && now - lastKeyAt >= KEY_GAP_MS)
    if (key) {
      wantKey = false
      lastKeyAt = now
    }
    worklet.post({ type: 'cam', sid, key, bitrate: rate.bitrate, longest: share.longest }, data)
  }

  // iOS gives a backgrounded app no camera, but in picture in picture with multitasking camera
  // access: the others are told it's off, not shown a frozen picture
  function background() {
    if (Platform.OS !== 'ios') return () => {}
    let away = false
    const pause = () => {
      if (stopped() || !release || away) return
      away = true
      bus.send({ type: 'camera', roomId, on: false })
    }
    const resume = () => {
      if (stopped() || !release || !away) return
      away = false
      lastKeyAt = null
      watcher.begin(performance.now())
      setState(null)
      bus.send({ type: 'camera', roomId, on: true })
    }
    const multitasking = multitaskingCamera()
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'background' && !multitasking) pause()
      else if (next === 'active') resume()
    })
    const offInterrupted = multitasking
      ? onCameraInterrupted((reason) => {
          if (reason === 'background') pause()
          else if (reason === null) resume()
        })
      : () => {}
    return () => {
      subscription.remove()
      offInterrupted()
    }
  }

  return {
    on: () => release !== null,
    state: () => state,
    onState: states.on,
    mode: () => (release ? (idle ? 'idle' : 'on') : 'off'),
    sending: () => share.framerate + '/' + share.longest + '/' + rate.bitrate,
    listen() {
      const offs = [
        worklet.on('cam-none', (h) => {
          if (h.sid !== sid) return
          inFlight.done()
          count().dropped++
        }),
        worklet.on('vp8', (h) => {
          if (h.sid !== sid) return
          inFlight.done()
          if (stopped() || !release) return
          const counts = count()
          if (h.key) {
            lastKeyAt = performance.now()
            counts.keys++
          }
          videoSeq = (videoSeq + 1) >>> 0
          counts.encoded++
          counts.bytes += typeof h.data === 'string' ? Math.floor((h.data.length * 3) / 4) : 0
          bus.send({
            type: 'video',
            roomId,
            seq: videoSeq,
            at: h.at,
            key: h.key === true,
            data: h.data
          })
        }),
        background()
      ]
      return () => {
        for (const off of offs) off()
      }
    },
    async set(on: boolean, changed: () => void): Promise<boolean> {
      if (on && !release) {
        const { framerate, longest } = share
        await worklet.request({
          type: 'cam-open',
          sid,
          fps: framerate,
          keyEvery: keyEveryOf(framerate),
          longest
        })
        lastKeyAt = null
        inFlight.reset()
        const next = (data: Uint8Array) => frame(data)
        try {
          release = await holdCamera(next, facingNow(), framerate, { effect: true })
        } catch (err) {
          worklet.post({ type: 'cam-close', sid })
          throw err
        }
        if (stopped()) {
          release()
          release = null
          return false
        }
        user = next
        pace()
        watcher.begin(performance.now())
        setState(null)
        bus.send({ type: 'camera', roomId, on: true })
        changed()
      } else if (!on && release) {
        release()
        release = null
        user = null
        setState(null)
        worklet.post({ type: 'cam-close', sid })
        bus.send({ type: 'camera', roomId, on: false })
        changed()
      }
      return release !== null
    },
    keyframe() {
      wantKey = true
      if (idle) {
        lastKeyAt = null
        setIdle(false)
      }
      rate.ask()
    },
    quality(level: string | null) {
      rate.update(level, performance.now())
    },
    audience(takers: unknown) {
      if (!Number.isInteger(takers) || (takers as number) < 0) return
      const n = takers as number
      setIdle(n === 0)
      const next = shareFor(n, CAMERA)
      rate.cap(next.max)
      if (next.longest === share.longest && next.framerate === share.framerate) {
        picked = null
        return
      }
      const now = performance.now()
      if (!picked || picked.longest !== next.longest || picked.framerate !== next.framerate) {
        picked = { longest: next.longest, framerate: next.framerate, since: now }
        return
      }
      if (now - picked.since < RATE_SET_MS) return
      picked = null
      share = { ...share, longest: next.longest, framerate: next.framerate }
      lastKeyAt = null
      worklet.post({
        type: 'cam-rate',
        sid,
        fps: next.framerate,
        keyEvery: keyEveryOf(next.framerate)
      })
      pace()
    },
    watch(now: number) {
      if (!release || AppState.currentState !== 'active') return
      const action = watcher.tick(now)
      if (action === null) return
      const stats = cameraStats()
      console.warn(
        'media: no camera frame, ' + action,
        stats ? JSON.stringify(stats) : '(no stats in this build)'
      )
      setState(watcher.state)
      if (action === 'restart') {
        restartCamera().catch((err) => console.warn('media: camera restart', err?.message))
      }
    },
    stop() {
      worklet.post({ type: 'cam-close', sid })
    },
    release() {
      release?.()
      release = null
      user = null
      state = null
    }
  }
}
