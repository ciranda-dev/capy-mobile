const FramedStream = require('framed-stream')
const fs = require('bare-fs')
const path = require('bare-path')
const fetch = require('bare-fetch')
const {
  OpusEncoder,
  OpusDecoder,
  Vp8Encoder,
  Vp8Decoder,
  FrameReader,
  FRAME,
  even
} = require('./codecs')
const { levelOf, createVad, concealed } = require('./levels')
const { VoiceRecorder, ClipRecorder, readAudio, wav, poster } = require('./webm')

const ipc = new FramedStream(Bare.IPC)
let dir = null
let platform = Bare.platform

const FALL = 0.12
const PEER_FALL = 0.25
const MAX_GAP = 5
const FRESH_AUDIO = 200
const REBUILD_EVERY = 1000
const LATE_AUDIO = 500
const LATE_VIDEO = 600

const mics = new Map()
const peers = new Map()
const cameras = new Map()
const pictures = new Map()
const recordings = new Map()
const recorded = new Map()
const KEPT = 3

// react-native-bare-kit suspends on 'background', so that is cancelled while a call or recording runs
Bare.on('suspend', () => {
  if (mics.size > 0 || cameras.size > 0 || recordings.size > 0) Bare.resume()
  else Bare.IPC.unref?.()
})
Bare.on('resume', () => {
  Bare.IPC.ref?.()
})

Bare.on('uncaughtException', (err) => {
  console.error('capy-media worklet:', err?.stack || err)
  send({ type: 'worklet-error', message: String(err?.message ?? err) })
})
Bare.on('unhandledRejection', (err) => {
  console.error('capy-media worklet:', err?.stack || err)
})

function send(header, payload = null) {
  const json = Buffer.from(JSON.stringify(header))
  const size = 4 + json.byteLength + (payload ? payload.byteLength : 0)
  const frame = Buffer.allocUnsafe(size)
  frame.writeUInt32LE(json.byteLength, 0)
  json.copy(frame, 4)
  if (payload) {
    frame.set(
      new Uint8Array(payload.buffer, payload.byteOffset, payload.byteLength),
      4 + json.byteLength
    )
  }
  ipc.write(frame)
}

ipc.on('data', (data) => {
  let header
  let payload
  try {
    const buffer = Buffer.from(data.buffer, data.byteOffset, data.byteLength)
    const length = buffer.readUInt32LE(0)
    header = JSON.parse(buffer.subarray(4, 4 + length).toString())
    payload = buffer.subarray(4 + length)
  } catch (err) {
    console.error('capy-media worklet: a frame it could not read', err?.message)
    return
  }
  const run = handlers[header.type]
  if (!run) {
    if (header.id !== undefined) send({ re: header.id, error: 'Unknown request ' + header.type })
    return
  }
  let result
  try {
    result = run(header, payload)
  } catch (err) {
    if (header.id !== undefined) send({ re: header.id, error: String(err?.message ?? err) })
    else console.error('capy-media worklet:', header.type, err?.message)
    return
  }
  if (result && typeof result.then === 'function') {
    result.then(
      (answer) => answer !== undefined && header.id !== undefined && reply(header.id, answer),
      (err) =>
        header.id !== undefined && send({ re: header.id, error: String(err?.message ?? err) })
    )
  } else if (header.id !== undefined && result !== undefined) {
    reply(header.id, result)
  }
})

function reply(id, answer) {
  if (answer && answer.payload) {
    const { payload, ...rest } = answer
    send({ re: id, ...rest }, payload)
  } else {
    send({ re: id, ...(answer || {}) })
  }
}

function* framesOf(payload) {
  const size = 4 + FRAME * 2
  for (let at = 0; at + size <= payload.byteLength; at += size) {
    const time = payload.readUInt32LE(at)
    const copy = Buffer.from(payload.subarray(at + 4, at + size))
    yield { at: time, pcm: new Int16Array(copy.buffer, copy.byteOffset, FRAME) }
  }
}

