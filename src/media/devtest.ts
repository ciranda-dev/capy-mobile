/* global __DEV__ */
import { File, Paths } from 'expo-file-system'
import * as bus from '../worker/bus'
import { getRoom, listedRooms } from '../store/rooms'
import { media as chat, decodeClip, startClip } from './chat'
import { devCall } from './call'
import { openPreview } from './lobby'
import { tones } from './tones'
import * as worklet from './worklet'
import { holdCamera, native, CAMERA_SIZE } from './native'
import { createInFlight } from './rules'

const REQUEST = 'capy-media-test.txt'
const RESULT = 'capy-media-test-result.json'
const WAV = 'capy-media-test.wav'
const FRAME = 960

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function rms(samples: Float32Array) {
  let sum = 0
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i]
  return samples.length ? Math.sqrt(sum / samples.length) : 0
}

function readWav(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4))
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('not a WAV file')
  let at = 12
  let rate = 0
  let channels = 0
  let bits = 0
  let data: Int16Array | null = null
  while (at + 8 <= bytes.length) {
    const id = tag(at)
    const size = view.getUint32(at + 4, true)
    const body = at + 8
    if (id === 'fmt ') {
      channels = view.getUint16(body + 2, true)
      rate = view.getUint32(body + 4, true)
      bits = view.getUint16(body + 14, true)
    } else if (id === 'data') {
      const length = Math.min(size, bytes.length - body)
      data = new Int16Array(bytes.slice(body, body + length - (length % 2)).buffer)
    }
    at = body + size + (size % 2)
  }
  if (!data || bits !== 16 || rate !== 48000 || channels !== 1) {
    throw new Error('needs 16-bit PCM, 48 kHz, mono')
  }
  return data
}

function framesOf(pcm: Int16Array, from: number, count: number) {
  const size = 4 + FRAME * 2
  const out = new Uint8Array(size * count)
  const view = new DataView(out.buffer)
  for (let n = 0; n < count; n++) {
    view.setUint32(n * size, Date.now() >>> 0, true)
    for (let i = 0; i < FRAME; i++) {
      const at = from + n * FRAME + i
      view.setInt16(n * size + 4 + i * 2, at < pcm.length ? pcm[at] : 0, true)
    }
  }
  return out
}

function patternFrame(width: number, height: number, n: number) {
  const out = new Uint8Array(16 + width * height + (width * height) / 2)
  const view = new DataView(out.buffer)
  view.setUint16(0, width, true)
  view.setUint16(2, height, true)
  view.setUint32(4, Date.now() >>> 0, true)
  out[8] = 1
  for (let y = 0; y < height; y++) {
    const row = 16 + y * width
    out.fill((y * 2 + n * 6) & 0xff, row, row + width)
  }
  const side = Math.min(width, height) >> 2
  const left = (n * 8) % Math.max(1, width - side)
  const top = (n * 5) % Math.max(1, height - side)
  for (let y = top; y < top + side; y++) {
    const row = 16 + y * width
    out.fill(235, row + left, row + left + side)
  }
  out.fill(128, 16 + width * height)
  return out
}

async function recordWav(pcm: Int16Array) {
  const rid = 'devtest:' + Date.now()
  await worklet.request({ type: 'voice-rec-open', rid })
  const pieces: string[] = []
  const off = worklet.on('piece', (header) => {
    if (header.rid === rid && typeof header.data === 'string') pieces.push(header.data)
  })
  try {
    for (let from = 0; from < pcm.length; from += FRAME * 50) {
      worklet.post({ type: 'voice-rec', rid }, framesOf(pcm, from, 50))
      await wait(20)
    }
    const { meta } = await worklet.request({ type: 'rec-end', rid })
    return { pieces: pieces.slice(), duration: meta.duration, waveform: meta.waveform }
  } finally {
    off()
  }
}

function linksOf(roomId: string, clipId: string, timeout = 30000): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const links: string[] = []
    const timer = setTimeout(() => {
      off()
      reject(new Error('the clip never ended'))
    }, timeout)
    const off = bus.on((message) => {
      if (message.type !== 'clip' || message.clipId !== clipId) return
      for (const fragment of Array.isArray(message.fragments) ? message.fragments : []) {
        if (Number.isInteger(fragment?.fragIdx) && typeof fragment?.link === 'string') {
          links[fragment.fragIdx] = fragment.link
        }
      }
      if (message.done === true && links.length > 0 && links.every(Boolean)) {
        clearTimeout(timer)
        off()
        resolve(links)
      }
    })
    bus.send({ type: 'get-clip', roomId, clipId })
  })
}

async function fileOf(links: string[]) {
  const at = performance.now()
  const answer = await worklet.request({ type: 'video-file', links }, null, 120000)
  worklet.post({ type: 'drop', file: answer.path })
  return {
    ms: performance.now() - at,
    file: String(answer.path).split('.').pop(),
    width: answer.width,
    height: answer.height
  }
}

