/* global __DEV__ */
// A call's sound and pictures on the phone, as the desktop's renderer/js/views/call.js and
// renderer/js/media/voice.js + camera.js run them, over the same pipe messages: your voice goes
// to the worker as `audio` { roomId, seq, at, data } (Opus, base64, one per 20 ms, numbered one by
// one with nothing sent while muted), your camera as `video` { roomId, seq, at, key, data } (whole
// VP8 frames; the worker cuts them into the datagrams and numbers them), what your detector hears
// as `speaking`, your camera's state as `camera`; the others' `audio` and `video` come back with
// `from`, and `keyframe` asks a sender for one. The worker measures the link (quality.js) and says
// it on `call`; the camera's bitrate follows it, and what it sends each person follows how many take
// it (adapt.js createRate, shareFor). What went through each stage is counted (VideoCounts below):
// each second to the worker's call log as `call-frames`, as the desktop's window does, and every
// 5 s to the dev log.
import { AppState, Platform } from 'react-native'
import * as bus from '../worker/bus'
import {
  native,
  holdAudio,
  holdCamera,
  flipCamera,
  facingNow,
  setCameraRate,
  restartCamera,
  cameraStats,
  onRoute as onNativeRoute,
  onProblem
} from './native'
import * as worklet from './worklet'
import * as perf from '../lib/perf'
import {
  createReorder,
  createRate,
  createInFlight,
  createDrawGate,
  createCameraWatch,
  decodable,
  shareFor,
  keyEveryOf,
  CAMERA,
  KEY_GAP_MS,
  RATE_SET_MS
} from './rules'
import { wantOf, onWants } from './wants'
import { heardOf } from './heard'
import { frameAllowed, onStopped as onEffectStopped } from './background'
import { startSensor, type Reading } from './handset'
import {
  NO_HANDSET,
  far,
  near,
  pickOf,
  sensorWanted,
  systemRoute,
  type Handset
} from './handset-rules'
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

const PICTURE_FORMAT = Platform.OS === 'ios' ? 'nv12' : 'rgba'
// Each remote picture crosses the JavaScript thread on its way from the codec worklet to the native
// view, so its size and rate are what a call costs that thread: a camera's picture at most
// `longest` pixels on its long side (a desktop sends up to 1280; the native view scales it to the
// tile), a shared screen's whole (it is zoomed into); drawn at the rate it comes, up to `fps` a
// second (rules.ts createDrawGate; 0.0.3 drew one at most every 60 ms, which showed a desktop's 20
// frames a second as 10)
const knobs = { longest: 640, fps: 30 }
// Dev builds: both can be changed while measuring (src/lib/perf.ts)
if (__DEV__) (globalThis as any).__capyPictures = knobs
const QUIET_AFTER = 300 // ms without a frame from someone: their level falls to 0 (voice.js)
const ASK_EVERY = 1000 // ms between keyframe requests to one sender (camera.js)
const MAX_IN_FLIGHT = 2 // camera frames at the encoder before the next is dropped (camera.js)
const NO_SAMPLES = new Float32Array(0) // a 20 ms piece nobody needs the samples of
// 0.0.4 item 7: the camera on and no frame from it for this long, with Capy in front: the capture
// is started again once, by itself; still none this long after: your tile says the camera isn't
// sending. A camera that stalls again within RESTART_EVERY goes straight to saying so
// (rules.ts createCameraWatch)
const STALL_MS = 3000
const RESTART_EVERY = 60000
// Nobody takes your camera (alone in the call, or off everyone's page): it hands over this few
// frames a second, encoded by nobody, so a camera that stops is still noticed
const IDLE_FPS = 2
const COUNT_EVERY = 1000 // ms: the call log's line (the worker's calllog.js)
// ms a route asked of the phone counts as where the sound is before the phone reports it (iOS
// reports at once; Android 300 ms after a change)
const ASKED_FOR = 1500
const LOG_EVERY = 5000 // ms: the dev log's line

type Fn<T extends any[]> = (...args: T) => void

function emitter<T extends any[]>() {
  const set = new Set<Fn<T>>()
  return {
    on(fn: Fn<T>) {
      set.add(fn)
      return () => {
        set.delete(fn)
      }
    },
    emit(...args: T) {
      for (const fn of set) {
        try {
          fn(...args)
        } catch (err) {
          console.error('media listener', err)
        }
      }
    },
    get size() {
      return set.size
    }
  }
}

function routeOf(value: string): Route {
  return value === 'earpiece' || value === 'bluetooth' || value === 'wired' ? value : 'speaker'
}

// A headset or Bluetooth: the system's pick, whatever was asked before
function headset(route: Route) {
  return route === 'bluetooth' || route === 'wired'
}

// ---- the lobby