const handlers = {
  hello({ cache, os }) {
    dir = cache ? cache.replace(/^file:\/\//, '') : null
    if (os) platform = os
    if (dir) {
      dir = path.join(dir, 'capy-media')
      try {
        fs.rmSync(dir, { recursive: true, force: true })
      } catch {}
      fs.mkdirSync(dir, { recursive: true })
    }
    return { ok: true, platform }
  },

  'mic-open'({ sid, bitrate = 32000 }) {
    closeMic(sid)
    const mic = { encoder: new OpusEncoder({ bitrate }), seq: 0, level: 0, talking: false }
    mic.vad = createVad((talking) => {
      mic.talking = talking
      send({ type: 'vad', sid, talking })
    })
    mics.set(sid, mic)
    return { ok: true }
  },

  mic({ sid, muted = false, encode = true }, payload) {
    const mic = mics.get(sid)
    if (!mic) return
    let level = mic.level
    for (const { at, pcm } of framesOf(payload)) {
      mic.vad.push(pcm)
      const target = levelOf(pcm)
      level = target > level ? target : level + (target - level) * FALL
      if (muted || !encode) continue
      const seq = (mic.seq = (mic.seq + 1) >>> 0)
      for (const packet of mic.encoder.encode(pcm)) {
        send({ type: 'opus', sid, seq, at, data: packet.toString('base64') })
      }
    }
    mic.level = level
    send({ type: 'level', sid, level })
  },

  'mic-reset'({ sid }) {
    mics.get(sid)?.vad.reset()
  },

  'mic-close'({ sid }) {
    closeMic(sid)
  },

  'opus-in'({ key, lost = 0, data, t = 0 }) {
    if (t && Date.now() - t > LATE_AUDIO) return
    let peer = peers.get(key)
    if (!peer) {
      peer = { decoder: new OpusDecoder(), level: 0, rebuilt: false }
      peers.set(key, peer)
    }
    if (!peer.decoder) {
      if (peer.rebuilt) return
      peer.rebuilt = true
      setTimeout(() => {
        peer.rebuilt = false
      }, REBUILD_EVERY)
      peer.decoder = new OpusDecoder()
    }
    let pcm
    try {
      pcm = peer.decoder.decode(Buffer.from(data, 'base64'))
    } catch (err) {
      peer.decoder.destroy()
      peer.decoder = null
      return
    }
    if (!pcm) return
    const target = levelOf(pcm)
    peer.level = target > peer.level ? target : peer.level + (target - peer.level) * PEER_FALL
    const gap = lost > 0 && lost <= MAX_GAP ? lost : 0
    const out = new Int16Array((gap + 1) * pcm.length)
    if (peer.last?.length === pcm.length && Date.now() - peer.lastAt < FRESH_AUDIO) {
      for (let n = 0; n < gap; n++) out.set(concealed(peer.last, n, gap), n * pcm.length)
    }
    out.set(pcm, gap * pcm.length)
    peer.last = pcm
    peer.lastAt = Date.now()
    send({ type: 'pcm', key, level: peer.level }, out)
  },

  'opus-forget'({ key }) {
    peers.get(key)?.decoder?.destroy()
    peers.delete(key)
  },

  'cam-open'({ sid, fps = 15, keyEvery = 45, longest = 640 }) {
    closeCamera(sid)
    cameras.set(sid, {
      encoder: new Vp8Encoder({ fps, keyEvery }),
      reader: new FrameReader(),
      longest
    })
    return { ok: true }
  },

  cam({ sid, key = false, bitrate = 300000, longest = 0 }, payload) {
    const camera = cameras.get(sid)
    if (!camera) return
    if (longest > 0) camera.longest = longest
    let sent = 0
    let read = null
    try {
      read = camera.reader.read(payload, camera.longest)
      if (!read) return
      for (const packet of camera.encoder.encode(read.frame, {
        width: read.width,
        height: read.height,
        bitrate,
        key,
        at: read.at
      })) {
        sent++
        send({
          type: 'vp8',
          sid,
          key: packet.key,
          at: read.at,
          data: packet.bytes.toString('base64')
        })
      }
    } finally {
      read?.frame.destroy()
      if (sent === 0) send({ type: 'cam-none', sid })
    }
  },

  'cam-rate'({ sid, fps, keyEvery }) {
    cameras.get(sid)?.encoder.setRate(fps, keyEvery)
  },

  'cam-close'({ sid }) {
    closeCamera(sid)
  },

  'vp8-in'({
    stream,
    data,
    want = null,
    format = 'nv12',
    show = true,
    key = false,
    t = 0,
    longest = 0
  }) {
    if (t && !key && Date.now() - t > LATE_VIDEO) {
      pictures.get(stream)?.decoder.destroy()
      pictures.delete(stream)
      send({ type: 'vp8-broken', stream })
      return
    }
    let picture = pictures.get(stream)
    if (!picture) {
      picture = { decoder: new Vp8Decoder() }
      pictures.set(stream, picture)
    }
    let frame
    try {
      frame = picture.decoder.decode(Buffer.from(data, 'base64'))
    } catch {
      picture.decoder.destroy()
      pictures.delete(stream)
      send({ type: 'vp8-broken', stream })
      return
    }
    if (!frame || !show) return
    const out = picture.decoder.picture(want, format, longest)
    if (!out) return
    send(
      {
        type: 'picture',
        stream,
        width: out.width,
        height: out.height,
        sourceWidth: out.sourceWidth,
        sourceHeight: out.sourceHeight
      },
      out.data
    )
  },

  'vp8-forget'({ stream }) {
    pictures.get(stream)?.decoder.destroy()
    pictures.delete(stream)
  },

  'voice-rec-open'({ rid }) {
    recordings.set(rid, { kind: 'voice', recorder: new VoiceRecorder(), pieces: [], level: 0 })
    return { ok: true }
  },

  'voice-rec'({ rid }, payload) {
    const recording = recordings.get(rid)
    if (!recording || recording.kind !== 'voice') return
    let level = recording.level
    for (const { pcm } of framesOf(payload)) {
      recording.recorder.write(pcm)
      const target = levelOf(pcm)
      level = target > level ? target : level + (target - level) * FALL
    }
    recording.level = level
    pieceOut(rid, recording)
    send({ type: 'rec-level', rid, level, duration: recording.recorder.duration })
  },

  'clip-rec-open'({ rid, width, height, fps = 15, longest = 640 }) {
    const scale = Math.min(1, longest / Math.max(width, height))
    recordings.set(rid, {
      kind: 'clip',
      recorder: new ClipRecorder({ width: even(width * scale), height: even(height * scale), fps }),
      reader: new FrameReader(),
      longest,
      pieces: [],
      bytes: 0
    })
    return { ok: true }
  },

  'clip-rec-video'({ rid }, payload) {
    const recording = recordings.get(rid)
    if (!recording || recording.kind !== 'clip') return
    const read = recording.reader.read(payload, recording.longest)
    if (!read) return
    try {
      if (read.width === recording.recorder.width && read.height === recording.recorder.height) {
        recording.recorder.video(read.frame, read.at)
      }
    } finally {
      read.frame.destroy()
    }
    pieceOut(rid, recording)
  },

  'clip-rec-audio'({ rid }, payload) {
    const recording = recordings.get(rid)
    if (!recording || recording.kind !== 'clip') return
    for (const { pcm } of framesOf(payload)) recording.recorder.audio(pcm)
    pieceOut(rid, recording)
    send({
      type: 'rec-level',
      rid,
      level: 0,
      duration: recording.recorder.duration,
      bytes: recording.bytes
    })
  },

  'rec-end'({ rid }) {
    const recording = recordings.get(rid)
    if (!recording) throw new Error('No such recording')
    recordings.delete(rid)
    recording.reader?.destroy()
    const { last, meta } = recording.recorder.end()
    if (last) {
      recording.pieces.push(last)
      send({ type: 'piece', rid, data: last.toString('base64') })
    }
    keepRecording(rid, Buffer.concat(recording.pieces))
    return { meta, pieces: recording.pieces.length }
  },

  'rec-cancel'({ rid }) {
    const recording = recordings.get(rid)
    recordings.delete(rid)
    recording?.reader?.destroy()
    recording?.recorder.destroy()
  },

  'rec-forget'({ rid }) {
    recorded.delete(rid)
  },

  keep({ rid, pieces }) {
    if (typeof rid !== 'string' || !Array.isArray(pieces)) throw new Error('Nothing to keep')
    keepRecording(rid, Buffer.concat(pieces.map((piece) => Buffer.from(String(piece), 'base64'))))
    return { ok: true }
  },

  drop({ file }) {
    if (!dir || typeof file !== 'string' || !file.startsWith(dir + '/')) return
    try {
      fs.rmSync(file, { force: true })
    } catch {}
  },

  async 'audio-file'({ links }) {
    const pcm = readAudio(await bytesOf(links))
    const file = cachePath('voice', '.wav')
    fs.writeFileSync(file, wav(pcm))
    return { path: file, duration: Math.round((pcm.length / 48000) * 1000) }
  },

  async pcm({ links, rate = 16000 }) {
    const pcm = readAudio(await bytesOf(links))
    const step = 48000 / rate
    const count = Math.floor(pcm.length / step)
    const out = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      const from = Math.floor(i * step)
      const to = Math.min(pcm.length, Math.floor((i + 1) * step))
      let sum = 0
      for (let n = from; n < to; n++) sum += pcm[n]
      out[i] = sum / Math.max(1, to - from) / 32768
    }
    return { rate, payload: out }
  },

  async 'video-file'({ links }) {
    const bytes = await bytesOf(links)
    if (platform === 'ios') {
      const { toMp4 } = require('./transcode')
      const { data, width, height } = toMp4(bytes)
      const file = cachePath('clip', '.mp4')
      fs.writeFileSync(file, data)
      return { path: file, width, height }
    }
    const file = cachePath('clip', '.webm')
    fs.writeFileSync(file, bytes)
    return { path: file }
  },

  async poster({ links, at = 500 }) {
    const picture = poster(await bytesOf(links), { at })
    if (!picture) return { path: null }
    const file = cachePath('poster', '.jpg')
    fs.writeFileSync(file, picture.data)
    return { path: file, width: picture.width, height: picture.height }
  }
}