function roomOf(wanted: string | null) {
  if (!wanted) return null
  return getRoom(wanted) || listedRooms().find((one) => one.name === wanted) || null
}

function clipInto(roomId: string, pieces: string[], duration?: number, waveform?: number[]) {
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => {
      off()
      reject(new Error('clip-start had no answer'))
    }, 30000)
    const off = bus.on((message) => {
      if (message.type === 'clip-started' && message.roomId === roomId) {
        clearTimeout(timer)
        off()
        for (const data of pieces) {
          bus.send({ type: 'clip-chunk', roomId, clipId: message.clipId, data })
        }
        bus.send({
          type: 'clip-end',
          roomId,
          clipId: message.clipId,
          ...(duration !== undefined && {
            meta: { duration: Math.round(duration), waveform: (waveform || []).slice(0, 64) }
          })
        })
        resolve(message.clipId)
      } else if (message.type === 'error' && message.request === 'clip-start') {
        clearTimeout(timer)
        off()
        reject(new Error(String(message.message)))
      }
    })
    bus.send({ type: 'clip-start', roomId, ...(duration !== undefined && { kind: 'voice' }) })
  })
}

async function playThrough(links: string[]) {
  if (!chat) throw new Error('no chat media in this build')
  const player = chat.audioPlayer()
  const at = performance.now()
  try {
    await player.load(links)
    const loadMs = performance.now() - at
    await player.play()
    let furthest = 0
    let wasPlaying = false
    const until = performance.now() + 20000
    while (performance.now() < until) {
      await wait(200)
      furthest = Math.max(furthest, player.position())
      if (player.playing()) wasPlaying = true
      else if (wasPlaying) break
    }
    return {
      loadMs,
      duration: Math.round(player.duration()),
      furthest: Math.round(furthest),
      wasPlaying
    }
  } finally {
    player.release()
  }
}

