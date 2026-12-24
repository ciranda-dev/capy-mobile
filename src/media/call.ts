/* global __DEV__ */
import { AppState, Platform } from 'react-native'
import * as bus from '../worker/bus'
import { native, holdAudio, flipCamera, facingNow, cameraStats, onProblem } from './native'
import * as worklet from './worklet'
import * as perf from '../lib/perf'
import { onStopped as onEffectStopped } from './background'
import { emitter } from './emitter'
import { noCounts, type VideoCounts } from './call-counts'
import { createCallCamera } from './call-camera'
import { createCallRemote } from './call-remote'
import { createCallRoute } from './call-route'
import type { Reading } from './handset'
import type {
  Call,
  CallOptions,
  CameraState,
  Facing,
  Preview,
  Problem,
  Route,
  Track
} from './types'

const NO_SAMPLES = new Float32Array(0)
const COUNT_EVERY = 1000
const LOG_EVERY = 5000

let current: CallSession | null = null

export function devCall(roomId: string) {
  return __DEV__ && current?.roomId === roomId ? current : null
}

export async function startCall(roomId: string, options: CallOptions): Promise<Call> {
  if (!native) throw new Error('No media module in this build')
  if (current) current.stop()
  const session = new CallSession(roomId, options)
  current = session
  try {
    await session.start()
  } catch (err) {
    session.stop()
    throw err
  }
  return session
}

class CallSession implements Call {
  readonly roomId: string
  private options: CallOptions
  private sid: string
  private _muted: boolean
  private _keepAlive: boolean
  private releaseAudio: (() => void) | null = null
  private offs: (() => void)[] = []
  private stopped = false
  private talking = false
  private second = noCounts()
  private period = noCounts()
  private secondAt = 0
  private periodAt = 0
  private ticker: ReturnType<typeof setInterval> | null = null
  private quiet: ReturnType<typeof setInterval> | null = null
  private opusSent = false
  private fedUntil = 0
  private cam: ReturnType<typeof createCallCamera>
  private remote: ReturnType<typeof createCallRemote>
  private sound: ReturnType<typeof createCallRoute>
  private levels = emitter<[string, number]>()
  private talks = emitter<[boolean, boolean]>()
  private problems = emitter<[Problem]>()
  private samples = new Set<{ fn: (samples: Float32Array) => void; needed?: () => boolean }>()

  constructor(roomId: string, options: CallOptions) {
    this.roomId = roomId
    this.options = options
    this.sid = 'call:' + roomId
    this._muted = options.muted === true
    this._keepAlive = options.keepAlive !== false
    const count = () => this.second
    const stopped = () => this.stopped
    this.cam = createCallCamera(roomId, count, stopped)
    this.remote = createCallRemote(
      roomId,
      count,
      (key, level) => this.levels.emit(key, level),
      stopped
    )
    this.sound = createCallRoute({
      handset: options.handset !== false,
      camera: () => this.camera()
    })
  }

  async start() {
    await perf.span('call mic-open', () => worklet.request({ type: 'mic-open', sid: this.sid }))
    this.listen()
    const preview = this.options.preview as (Preview & { _hand?: () => void }) | null | undefined
    const lobbyRoute = preview ? preview.route() : null
    const lobbyCamera = preview ? preview.camera() : false
    this.releaseAudio = await holdAudio((frames) => this.mic(frames))
    if (lobbyCamera || this.options.camera) {
      await this.setCamera(true).catch(() => false)
    }
    preview?._hand?.()
    native!.setKeepAlive(this._keepAlive)
    this.service()
    const moving = this.sound.begin(lobbyRoute)
    if (moving) await moving
    this.quiet = setInterval(() => this.remote.fall(), 100)
    perf.mark('call media started')
    this.secondAt = this.periodAt = performance.now()
    this.ticker = setInterval(() => this.tick(), COUNT_EVERY)
    this.sound.run()
  }

