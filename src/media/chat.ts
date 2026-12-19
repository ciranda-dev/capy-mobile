// Voice and video messages' recorders and players for the chat area: the `Media` type of
// src/screens/chat/parts/media.ts. The formats are the desktop's (renderer/js/views/chat/voice.js
// and recorder.js): a voice message is WebM/Opus at 48 kbps, a video message WebM VP8 + Opus, both
// a piece a second (base64) for the chat's clip-start / clip-chunk / clip-end; the codec worklet
// writes them from the phone's microphone and camera, and turns received ones into files the
// phone's players play (a WAV for a voice message; the WebM itself on Android, an MP4 on iOS).
import {
  createElement,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState
} from 'react'
import { Camera as ExpoCamera } from 'expo-camera'
import { native, holdAudio, holdCamera, flipCamera, facingNow, onPlayer } from './native'
import * as worklet from './worklet'
import * as perf from '../lib/perf'
import { BYTES } from '../lib/limits'
import { SelfView, ClipView } from './views'
import type {
  AudioPlayer,
  CameraHandle,
  CameraProps,
  ClipVideoProps,
  Media,
  Recorded,
  VideoRecording,
  VoiceRecording
} from '../screens/chat/parts/media'

const MIN_MS = 600 // shorter is a slip of the finger, not a message (voice.js)
// recorder.js STOP_AT: the frames stop going in past this, leaving room for the last piece under
// the most a video message holds (BYTES.clip, 10 MB since 1.0.15)
const MAX_CLIP_BYTES = BYTES.clip - 1e6
const MEASURE_PIECES = 2 // pieces that came before the time left is worked out from them

let count = 0

class NotAllowedError extends Error {
  name = 'NotAllowedError'
}

// Read first, asked only when not given yet (index.ts micAllowed: a request on Android goes
// through the activity even when the permission is there)
async function micAllowed() {
  let { granted } = await ExpoCamera.getMicrophonePermissionsAsync()
  if (!granted) granted = (await ExpoCamera.requestMicrophonePermissionsAsync()).granted
  if (!granted) throw new NotAllowedError('The microphone is not allowed')
}

async function cameraAllowed() {
  let { granted } = await ExpoCamera.getCameraPermissionsAsync()
  if (!granted) granted = (await ExpoCamera.requestCameraPermissionsAsync()).granted
  return granted
}

// The pieces a recording hands out, in order
function collect(rid: string) {
  const pieces: string[] = []
  const off = worklet.on('piece', (header) => {
    if (header.rid === rid && typeof header.data === 'string') pieces.push(header.data)
  })
  return { pieces, off }
}

// Which finished video recordings are still on the phone (their first piece → the worklet's id)
const localRecordings = new Map<string, string>()

async function startVoice(): Promise<VoiceRecording> {
  await micAllowed()
  const rid = 'voice:' + ++count
  await worklet.request({ type: 'voice-rec-open', rid })
  const { pieces, off } = collect(rid)
  let level = 0
  const offLevel = worklet.on('rec-level', (header) => {
    if (header.rid === rid) level = header.level
  })
  let ended = false
  let release: (() => void) | null = null
  try {
    release = await holdAudio((frames) => {
      if (!ended) worklet.post({ type: 'voice-rec', rid }, frames)
    })
  } catch (err) {
    off()
    offLevel()
    worklet.post({ type: 'rec-cancel', rid })
    throw err
  }
  const started = Date.now()
  const finish = () => {
    ended = true
    release?.()
    release = null
    offLevel()
  }
  return {
    elapsed: () => Date.now() - started,
    level: () => level,
    async stop(): Promise<Recorded | null> {
      if (ended) return null
      finish()
      try {
        const { meta } = await worklet.request({ type: 'rec-end', rid })
        off()
        if (!meta || meta.duration < MIN_MS || pieces.length === 0) return null
        return { pieces: pieces.slice(), duration: meta.duration, waveform: meta.waveform }
      } catch (err) {
        off()
        throw err
      }
    },
    cancel() {
      if (ended) return
      finish()
      off()
      worklet.post({ type: 'rec-cancel', rid })
    }
  }
}

// ---- voice messages playing

let playing: PlayerImpl | null = null // one voice message at a time

class PlayerImpl implements AudioPlayer {
  private id = 'player:' + ++count
  private loaded: Promise<void> | null = null
  private length = 0
  private listeners = new Set<() => void>()
  private ticker: ReturnType<typeof setInterval> | null = null
  private off: (() => void) | null = null
  private rate = 1
  private released = false
  private file: string | null = null