let lobbyCount = 0

export async function openPreview({
  camera = false,
  facing = 'front'
}: { camera?: boolean; facing?: Facing } = {}): Promise<Preview> {
  if (!native) throw new Error('No media module in this build')
  const sid = 'lobby:' + ++lobbyCount
  const levels = emitter<[number]>()
  const routes = emitter<[Route, Route[]]>()
  let state = native.getRoute()
  let releaseCamera: (() => void) | null = null
  let closed = false
  await perf.span('lobby mic-open', () => worklet.request({ type: 'mic-open', sid }))
  let firstLevel = true
  const offLevel = worklet.on('level', (header) => {
    if (header.sid !== sid) return
    if (firstLevel) {
      firstLevel = false
      perf.mark('lobby first level')
    }
    levels.emit(header.level)
  })
  const releaseAudio = await holdAudio((frames) => {
    if (!closed) worklet.post({ type: 'mic', sid, encode: false }, frames)
  })
  state = native.getRoute()
  const offRoute = onNativeRoute((next) => {
    state = next
    routes.emit(routeOf(next.route), next.routes.map(routeOf))
  })
  // the person's background effect applies to the lobby's camera (background.ts)
  if (camera) releaseCamera = await holdCamera(null, facing, undefined, { effect: true })

  const preview: Preview & { _hand(): void } = {
    onLevel: levels.on,
    camera: () => releaseCamera !== null,
    facing: () => facingNow(),
    async setCamera(on: boolean) {
      if (on && !releaseCamera) {
        releaseCamera = await holdCamera(null, facingNow(), undefined, { effect: true })
      }
      if (!on && releaseCamera) {
        releaseCamera()
        releaseCamera = null
      }
      return releaseCamera !== null
    },
    flip: () => flipCamera(),
    route: () => routeOf(state.route),
    routes: () => state.routes.map(routeOf),
    async setRoute(route: Route) {
      await native!.setRoute(route)
    },
    onRoute: routes.on,
    close() {
      if (closed) return
      closed = true
      offLevel()
      offRoute()
      worklet.post({ type: 'mic-close', sid })
      releaseCamera?.()
      releaseCamera = null
      releaseAudio()
    },
    // The call takes over: it holds the microphone and the camera itself, then this lets go
    _hand() {
      preview.close()
    }
  }
  return preview
}

// ---- the call

let current: CallSession | null = null

// Dev builds only: the call in this room, for devtest.ts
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

type Remote = {
  reorder: ReturnType<typeof createReorder<string>>
  level: number
  heardAt: number
}

type Picture = {
  seq: number | null
  waitKey: boolean
  askedAt: number
  gate: ReturnType<typeof createDrawGate>
  drawnAt: number // when its last picture was drawn (the dev log's longest gap between two)
  size: { width: number; height: number } | null
  track: Track
  from: string
}

// What went through the call's video, counted (never a frame's bytes, only how many): your camera
// (frames it gave the call, encoded, dropped because the encoder was behind or made nothing of them,
// keyframes, bytes out) and the others' (frames that came, frames left out while waiting for a
// keyframe, pictures drawn, and the longest wait between two pictures of one person)
type VideoCounts = {
  read: number
  encoded: number
  dropped: number
  keys: number
  bytes: number
  came: number
  waited: number
  drawn: number
  gap: number
  asks: number
  opusOut: number
  opusIn: number
}

function noCounts(): VideoCounts {
  return {
    read: 0,
    encoded: 0,
    dropped: 0,
    keys: 0,
    bytes: 0,
    came: 0,
    waited: 0,
    drawn: 0,
    gap: 0,
    asks: 0,
    opusOut: 0,
    opusIn: 0
  }
}