async function run(request: string) {
  const steps: { at: number; step: string; [key: string]: any }[] = []
  const result: any = { request, steps }
  const write = () => {
    try {
      new File(Paths.document, RESULT).writeSync(JSON.stringify(result, null, 2))
    } catch {}
  }
  const mark = (step: string, extra: Record<string, any> = {}) => {
    const entry = { at: Date.now(), step, ...extra }
    steps.push(entry)
    console.log('media test:', JSON.stringify(entry))
    write()
  }
  const words = request.split(/\s+/)
  const option = (name: string) => {
    for (const match of request.matchAll(/(?:^|\s)(\w+)=("[^"]*"|\S+)/g)) {
      if (match[1] === name) return match[2].replace(/^"|"$/g, '')
    }
    return null
  }
  const has = (word: string) => words.includes(word)
  try {
    const { Platform } = require('react-native')
    result.platform = `${Platform.OS} ${Platform.Version}`
    if (has('transcribe-off')) require('../ai/state').setTranscribing(false)
    if (has('mic')) {
      mark('mic-start', {
        noise: has('noise'),
        noiseSupported: native?.noiseSupported?.() === true
      })
      if (has('noise')) native?.setNoiseSuppression?.(true)
      try {
        const preview = await openPreview({ camera: false })
        const levels: number[] = []
        const off = preview.onLevel((level) => levels.push(level))
        await wait(3000)
        off()
        mark('mic-done', {
          levels: levels.length,
          highest: Math.max(0, ...levels),
          route: preview.route(),
          routes: preview.routes()
        })
        preview.close()
      } finally {
        if (has('noise')) native?.setNoiseSuppression?.(false)
      }
    }
    if (has('tones')) {
      mark('tones-start')
      const ring = tones.ringtone()
      await wait(1000)
      ring()
      const back = tones.ringback()
      await wait(1000)
      back()
      tones.chime('join')
      await wait(700)
      tones.chime('leave')
      await wait(700)
      tones.handUp()
      await wait(700)
      mark('tones-done')
    }
    if (has('ring')) {
      const ms = Number(option('ms') || 3000)
      let ended = 0
      const started = performance.now()
      const ring = tones.ring({
        sound: true,
        vibrate: true,
        timeoutMs: ms,
        ended: () => (ended = performance.now() - started)
      })
      mark('ring-start', { does: ring.does, ms })
      await wait(ms + 1500)
      if (!ended) ring.stop()
      mark('ring-done', { endedBySelfAfter: ended || null })
    }
    if (has('voice')) {
      if (!chat) throw new Error('no chat media in this build')
      const seconds = Number(option('seconds') || 3)
      const levels: number[] = []
      let recorded
      if (has('wav')) {
        const pcm = readWav(new File(Paths.document, WAV).bytesSync())
        mark('voice-record-start', { wav: true, seconds: pcm.length / 48000 })
        recorded = await recordWav(pcm)
      } else {
        mark('voice-record-start', { seconds })
        const recording = await chat.startVoice()
        const until = performance.now() + seconds * 1000
        while (performance.now() < until) {
          await wait(100)
          levels.push(recording.level())
        }
        recorded = await recording.stop()
      }
      if (!recorded) throw new Error('nothing was recorded')
      const bytes = recorded.pieces.reduce(
        (sum, piece) => sum + Math.floor((piece.length * 3) / 4),
        0
      )
      mark('voice-recorded', {
        pieces: recorded.pieces.length,
        bytes,
        duration: recorded.duration,
        bars: recorded.waveform?.length ?? 0,
        highestLevel: Math.max(0, ...levels)
      })
      const local = await chat.localClip!(recorded.pieces)
      mark('voice-local-play', await playThrough(local))
      const decoded = await decodeClip(local, 16000)
      mark('voice-decoded', {
        rate: decoded.rate,
        samples: decoded.samples.length,
        seconds: decoded.samples.length / decoded.rate,
        rms: Number(rms(decoded.samples).toFixed(5))
      })
      if (has('transcribe')) {
        const ai = require('../ai/voice')
        const started = performance.now()
        const text = await ai.transcribeSamples(decoded.samples, decoded.rate)
        mark('voice-transcribed', {
          ms: performance.now() - started,
          words: String(text).split(/\s+/).filter(Boolean).length,
          text
        })
      }
      const wanted = option('room')
      if (wanted) {
        const room = getRoom(wanted) || listedRooms().find((one) => one.name === wanted) || null
        if (!room) throw new Error('no room ' + wanted)
        const clipId = await clipInto(
          room.id,
          recorded.pieces,
          recorded.duration,
          recorded.waveform || []
        )
        mark('voice-sent', { roomId: room.id, clipId })
        const links = await linksOf(room.id, clipId)
        mark('voice-links', { pieces: links.length })
        mark('voice-room-play', await playThrough(links))
        const back = await decodeClip(links, 16000)
        mark('voice-room-decoded', {
          seconds: back.samples.length / back.rate,
          rms: Number(rms(back.samples).toFixed(5))
        })
      }
    }
    if (has('camera')) {
      mark('camera-start')
      let frames = 0
      let size: number[] | null = null
      const release = await holdCamera((frame) => {
        frames++
        if (!size) {
          const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength)
          size = [view.getUint16(0, true), view.getUint16(2, true), frame[8], frame[9]]
        }
      })
      await wait(3000)
      release()
      mark('camera-done', { frames, size })
    }
    if (has('cam-flood')) {
      const seconds = Number(option('seconds') || 30)
      const fps = Number(option('fps') || CAMERA_SIZE.fps)
      const most = Number(option('inflight') || 2)
      const sid = 'devtest-cam:' + Date.now()
      const { width, height } = CAMERA_SIZE
      mark('cam-flood-start', { seconds, fps, inflight: most, width, height })
      await worklet.request({ type: 'cam-open', sid, fps, keyEvery: 45, longest: 640 })
      let posted = 0
      let skipped = 0
      let back = 0
      let keys = 0
      let bytes = 0
      const echo = has('echo')
      const stream = sid + '|camera'
      let pictures = 0
      const inFlight = createInFlight({ most })
      const off = worklet.on('vp8', (h) => {
        if (h.sid !== sid) return
        inFlight.done()
        back++
        if (h.key) keys++
        bytes += typeof h.data === 'string' ? Math.floor((h.data.length * 3) / 4) : 0
        if (echo) {
          worklet.post({
            type: 'vp8-in',
            stream,
            data: h.data,
            want: null,
            format: 'nv12',
            longest: 640,
            show: true,
            key: h.key === true,
            t: Date.now()
          })
        }
      })
      const offPicture = worklet.on('picture', (h, payload) => {
        if (h.stream !== stream) return
        pictures++
        native?.pushFrame(stream, h.width, h.height, payload)
      })
      const started = performance.now()
      try {
        for (let n = 0; performance.now() - started < seconds * 1000; n++) {
          if (inFlight.take(performance.now())) {
            posted++
            const frame = patternFrame(width, height, n)
            worklet.post({ type: 'cam', sid, key: n === 0, bitrate: 300000 }, frame)
          } else {
            skipped++
          }
          if (n % (fps * 5) === 0) {
            mark('cam-flood', { posted, skipped, back, pictures, waiting: inFlight.size })
          }
          const due = started + ((n + 1) * 1000) / fps
          await wait(Math.max(0, due - performance.now()))
        }
        await wait(1000)
      } finally {
        off()
        offPicture()
        worklet.post({ type: 'cam-close', sid })
        if (echo) {
          worklet.post({ type: 'vp8-forget', stream })
          native?.clearFrames(stream)
        }
      }
      const ms = performance.now() - started
      mark('cam-flood-done', {
        ms,
        posted,
        skipped,
        back,
        keys,
        bytes,
        lost: posted - back,
        pictures
      })
    }
    if (has('clip')) {
      if (!chat) throw new Error('no chat media in this build')
      const seconds = Number(option('seconds') || 3)
      mark('clip-record-start', { seconds })
      const recording = await startClip()
      await wait(seconds * 1000)
      const recorded = await recording.stop()
      if (!recorded) throw new Error('no video was recorded')
      mark('clip-recorded', {
        pieces: recorded.pieces.length,
        bytes: recorded.pieces.reduce((sum, piece) => sum + Math.floor((piece.length * 3) / 4), 0),
        duration: recorded.duration,
        width: recorded.width,
        height: recorded.height
      })
      const local = await chat.localClip!(recorded.pieces)
      mark('clip-local-file', await fileOf(local))
      const room = roomOf(option('room'))
      if (room) {
        const clipId = await clipInto(room.id, recorded.pieces)
        const links = await linksOf(room.id, clipId)
        mark('clip-sent', { clipId, pieces: links.length })
        mark('clip-room-file', await fileOf(links))
        const poster = await chat.posterOf!(links[0])
        const whole = await worklet.request({ type: 'poster', links }).catch(() => null)
        if (whole?.path) worklet.post({ type: 'drop', file: whole.path })
        mark('clip-poster', {
          first: poster ? [poster.width, poster.height] : null,
          whole: whole?.path ? [whole.width, whole.height] : null,
          sizes: recorded.pieces.map((piece) => Math.floor((piece.length * 3) / 4))
        })
      }
    }
    if (has('play-room')) {
      const room = roomOf(option('room'))
      if (!room) throw new Error('play-room needs room=…')
      for (const message of room.history as any[]) {
        if (!message?.clip || message.deleted) continue
        bus.send({ type: 'watch-files', roomId: room.id, messageId: message.id })
        const links = await linksOf(room.id, message.id)
        if (message.voice) {
          const played = await playThrough(links)
          const back = await decodeClip(links, 16000)
          mark('room-voice', {
            id: message.id,
            ...played,
            seconds: back.samples.length / back.rate,
            rms: Number(rms(back.samples).toFixed(5))
          })
        } else {
          const poster = await chat!.posterOf!(links[0])
          mark('room-clip', {
            id: message.id,
            ...(await fileOf(links)),
            poster: poster ? [poster.width, poster.height] : null
          })
        }
        bus.send({ type: 'unwatch-files', roomId: room.id, messageId: message.id })
      }
    }
    if (has('call-wav')) {
      const wanted = option('room')
      const room = wanted
        ? getRoom(wanted) || listedRooms().find((one) => one.name === wanted) || null
        : null
      if (!room) throw new Error('call-wav needs room=…')
      const pcm = readWav(new File(Paths.document, WAV).bytesSync())
      const loops = Number(option('loops') || 1)
      mark('call-wav-start', { roomId: room.id, seconds: (loops * pcm.length) / 48000 })
      const call = devCall(room.id)
      if (!call) throw new Error('call-wav needs the call in that room')
      if (has('transcribe')) require('../ai/state').setTranscribing(true)
      const started = performance.now()
      let sent = 0
      for (let loop = 0; loop < loops; loop++) {
        for (let from = 0; from < pcm.length; from += FRAME * 5) {
          call.devFeed(framesOf(pcm, from, 5))
          sent += 5
          const due = started + (sent / 50) * 1000
          await wait(Math.max(0, due - performance.now()))
        }
      }
      mark('call-wav-done', { frames: sent })
    }
    if (has('handset')) {
      const wanted = option('room')
      const room = wanted
        ? getRoom(wanted) || listedRooms().find((one) => one.name === wanted) || null
        : null
      if (!room) throw new Error('handset needs room=…')
      const call = devCall(room.id)
      if (!call) throw new Error('handset needs the call in that room')
      const state = () => ({ route: call.route(), pick: call.pickedRoute(), on: call.handset() })
      mark('handset-start', state())
      call.devProximity('near')
      await wait(1000)
      mark('handset-near', state())
      call.devProximity('far')
      await wait(1000)
      mark('handset-far', state())
    }
    mark('done')
  } catch (err: any) {
    mark('error', { message: String(err?.message ?? err) })
  }
}

if (__DEV__) {
  let busy = false
  setInterval(() => {
    if (busy) return
    try {
      const file = new File(Paths.document, REQUEST)
      if (!file.exists) return
      const request = file.textSync().trim()
      file.delete()
      busy = true
      run(request).finally(() => {
        busy = false
      })
    } catch {}
  }, 2000)
}