  load(links: string[]): Promise<void> {
    if (this.loaded) return this.loaded
    this.loaded = (async () => {
      if (!native) throw new Error('No media module in this build')
      const { path, duration } = await worklet.request({ type: 'audio-file', links })
      this.file = path
      if (this.released) {
        worklet.post({ type: 'drop', file: path })
        return
      }
      const measured = await native.playerLoad(this.id, path)
      this.length = measured || duration || 0
      native.playerRate(this.id, this.rate)
      this.off = onPlayer((id, state) => {
        if (id !== this.id) return
        if (state === 'ended') this.stopTicking()
        this.changed()
      })
      this.changed()
    })()
    this.loaded.catch(() => {
      this.loaded = null
    })
    return this.loaded
  }

  async play() {
    if (!this.loaded) throw new Error('Load it first')
    await this.loaded
    if (this.released || !native) return
    if (playing && playing !== this) playing.pause()
    playing = this
    native.playerPlay(this.id)
    this.startTicking()
    this.changed()
  }

  pause() {
    if (!native || !this.loaded) return
    native.playerPause(this.id)
    if (playing === this) playing = null
    this.stopTicking()
    this.changed()
  }

  seek(ms: number) {
    native?.playerSeek(this.id, Math.max(0, ms))
    this.changed()
  }

  setRate(rate: number) {
    this.rate = rate
    native?.playerRate(this.id, rate)
    this.changed()
  }

  position() {
    return native ? native.playerState(this.id).position : 0
  }

  duration() {
    const state = native ? native.playerState(this.id) : null
    return state && state.duration > 0 ? state.duration : this.length
  }

  playing() {
    return native ? native.playerState(this.id).playing : false
  }

  onChange(fn: () => void) {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }

  release() {
    this.released = true
    this.stopTicking()
    this.off?.()
    if (playing === this) playing = null
    native?.playerRelease(this.id)
    this.listeners.clear()
    if (this.file) worklet.post({ type: 'drop', file: this.file })
    this.file = null
  }

  private changed() {
    for (const fn of this.listeners) {
      try {
        fn()
      } catch (err) {
        console.error('media: a player listener', err)
      }
    }
  }

  private startTicking() {
    if (this.ticker) return
    this.ticker = setInterval(() => this.changed(), 100)
  }

  private stopTicking() {
    if (this.ticker) clearInterval(this.ticker)
    this.ticker = null
  }
}

// ---- the composer's camera: video messages and photos

const Camera = forwardRef<CameraHandle, CameraProps>(function Camera(
  { facing, style, onReady, onError },
  ref
) {
  const releaseRef = useRef<(() => void) | null>(null)
  const latest = useRef({ onReady, onError })
  latest.current = { onReady, onError }

  useEffect(() => {
    let alive = true
    perf.begin('camera')
    ;(async () => {
      try {
        const granted = await perf.span('permission', () => cameraAllowed())
        if (!granted) throw new NotAllowedError('The camera is not allowed')
        const release = await holdCamera(null, facing)
        if (!alive) return release()
        releaseRef.current = release
        perf.mark('ready')
        setTimeout(() => perf.end('settled'), 3000)
        latest.current.onReady?.()
      } catch (err: any) {
        if (alive) latest.current.onError?.(String(err?.message || err))
      }
    })()
    return () => {
      alive = false
      releaseRef.current?.()
      releaseRef.current = null
    }
    // the facing is followed below, without closing the camera
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (releaseRef.current && facingNow() !== facing) flipCamera().catch(() => {})
  }, [facing])

  useImperativeHandle(ref, () => ({
    startVideo: () => startClip(),
    async takePhoto() {
      if (!native) return null
      try {
        return await native.takePhoto()
      } catch (err: any) {
        latest.current.onError?.(String(err?.message || err))
        return null
      }
    }
  }))

  return createElement(SelfView, { style: style as any })
})