  private tick() {
    if (this.stopped) return
    const now = performance.now()
    const counts = this.second
    const ms = now - this.secondAt
    this.second = noCounts()
    this.secondAt = now
    bus.send({
      type: 'call-frames',
      camera: this.cam.on()
        ? { read: counts.read, encoded: counts.encoded, dropped: counts.dropped, ms }
        : null,
      screen: null,
      hidden: AppState.currentState !== 'active',
      minimized: false
    })
    for (const key of Object.keys(counts) as (keyof VideoCounts)[]) {
      if (key === 'gap') this.period.gap = Math.max(this.period.gap, counts.gap)
      else this.period[key] += counts[key]
    }
    this.cam.watch(now)
    if (now - this.periodAt >= LOG_EVERY) this.log(now)
  }

  private log(now: number) {
    const counts = this.period
    const span = Math.max(1, now - this.periodAt) / 1000
    this.period = noCounts()
    this.periodAt = now
    if (!perf.on) return
    const rate = (n: number) => Math.round((n / span) * 10) / 10
    const parts = [
      'media call ' + this.roomId.slice(0, 8),
      'cam ' + this.cam.mode(),
      'read=' + rate(counts.read),
      'enc=' + rate(counts.encoded),
      'drop=' + rate(counts.dropped),
      'keys=' + counts.keys,
      'kbps=' + Math.round((counts.bytes * 8) / span / 1000),
      'send=' + this.cam.sending(),
      'in=' + rate(counts.came),
      'wait=' + rate(counts.waited),
      'drawn=' + rate(counts.drawn),
      'gap=' + counts.gap,
      'asks=' + counts.asks,
      'opus=' + rate(counts.opusOut) + '/' + rate(counts.opusIn)
    ]
    const stats = this.cam.on() ? cameraStats() : null
    if (stats) {
      parts.push(
        'sensor=' + Math.round(stats.sensorFps * 10) / 10,
        'packed=' + stats.packed,
        'captured=' + stats.captured,
        'first=' + stats.firstFrameMs,
        'running=' + stats.running,
        'interrupted=' + (stats.interrupted ?? '-'),
        'pressure=' + (stats.pressure ?? '-'),
        'range=' + (stats.range ?? '-')
      )
    }
    console.log(parts.join(' '))
  }

  private listen() {
    const { roomId, sid } = this
    this.offs.push(
      worklet.on('opus', (h) => {
        if (h.sid !== sid || this.stopped) return
        if (!this.opusSent) perf.mark('first opus out')
        this.opusSent = true
        this.second.opusOut++
        bus.send({ type: 'audio', roomId, seq: h.seq, at: h.at, data: h.data })
      }),
      worklet.on('vad', (h) => {
        if (h.sid !== sid) return
        this.setTalking(h.talking === true)
      }),
      worklet.on('level', (h) => {
        if (h.sid === sid) this.levels.emit('me', h.level)
      }),
      this.remote.listen(),
      this.cam.listen(),
      bus.on((message) => this.fromWorker(message)),
      this.sound.listen(),
      onProblem((what) => {
        if (what === 'mic-gone' || what === 'noise-off') this.problems.emit(what)
      }),
      onEffectStopped(() => {
        if (this.stopped || !this.cam.on()) return
        void this.setCamera(false)
        this.problems.emit('effect-stopped')
      })
    )
  }

  private fromWorker(message: bus.Message) {
    if (this.stopped || message.roomId !== this.roomId) return
    switch (message.type) {
      case 'audio':
        return this.remote.audio(message)
      case 'screen-audio':
        return this.remote.screenAudio(message)
      case 'video':
        return this.remote.video(message)
      case 'keyframe':
        if (message.track === 'screen') return
        return this.cam.keyframe()
      case 'call':
        return this.people(message)
    }
  }

  private people({ people, mine }: bus.Message) {
    if (!Array.isArray(people)) return
    this.remote.keep(people, mine)
    const me = people.find((person: any) => person?.me)
    this.cam.quality(typeof me?.quality?.level === 'string' ? me.quality.level : null)
    this.cam.audience(me?.audience?.camera)
  }

  private mic(frames: Uint8Array, fed = false) {
    if (this.stopped) return
    if (!fed && performance.now() < this.fedUntil) return
    worklet.post({ type: 'mic', sid: this.sid, muted: this._muted }, frames)
    if (this._muted || this.samples.size === 0) return
    let wanted = false
    for (const { needed } of this.samples) if (!needed || needed()) wanted = true
    const view = new DataView(frames.buffer, frames.byteOffset, frames.byteLength)
    for (let at = 0; at + 1924 <= frames.byteLength; at += 1924) {
      let out = NO_SAMPLES
      if (wanted) {
        out = new Float32Array(960)
        for (let i = 0; i < 960; i++) out[i] = view.getInt16(at + 4 + i * 2, true) / 32768
      }
      for (const { fn } of this.samples) {
        try {
          fn(out)
        } catch (err) {
          console.error('media listener', err)
        }
      }
    }
  }