function pieceOut(rid, recording) {
  const piece = recording.recorder.piece()
  if (!piece) return
  recording.pieces.push(piece)
  recording.bytes = (recording.bytes || 0) + piece.byteLength
  send({ type: 'piece', rid, data: piece.toString('base64') })
}

function keepRecording(rid, bytes) {
  recorded.delete(rid)
  recorded.set(rid, bytes)
  while (recorded.size > KEPT) recorded.delete(recorded.keys().next().value)
}

function closeMic(sid) {
  const mic = mics.get(sid)
  if (!mic) return
  mic.encoder.destroy()
  mics.delete(sid)
}

function closeCamera(sid) {
  const camera = cameras.get(sid)
  if (!camera) return
  camera.encoder.destroy()
  camera.reader.destroy()
  cameras.delete(sid)
}

async function bytesOf(links) {
  if (!Array.isArray(links) || links.length === 0) throw new Error('No pieces')
  if (links.length === 1 && String(links[0]).startsWith('capy-local:')) {
    const kept = recorded.get(String(links[0]).slice('capy-local:'.length))
    if (!kept) throw new Error('That recording is gone')
    return kept
  }
  const parts = []
  for (const link of links) {
    if (typeof link !== 'string' || !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(link)) {
      throw new Error('Not a piece of this phone')
    }
    const res = await fetch(link)
    if (!res.ok) throw new Error('A piece did not load (' + res.status + ')')
    parts.push(await res.buffer())
  }
  return Buffer.concat(parts)
}

let counter = 0
function cachePath(name, extension) {
  if (!dir) throw new Error('No cache directory')
  return path.join(dir, name + '-' + Date.now() + '-' + ++counter + extension)
}