export async function startClip(): Promise<VideoRecording> {
  await micAllowed()
  const rid = 'clip:' + ++count
  const { pieces, off } = collect(rid)
  let bytes = 0
  let at = 0 // when the worklet last said it has more bytes (a piece came)
  const offLevel = worklet.on('rec-level', (header) => {
    if (header.rid !== rid || typeof header.bytes !== 'number') return
    if (header.bytes > bytes) at = Date.now()
    bytes = header.bytes
  })
  let opened: Promise<any> | null = null
  let ended = false
  let releaseCamera: (() => void) | null = null
  let releaseAudio: (() => void) | null = null
  let size: { width: number; height: number } | null = null
  // The clip opens with the first frame's size; sound before it waits for it
  const early: Uint8Array[] = []
  const finish = () => {
    ended = true
    releaseCamera?.()
    releaseAudio?.()
    releaseCamera = null
    releaseAudio = null
    offLevel()
  }
  try {
    releaseAudio = await holdAudio((frames) => {
      if (ended) return
      if (!size) {
        early.push(frames.slice())
        return
      }
      worklet.post({ type: 'clip-rec-audio', rid }, frames)
    })
    releaseCamera = await holdCamera((frame) => {
      if (ended || bytes >= MAX_CLIP_BYTES) return
      if (!size) {
        const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength)
        size = { width: view.getUint16(0, true), height: view.getUint16(2, true) }
        opened = worklet.request({
          type: 'clip-rec-open',
          rid,
          width: size.width,
          height: size.height
        })
        for (const frames of early.splice(0)) worklet.post({ type: 'clip-rec-audio', rid }, frames)
      }
      worklet.post({ type: 'clip-rec-video', rid }, frame)
    })
  } catch (err) {
    finish()
    off()
    throw err
  }
  const started = Date.now()
  return {
    elapsed: () => Date.now() - started,
    full: () => bytes >= MAX_CLIP_BYTES,
    // The desktop's timeLeft (recorder.js): until MAX_CLIP_BYTES at the rate the pieces came so
    // far (their bytes over the time they took, as the encoder really made them); nothing before
    // MEASURE_PIECES came, since nothing is measured yet
    left: () => {
      if (pieces.length < MEASURE_PIECES || at <= started) return null
      const rate = bytes / (at - started) // bytes a ms
      return Math.max(0, (MAX_CLIP_BYTES - bytes) / rate - (Date.now() - at))
    },
    async stop(): Promise<Recorded | null> {
      if (ended) return null
      finish()
      if (!opened) {
        off()
        return null
      }
      await opened
      const { meta } = await worklet.request({ type: 'rec-end', rid })
      off()
      if (!meta || pieces.length === 0) return null
      localRecordings.set(pieces[0], rid)
      return {
        pieces: pieces.slice(),
        duration: meta.duration,
        width: meta.width,
        height: meta.height
      }
    },
    cancel() {
      if (ended) return
      finish()
      off()
      if (opened) worklet.post({ type: 'rec-cancel', rid })
    }
  }
}

// ---- video messages playing

function ClipVideo({
  links,
  done,
  playing: play,
  style,
  onEnded,
  onSize,
  onError
}: ClipVideoProps) {
  const [file, setFile] = useState<string | null>(null)
  const ready = done && links.length > 0 && links.every((link) => typeof link === 'string')
  const key = useMemo(() => (ready ? links.join('\n') : ''), [ready, links])
  const latest = useRef({ onSize, onError })
  latest.current = { onSize, onError }
  useEffect(() => {
    if (!key) return
    let alive = true
    let made: string | null = null
    worklet
      .request({ type: 'video-file', links: key.split('\n') }, null, 120000)
      .then((answer) => {
        made = answer.path
        if (!alive) {
          worklet.post({ type: 'drop', file: made })
          return
        }
        setFile(answer.path)
        if (answer.width && answer.height) latest.current.onSize?.(answer.width, answer.height)
      })
      .catch((err) => alive && latest.current.onError?.(String(err?.message || err)))
    return () => {
      alive = false
      setFile(null)
      // the decoded copy goes with the bubble that played it
      if (made) worklet.post({ type: 'drop', file: made })
    }
  }, [key])
  return createElement(ClipView, {
    path: file,
    playing: play && file !== null,
    style: style as any,
    onEnded,
    onSize: (width: number, height: number) => latest.current.onSize?.(width, height),
    onError: (message: string) => latest.current.onError?.(message)
  })
}

async function posterOf(link: string) {
  try {
    const answer = await worklet.request({ type: 'poster', links: [link] })
    if (!answer.path) return null
    return { uri: 'file://' + answer.path, width: answer.width, height: answer.height }
  } catch {
    return null
  }
}

// Pieces still on the phone, played before (or without) being sent: a recording made here is
// known by its first piece; any other pieces (a WebM handed over whole) are kept by the
// codec worklet for as long as the app runs
async function localClip(pieces: string[]): Promise<string[]> {
  let rid = pieces.length > 0 ? localRecordings.get(pieces[0]) : undefined
  if (!rid) {
    if (pieces.length === 0) throw new Error('No pieces')
    rid = 'kept:' + ++count
    await worklet.request({ type: 'keep', rid, pieces })
    localRecordings.set(pieces[0], rid)
  }
  return ['capy-local:' + rid]
}

// A clip's sound for a transcript on this phone (the asr area): mono samples at `rate`
export async function decodeClip(
  links: string[],
  rate = 16000
): Promise<{ samples: Float32Array; rate: number }> {
  const answer = await worklet.request({ type: 'pcm', links, rate }, null, 120000)
  const bytes: Uint8Array = answer.payload
  const copy = bytes.slice()
  return { samples: new Float32Array(copy.buffer, 0, copy.byteLength / 4), rate: answer.rate }
}

export const media: Media | null =
  native && worklet.hasWorklet()
    ? {
        startVoice,
        audioPlayer: () => new PlayerImpl(),
        Camera,
        ClipVideo,
        posterOf,
        localClip,
        decodeClip,
        warm: () => worklet.warm()
      }
    : null