  private setTalking(value: boolean) {
    this.talking = value
    const audible = value && !this._muted
    bus.send({ type: 'speaking', roomId: this.roomId, speaking: audible })
    this.talks.emit(value, this._muted)
  }

  devFeed(frames: Uint8Array) {
    if (!__DEV__) return
    this.fedUntil = performance.now() + 300
    this.mic(frames, true)
  }

  muted() {
    return this._muted
  }

  setMuted(value: boolean) {
    if (value === this._muted) return
    this._muted = value
    worklet.post({ type: 'mic-reset', sid: this.sid })
  }

  camera() {
    return this.cam.on()
  }

  facing() {
    return facingNow()
  }

  setCamera(on: boolean): Promise<boolean> {
    if (this.stopped) return Promise.resolve(false)
    return this.cam.set(on, () => {
      this.service()
      this.sound.sensor()
    })
  }

  cameraNow(): CameraState {
    return this.cam.state()
  }

  flip(): Promise<Facing> {
    return flipCamera()
  }

  route() {
    return this.sound.route()
  }

  routes() {
    return this.sound.routes()
  }

  pickedRoute() {
    return this.sound.picked()
  }

  setRoute(route: Route) {
    return this.sound.set(route)
  }

  handset() {
    return this.sound.handset()
  }

  setHandsetMode(on: boolean) {
    this.sound.setHandsetMode(on)
  }

  onHandset(fn: (back: Route | null) => void) {
    return this.sound.onHandset(fn)
  }

  devProximity(reading: Reading) {
    if (!__DEV__) return
    this.sound.devProximity(reading)
  }

  setKeepAlive(on: boolean) {
    this._keepAlive = on
    native!.setKeepAlive(on)
    this.service()
  }

  takeMic() {
    if (this.stopped) return false
    try {
      // JavaScript can reach a build whose native side predates it
      if (!native!.takeMic?.()) return false
    } catch (err) {
      console.warn('take mic:', err)
      return false
    }
    try {
      this.service()
    } catch (err) {
      console.warn('call service:', err)
    }
    return true
  }

  private service() {
    if (Platform.OS !== 'android' || this.stopped) return
    if (this._keepAlive) {
      const { title, text } = this.options.notification
      native!.startService(title, text, this.camera())
    } else {
      native!.stopService()
    }
  }

  onRoute(fn: (route: Route, routes: Route[]) => void) {
    return this.sound.onRoute(fn)
  }

  onLevel(fn: (key: string, level: number) => void) {
    return this.levels.on(fn)
  }

  onTalking(fn: (talking: boolean, muted: boolean) => void) {
    return this.talks.on(fn)
  }

  onVideo(fn: (key: string, track: Track, size: { width: number; height: number } | null) => void) {
    return this.remote.onVideo(fn)
  }

  onProblem(fn: (what: Problem) => void) {
    return this.problems.on(fn)
  }

  onCameraState(fn: (state: CameraState) => void) {
    return this.cam.onState(fn)
  }

  onSamples(fn: (samples: Float32Array) => void, needed?: () => boolean) {
    const entry = { fn, needed }
    this.samples.add(entry)
    return () => {
      this.samples.delete(entry)
    }
  }

  stop() {
    if (this.stopped) return
    this.stopped = true
    if (current === this) current = null
    this.sound.stop()
    if (this.quiet) clearInterval(this.quiet)
    if (this.ticker) clearInterval(this.ticker)
    for (const off of this.offs) off()
    this.offs = []
    if (this.talking) bus.send({ type: 'speaking', roomId: this.roomId, speaking: false })
    worklet.post({ type: 'mic-close', sid: this.sid })
    this.cam.stop()
    this.remote.stop()
    this.cam.release()
    this.releaseAudio?.()
    this.releaseAudio = null
    if (Platform.OS === 'android') native?.stopService()
  }
}