class CallSession implements Call {
  readonly roomId: string
  private options: CallOptions
  private sid: string
  private camSid: string
  private _muted: boolean
  private _keepAlive: boolean
  private releaseAudio: (() => void) | null = null
  private releaseCamera: (() => void) | null = null
  private offs: (() => void)[] = []
  private stopped = false
  private talking = false
  private remotes = new Map<string, Remote>()
  private pictures = new Map<string, Picture>()
  private routeState = { route: 'speaker', routes: ['speaker'] }
  private videoSeq = 0
  private inFlight = createInFlight({ most: MAX_IN_FLIGHT })
  private wantKey = false
  private lastKeyAt: number | null = null
  private rate = createRate({ start: CAMERA.start, min: CAMERA.min, max: CAMERA.bitrate })
  // What your camera sends each person who takes it now (adapt.js shareFor), a new picture held
  // RATE_SET_MS first so it doesn't flap, and whether anyone takes it at all
  private share = shareFor(1, CAMERA)
  private picked: { longest: number; framerate: number; since: number } | null = null
  private idle = false
  private sentAt = 0 // when the last frame went to the encoder
  private paced = false // this build's camera hands frames at the call's rate itself
  private cameraUser: ((frame: Uint8Array) => void) | null = null
  // 0.0.4 item 7: is the camera really giving frames
  private cameraWatch = createCameraWatch({ stallMs: STALL_MS, restartEvery: RESTART_EVERY })
  private cameraState: CameraState = null
  private quiet: ReturnType<typeof setInterval> | null = null
  // What went through this call: each second for the call log, each LOG_EVERY for the dev log
  private second = noCounts()
  private period = noCounts()
  private secondAt = 0
  private periodAt = 0
  private ticker: ReturnType<typeof setInterval> | null = null
  private opusSent = false
  private fedUntil = 0
  // Handset mode (0.0.11, handset-rules.ts): Settings' switch, whether the sensor is read now, the
  // stop of the one being read, each start counted (a start that resolves after a stop lets go),
  // whether it failed for this call, and the earpiece's turn
  private _handsetMode: boolean
  private running = false
  private sensing = false
  private sensorStop: (() => void) | null = null
  private sensorTurn = 0
  private sensorFailed = false
  private hand: Handset = NO_HANDSET
  // A route asked of the phone and not reported back yet: a near and a far in quick succession (a
  // hand passing over the sensor) go by it, not by the report from before (ASKED_FOR at most)
  private asked: { route: Route; at: number } | null = null

  private levels = emitter<[string, number]>()
  private talks = emitter<[boolean, boolean]>()
  private videos = emitter<[string, Track, { width: number; height: number } | null]>()
  private problems = emitter<[Problem]>()
  private routeChanges = emitter<[Route, Route[]]>()
  private cameraStates = emitter<[CameraState]>()
  private handsets = emitter<[Route | null]>()
  private samples = new Set<{ fn: (samples: Float32Array) => void; needed?: () => boolean }>()

  constructor(roomId: string, options: CallOptions) {
    this.roomId = roomId
    this.options = options
    this.sid = 'call:' + roomId
    this.camSid = 'camera:' + roomId
    this._muted = options.muted === true
    this._keepAlive = options.keepAlive !== false
    this._handsetMode = options.handset !== false
  }

  async start() {
    const { roomId, sid } = this
    await perf.span('call mic-open', () => worklet.request({ type: 'mic-open', sid }))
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
    this.routeState = native!.getRoute()
    // The route: the lobby's pick, else the speaker for a video call and the earpiece for a
    // voice one, unless a headset or Bluetooth is there (the system's own pick then stays)
    const hasHeadset = this.routeState.routes.some(
      (route) => route === 'bluetooth' || route === 'wired'
    )
    const route = lobbyRoute ?? (hasHeadset ? null : this.camera() ? 'speaker' : 'earpiece')
    if (route && route !== this.routeState.route) {
      // the route a first near remembers, also before the phone reports it (handset mode)
      this.asked = { route, at: Date.now() }
      await native!.setRoute(route).catch(() => {})
    }
    this.quiet = setInterval(() => this.fall(), 100)
    perf.mark('call media started')
    this.secondAt = this.periodAt = Date.now()
    this.ticker = setInterval(() => this.tick(), COUNT_EVERY)
    // the route is set: from here the sensor may move it (handset mode, with the camera off)
    this.running = true
    this.sensor()
    void roomId
  }

  // Each second: the counts to the call log, the camera watched, and every LOG_EVERY the dev log
  private tick() {
    if (this.stopped) return
    const now = Date.now()
    const counts = this.second
    const ms = now - this.secondAt
    this.second = noCounts()
    this.secondAt = now
    // The desktop's call-frames (1.0.18, the worker's calllog.js): read, encoded and dropped of the
    // camera that second; frames a big call or nobody taking it leaves out on purpose are neither
    bus.send({
      type: 'call-frames',
      camera: this.releaseCamera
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
    this.watch(now)
    if (now - this.periodAt >= LOG_EVERY) this.log(now)
  }

  // The dev log's line (dev builds, or a release built with EXPO_PUBLIC_CAPY_PERF=1): frames a
  // second at each stage, measured here, and what the native camera says it did. Counts only
  private log(now: number) {
    const counts = this.period
    const span = Math.max(1, now - this.periodAt) / 1000
    this.period = noCounts()
    this.periodAt = now
    if (!perf.on) return
    const rate = (n: number) => Math.round((n / span) * 10) / 10
    const parts = [
      'media call ' + this.roomId.slice(0, 8),
      'cam ' + (this.releaseCamera ? (this.idle ? 'idle' : 'on') : 'off'),
      'read=' + rate(counts.read),
      'enc=' + rate(counts.encoded),
      'drop=' + rate(counts.dropped),
      'keys=' + counts.keys,
      'kbps=' + Math.round((counts.bytes * 8) / span / 1000),
      'send=' + this.share.framerate + '/' + this.share.longest + '/' + this.rate.bitrate,
      'in=' + rate(counts.came),
      'wait=' + rate(counts.waited),
      'drawn=' + rate(counts.drawn),
      'gap=' + counts.gap,
      'asks=' + counts.asks,
      'opus=' + rate(counts.opusOut) + '/' + rate(counts.opusIn)
    ]
    const native = this.releaseCamera ? cameraStats() : null
    if (native) {
      parts.push(
        'sensor=' + Math.round(native.sensorFps * 10) / 10,
        'packed=' + native.packed,
        'captured=' + native.captured,
        'first=' + native.firstFrameMs,
        'running=' + native.running,
        'interrupted=' + (native.interrupted ?? '-'),
        'pressure=' + (native.pressure ?? '-'),
        'range=' + (native.range ?? '-')
      )
    }
    console.log(parts.join(' '))
  }

  // 0.0.4 item 7: the camera on, Capy in front, and no frame for STALL_MS: started again once by
  // itself (said on your tile meanwhile); still nothing STALL_MS later: your tile says it isn't
  // sending. Any frame clears it. What the native camera said goes to the dev log
  private watch(now: number) {
    if (!this.releaseCamera || AppState.currentState !== 'active') return
    const action = this.cameraWatch.tick(now)
    if (action === null) return
    const stats = cameraStats()
    console.warn(
      'media: no camera frame, ' + action,
      stats ? JSON.stringify(stats) : '(no stats in this build)'
    )
    this.setCameraState(this.cameraWatch.state)
    if (action === 'restart') {
      restartCamera().catch((err) => console.warn('media: camera restart', err?.message))
    }
  }

  private setCameraState(next: CameraState) {
    if (next === this.cameraState) return
    this.cameraState = next
    this.cameraStates.emit(next)
  }

  private listen() {
    const { roomId, sid, camSid } = this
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
      worklet.on('pcm', (h, payload) => {
        const remote = this.remotes.get(h.key)
        if (!remote || this.stopped) return
        native!.playPcm(h.key, payload)
        remote.level = h.level
        remote.heardAt = Date.now()
        this.levels.emit(h.key, h.level)
      }),
      worklet.on('picture', (h, payload) => {
        const picture = this.pictures.get(h.stream)
        if (!picture || this.stopped) return
        const now = Date.now()
        this.second.drawn++
        // the longest wait between two pictures of one person (a pause of theirs isn't one)
        const gap = now - picture.drawnAt
        if (picture.drawnAt > 0 && gap < 5000) this.second.gap = Math.max(this.second.gap, gap)
        picture.drawnAt = now
        native!.pushFrame(h.stream, h.width, h.height, payload)
        const size = { width: h.sourceWidth, height: h.sourceHeight }
        if (
          !picture.size ||
          picture.size.width !== size.width ||
          picture.size.height !== size.height
        ) {
          picture.size = size
          this.videos.emit(picture.from, picture.track, size)
        }
      }),
      worklet.on('vp8-broken', (h) => {
        const picture = this.pictures.get(h.stream)
        if (!picture) return
        picture.waitKey = true
        this.ask(picture)
      }),
      // A camera frame the encoder made nothing of: its place at the encoder is free again
      worklet.on('cam-none', (h) => {
        if (h.sid !== camSid) return
        this.inFlight.done()
        this.second.dropped++
      }),
      worklet.on('vp8', (h) => {
        if (h.sid !== camSid) return
        this.inFlight.done()
        if (this.stopped || !this.releaseCamera) return
        if (h.key) {
          this.lastKeyAt = Date.now()
          this.second.keys++
        }
        this.videoSeq = (this.videoSeq + 1) >>> 0
        this.second.encoded++
        this.second.bytes += typeof h.data === 'string' ? Math.floor((h.data.length * 3) / 4) : 0
        bus.send({
          type: 'video',
          roomId,
          seq: this.videoSeq,
          at: h.at,
          key: h.key === true,
          data: h.data
        })
      }),
      bus.on((message) => this.fromWorker(message)),
      onNativeRoute((state) => {
        this.routeState = state
        // a headset or Bluetooth that came while the phone was at the ear takes the sound, as it
        // does today: the earpiece's turn ends there (handset-rules.ts systemRoute)
        const reported = routeOf(state.route)
        if (this.asked && (reported === this.asked.route || headset(reported))) this.asked = null
        const hand = systemRoute(this.hand, reported)
        const ended = hand !== this.hand
        this.hand = hand
        this.routeChanges.emit(routeOf(state.route), state.routes.map(routeOf))
        if (ended) this.handsets.emit(null)
      }),
      onProblem((what) => {
        if (what === 'mic-gone') this.problems.emit('mic-gone')
      }),
      onWants(() => {
        // a view appeared: its stream's next frame is drawn
        for (const picture of this.pictures.values()) picture.gate.reset()
      }),
      this.background(),
      // The background effect stopped (it broke, fell under 12 frames a second, the phone got
      // hot, or its check found this phone too slow): your camera goes off for the others at once,
      // before anything else changes (background.ts runs this first), and the call says why
      onEffectStopped(() => {
        if (this.stopped || !this.releaseCamera) return
        void this.setCamera(false)
        this.problems.emit('effect-stopped')
      })
    )
  }

  // iOS gives no camera to an app in the back (AVCaptureSession is interrupted): the others are
  // told it's off rather than left looking at a frozen picture, and on again (from a keyframe) when
  // Capy is in front. Android's foreground service of type camera keeps it running
  private background() {
    if (Platform.OS !== 'ios') return () => {}
    let away = false
    const subscription = AppState.addEventListener('change', (next) => {
      if (this.stopped || !this.releaseCamera) return
      if (next === 'background' && !away) {
        away = true
        bus.send({ type: 'camera', roomId: this.roomId, on: false })
      } else if (next === 'active' && away) {
        away = false
        this.lastKeyAt = null
        this.cameraWatch.begin(Date.now()) // the session comes back from its interruption first
        this.setCameraState(null)
        bus.send({ type: 'camera', roomId: this.roomId, on: true })
      }
    })
    return () => subscription.remove()
  }

  private fromWorker(message: bus.Message) {
    if (this.stopped || message.roomId !== this.roomId) return
    switch (message.type) {
      case 'audio':
        return this.audioIn(message)
      case 'video':
        return this.videoIn(message)
      case 'keyframe':
        if (message.track === 'screen') return // your screen's: screen.ts
        this.wantKey = true
        // someone takes it again after nobody did: it goes on from a keyframe at once (camera.js)
        if (this.idle) {
          this.lastKeyAt = null
          this.setIdle(false)
        }
        this.rate.ask()
        return
      case 'call':
        return this.people(message)
    }
  }

  // ---- your voice

  private mic(frames: Uint8Array, fed = false) {
    if (this.stopped) return
    if (!fed && Date.now() < this.fedUntil) return // a dev check's sound stands in for the mic
    worklet.post({ type: 'mic', sid: this.sid, muted: this._muted }, frames)
    if (this._muted || this.samples.size === 0) return
    // The samples are made only when a listener needs them (a transcript with words): otherwise
    // each 20 ms still counts, with no samples, and the JavaScript thread does no per-sample work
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

  // Dev builds only (devtest.ts): frames as the native microphone hands them over, in place of
  // its own while they come, through the same path (Opus, the detector, onSamples)
  devFeed(frames: Uint8Array) {
    if (!__DEV__) return
    this.fedUntil = Date.now() + 300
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

  // ---- the others' voices

  private audioIn({ from, seq, data }: bus.Message) {
    if (typeof from !== 'string' || typeof data !== 'string' || typeof seq !== 'number') return
    let remote = this.remotes.get(from)
    if (!remote) {
      const key = from
      remote = {
        reorder: createReorder<string>((bytes, lost) =>
          worklet.post({ type: 'opus-in', key, lost, data: bytes, t: Date.now() })
        ),
        level: 0,
        heardAt: 0
      }
      this.remotes.set(from, remote)
    }
    this.second.opusIn++
    remote.reorder.push(seq, data)
  }

  private fall() {
    const now = Date.now()
    for (const [key, remote] of this.remotes) {
      if (remote.level > 0 && now - remote.heardAt > QUIET_AFTER) {
        remote.level = 0
        this.levels.emit(key, 0)
      }
    }
  }

  // ---- the others' pictures (camera.js createVideoPlayer)

  private videoIn({ from, seq, key, data, track }: bus.Message) {
    if (typeof from !== 'string' || typeof data !== 'string' || typeof seq !== 'number') return
    const which: Track = track === 'screen' ? 'screen' : 'camera'
    const stream = from + '|' + which
    let picture = this.pictures.get(stream)
    if (!picture) {
      picture = {
        seq: null,
        waitKey: true,
        askedAt: 0,
        gate: createDrawGate({ fps: knobs.fps }),
        drawnAt: 0,
        size: null,
        track: which,
        from
      }
      this.pictures.set(stream, picture)
    }
    const isKey = key === true
    this.second.came++
    if (picture.seq !== null) {
      const step = (seq - picture.seq) | 0
      if (step <= 0 && !isKey) return
      if (step > 1) picture.waitKey = true
    }
    picture.seq = seq
    if (picture.waitKey && !isKey) {
      this.second.waited++
      this.ask(picture)
      return
    }
    if (!decodable(data, isKey)) {
      picture.waitKey = true
      this.ask(picture)
      return
    }
    picture.waitKey = false
    const want = wantOf(stream)
    const now = Date.now()
    // Decoded always (the next frames need it), drawn only while Capy is in front (nobody sees a
    // picture with the screen locked or another app up), at the rate it comes up to knobs.fps
    const show = want !== null && AppState.currentState === 'active' && picture.gate.take(now)
    worklet.post({
      type: 'vp8-in',
      stream,
      data,
      want,
      format: PICTURE_FORMAT,
      longest: which === 'camera' ? knobs.longest : 0,
      show,
      key: isKey,
      t: now
    })
  }

  private ask(picture: Picture) {
    const now = Date.now()
    if (now - picture.askedAt < ASK_EVERY) return
    picture.askedAt = now
    this.second.asks++
    bus.send(
      picture.track === 'screen'
        ? { type: 'keyframe', roomId: this.roomId, from: picture.from, track: 'screen' }
        : { type: 'keyframe', roomId: this.roomId, from: picture.from }
    )
  }

  private forgetPicture(stream: string) {
    const picture = this.pictures.get(stream)
    if (!picture) return
    this.pictures.delete(stream)
    worklet.post({ type: 'vp8-forget', stream })
    native!.clearFrames(stream)
    this.videos.emit(picture.from, picture.track, null)
  }

  private forgetVoice(key: string) {
    const remote = this.remotes.get(key)
    if (!remote) return
    remote.reorder.close()
    this.remotes.delete(key)
    worklet.post({ type: 'opus-forget', key })
    native!.forgetPeer(key)
    this.levels.emit(key, 0)
  }

  // The worker's `call`, every second while in the call: who is here, whose camera is on, and
  // this device's own link (the camera's bitrate follows the worst one, adapt.js). 15.16: your
  // other devices in it (`mine`) send from your own key, which is kept while one of them is there
  // (heard.ts): their voice plays and their camera and screen are drawn, as the desktop does
  private people({ people, mine }: bus.Message) {
    if (!Array.isArray(people)) return
    const heard = heardOf(people, Array.isArray(mine) ? mine.filter(Boolean) : [])
    for (const key of [...this.remotes.keys()]) if (!heard.voices.has(key)) this.forgetVoice(key)
    for (const [stream, picture] of [...this.pictures]) {
      const on = (picture.track === 'screen' ? heard.screen : heard.camera).has(picture.from)
      if (!on) this.forgetPicture(stream)
    }
    const me = people.find((person: any) => person?.me)
    const level = typeof me?.quality?.level === 'string' ? me.quality.level : null
    this.rate.update(level, Date.now())
    // 1.0.15: how many take your camera (the worker's count), which each gets less of as there
    // are more (adapt.js shareFor; the desktop's noteAudience)
    this.noteAudience(me?.audience?.camera)
  }

  private noteAudience(count: unknown) {
    if (!Number.isInteger(count) || (count as number) < 0) return
    const n = count as number
    this.setIdle(n === 0)
    const share = shareFor(n, CAMERA)
    this.rate.cap(share.max)
    if (share.longest === this.share.longest && share.framerate === this.share.framerate) {
      this.picked = null
      return
    }
    const now = Date.now()
    const { picked } = this
    if (!picked || picked.longest !== share.longest || picked.framerate !== share.framerate) {
      this.picked = { longest: share.longest, framerate: share.framerate, since: now }
      return
    }
    if (now - picked.since < RATE_SET_MS) return
    this.picked = null
    this.share = { ...this.share, longest: share.longest, framerate: share.framerate }
    this.lastKeyAt = null // a new picture starts at a keyframe
    worklet.post({
      type: 'cam-rate',
      sid: this.camSid,
      fps: share.framerate,
      keyEvery: keyEveryOf(share.framerate)
    })
    this.paceCamera()
  }

  // Nobody takes your camera (alone in the call, or off everyone's page): nothing is encoded, and
  // the camera hands over IDLE_FPS frames a second until someone does, who gets a keyframe first
  private setIdle(idle: boolean) {
    if (idle === this.idle) return
    if (this.idle && !idle) this.lastKeyAt = null
    this.idle = idle
    this.paceCamera()
  }

  // The frames a second the camera hands this call: what it sends, or IDLE_FPS while nobody takes it
  private paceCamera() {
    if (!this.cameraUser) return
    this.paced = setCameraRate(this.cameraUser, this.idle ? IDLE_FPS : this.share.framerate)
  }

  // ---- your camera

  camera() {
    return this.releaseCamera !== null
  }

  facing() {
    return facingNow()
  }

  async setCamera(on: boolean): Promise<boolean> {
    if (this.stopped) return false
    if (on && !this.releaseCamera) {
      const { framerate, longest } = this.share
      await worklet.request({
        type: 'cam-open',
        sid: this.camSid,
        fps: framerate,
        keyEvery: keyEveryOf(framerate),
        longest
      })
      this.lastKeyAt = null
      this.inFlight.reset()
      const user = (frame: Uint8Array) => this.cameraFrame(frame)
      try {
        // at the rate it sends; paceCamera then lowers it while nobody takes it, where it can
        // with the background effect (1.0.20): the engine has the pick before the first frame
        this.releaseCamera = await holdCamera(user, facingNow(), framerate, { effect: true })
      } catch (err) {
        worklet.post({ type: 'cam-close', sid: this.camSid })
        throw err
      }
      this.cameraUser = user
      this.paceCamera()
      this.cameraWatch.begin(Date.now())
      this.setCameraState(null)
      bus.send({ type: 'camera', roomId: this.roomId, on: true })
      this.service()
      this.sensor() // a video call: handset mode stops (v1)
    } else if (!on && this.releaseCamera) {
      this.releaseCamera()
      this.releaseCamera = null
      this.cameraUser = null
      this.setCameraState(null)
      worklet.post({ type: 'cam-close', sid: this.camSid })
      bus.send({ type: 'camera', roomId: this.roomId, on: false })
      this.service()
      this.sensor() // a voice call again: handset mode starts
    }
    return this.releaseCamera !== null
  }

  // Whether the camera is giving frames (0.0.4 item 7): null while it does (or is off),
  // 'restarting' while it starts again by itself, 'stalled' once that didn't bring any back
  cameraNow(): CameraState {
    return this.cameraState
  }

  private cameraFrame(frame: Uint8Array) {
    if (this.stopped || !this.releaseCamera) return
    // Fail closed (1.0.20): while a background effect is picked, a frame the engine didn't
    // process (its header's byte 10 is 0: one packed before the pick reached the native side) is
    // never encoded. The native camera refuses them too; this holds from the pick itself
    if (!frameAllowed(frame)) {
      this.second.dropped++
      return
    }
    const now = Date.now()
    if (this.cameraWatch.frame(now)) this.setCameraState(null)
    this.second.read++
    // Nobody takes it: nothing is encoded (a keyframe asked for wakes it, fromWorker)
    if (this.idle && !this.wantKey) return
    // A build whose camera can't change its rate while it runs: the frames a big call leaves out
    // are left out here (neither encoded nor dropped, as the desktop counts them)
    if (!this.paced && now - this.sentAt < 900 / this.share.framerate) return
    if (!this.inFlight.take(now)) {
      this.second.dropped++ // behind: drop the frame rather than fall further
      return
    }
    this.sentAt = now
    // A keyframe: the first, or one asked for once KEY_GAP_MS passed (adapt.js keyDue; the
    // encoder makes one every keyEvery frames itself)
    const key = this.lastKeyAt === null || (this.wantKey && now - this.lastKeyAt >= KEY_GAP_MS)
    if (key) {
      this.wantKey = false
      this.lastKeyAt = now
    }
    worklet.post(
      {
        type: 'cam',
        sid: this.camSid,
        key,
        bitrate: this.rate.bitrate,
        longest: this.share.longest
      },
      frame
    )
  }

  async flip(): Promise<Facing> {
    return await flipCamera()
  }

  // ---- sound route

  // Where the sound is: as the phone reported it, or a route asked of it since (ASKED_FOR at most)
  route() {
    const reported = routeOf(this.routeState.route)
    const asked = this.asked
    if (!asked || headset(reported) || Date.now() - asked.at > ASKED_FOR) return reported
    return asked.route
  }

  routes() {
    return this.routeState.routes.map(routeOf)
  }

  // What the person picked (or the system chose): the Sound sheet's check, which the phone at the
  // ear never changes
  pickedRoute() {
    return pickOf(this.hand, this.route())
  }

  async setRoute(route: Route) {
    // the person's pick is the route from now on; the next near remembers it (spec §2e)
    const was = this.hand.on
    this.hand = NO_HANDSET
    if (was) this.handsets.emit(null)
    this.asked = { route, at: Date.now() }
    await native!.setRoute(route)
  }

  // A route asked of the phone by handset mode (near, far), never the person's pick
  private moveTo(route: Route) {
    this.asked = { route, at: Date.now() }
    native!.setRoute(route).catch((err) => console.warn('handset: route', err?.message))
  }

  // ---- handset mode (0.0.11, design-1.0.21/handset-mode.md; the rules in handset-rules.ts)

  handset() {
    return this.hand.on
  }

  setHandsetMode(on: boolean) {
    if (on === this._handsetMode) return
    this._handsetMode = on
    this.sensor()
  }

  onHandset(fn: (back: Route | null) => void) {
    return this.handsets.on(fn)
  }

  // The sensor is read while the call runs, the switch is on and the camera is off; stopped while
  // the call goes on (the switch went off, the camera came on), the sound goes back to the pick
  private sensor() {
    const want =
      !this.stopped &&
      !this.sensorFailed &&
      sensorWanted({ running: this.running, enabled: this._handsetMode, camera: this.camera() })
    if (want === this.sensing) return
    this.sensing = want
    const turn = ++this.sensorTurn
    if (!want) {
      this.sensorStop?.()
      this.sensorStop = null
      this.leaveEar(false)
      return
    }
    startSensor((reading) => {
      if (turn === this.sensorTurn) this.reading(reading)
    })
      .then((stop) => {
        if (turn !== this.sensorTurn) return stop?.() // stopped (or started again) meanwhile
        // no sensor, or it couldn't start: nothing for this call, and nothing said
        if (!stop) {
          this.sensing = false
          this.sensorFailed = true
          return
        }
        this.sensorStop = stop
      })
      .catch(() => {})
  }

  private reading(reading: Reading) {
    if (this.stopped) return
    if (reading === 'near') return this.toEar()
    if (reading === 'far') return this.leaveEar(true)
    if (reading === 'error') {
      // it couldn't be read again: handset mode stops for this call, and the sound goes back
      this.sensorFailed = true
      this.sensor()
    }
    // 'away': Capy left the screen for real (the phone slept, another app came up). The sound
    // stays where it is (it may still be at the ear); back in front the sensor says where it is
  }

  private toEar() {
    const { state, to } = near(this.hand, this.route())
    if (state === this.hand) return // a second near, or headphones and Bluetooth: the screen only
    this.hand = state
    if (to) this.moveTo(to)
    this.handsets.emit(null)
  }

  // say: the sensor said far, and the call screen says where the sound went back to
  private leaveEar(say: boolean) {
    const { state, to, back } = far(this.hand, {
      route: this.route(),
      routes: this.routes(),
      camera: this.camera()
    })
    if (state === this.hand) return
    this.hand = state
    if (to) this.moveTo(to)
    this.handsets.emit(say ? back : null)
  }

  // Dev builds only (devtest.ts `handset`): a reading as the sensor would say it, for a simulator
  // (it has none)
  devProximity(reading: Reading) {
    if (!__DEV__) return
    const { running, _handsetMode: enabled } = this
    if (sensorWanted({ running, enabled, camera: this.camera() })) this.reading(reading)
  }

  // ---- kept alive

  setKeepAlive(on: boolean) {
    this._keepAlive = on
    native!.setKeepAlive(on)
    this.service()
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

  // ---- listeners

  onRoute(fn: (route: Route, routes: Route[]) => void) {
    return this.routeChanges.on(fn)
  }

  onLevel(fn: (key: string, level: number) => void) {
    return this.levels.on(fn)
  }

  onTalking(fn: (talking: boolean, muted: boolean) => void) {
    return this.talks.on(fn)
  }

  onVideo(fn: (key: string, track: Track, size: { width: number; height: number } | null) => void) {
    return this.videos.on(fn)
  }

  onProblem(fn: (what: Problem) => void) {
    return this.problems.on(fn)
  }

  onCameraState(fn: (state: CameraState) => void) {
    return this.cameraStates.on(fn)
  }

  // Each 20 ms of your microphone at 48 kHz, before any filter, while you're not muted (for a
  // transcript on this phone: the desktop's startSending onSamples)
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
    // the sensor goes with the call (the screen comes back on); the route goes with its audio
    this.sensorTurn++
    this.sensorStop?.()
    this.sensorStop = null
    this.sensing = false
    this.hand = NO_HANDSET
    if (this.quiet) clearInterval(this.quiet)
    if (this.ticker) clearInterval(this.ticker)
    for (const off of this.offs) off()
    this.offs = []
    if (this.talking) bus.send({ type: 'speaking', roomId: this.roomId, speaking: false })
    worklet.post({ type: 'mic-close', sid: this.sid })
    worklet.post({ type: 'cam-close', sid: this.camSid })
    for (const key of [...this.remotes.keys()]) this.forgetVoice(key)
    for (const stream of [...this.pictures.keys()]) this.forgetPicture(stream)
    this.releaseCamera?.()
    this.releaseCamera = null
    this.cameraUser = null
    this.cameraState = null
    this.releaseAudio?.()
    this.releaseAudio = null
    if (Platform.OS === 'android') native?.stopService()
  }
}
