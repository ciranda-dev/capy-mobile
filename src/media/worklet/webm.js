// Voice and video messages in the desktop's formats (renderer/js/views/chat/voice.js and
// recorder.js: MediaRecorder's WebM, 'audio/webm;codecs=opus' at 48 kbps and
// 'video/webm;codecs="vp8,opus"' at 1 Mbps + 64 kbps, handed out a piece a second), and back:
// a recording's pieces decoded for a phone's players. Written with bare-ffmpeg as the desktop
// worker's workers/lib/voice/opus.js writes and reads Opus WebM. The muxer runs in live mode
// (unknown sizes, no seeking back, as MediaRecorder writes), so the pieces only ever grow the file
// and any cut of them concatenates back into it.
const ff = require('bare-ffmpeg')
const { energyOf, waveformOf } = require('./levels')
const { even } = require('./codecs')

const { sampleFormats, pixelFormats, mediaTypes, formatFlags, codecFlags } = ff.constants
const RATE = 48000
const FRAME = 960

// The bytes a muxer writes, taken a piece at a time. The header the muxer writes first waits for
// the first media after it: a piece is never the header alone, so the first piece plays, and
// makes a video message's poster, by itself (as MediaRecorder's first piece does; the desktop's
// clips.js and the phone's posterOf decode only that one)
class Sink {
  constructor() {
    this.chunks = []
    this.held = null
    this.io = new ff.IOContext(4096, {
      onwrite: (chunk) => {
        this.chunks.push(Buffer.from(chunk))
      }
    })
  }

  hold() {
    this.held = this.take()
  }

  // last: the recording's end, which takes the header too even with nothing after it
  take(last = false) {
    if (this.chunks.length === 0 && !(last && this.held)) return null
    const piece = Buffer.concat(this.held ? [this.held, ...this.chunks] : this.chunks)
    this.chunks = []
    this.held = null
    return piece
  }
}

function opusEncoder(format, bitrate) {
  const encoder = new ff.CodecContext(new ff.Encoder('libopus'))
  encoder.sampleRate = RATE
  encoder.sampleFormat = sampleFormats.S16
  encoder.channelLayout = 'MONO'
  encoder.timeBase = new ff.Rational(1, RATE)
  if (format.flags & formatFlags.GLOBALHEADER) encoder.flags |= codecFlags.GLOBAL_HEADER
  const options = ff.Dictionary.from({
    b: String(bitrate),
    application: 'audio', // a message, not a phone call (the desktop worker's 10.16)
    frame_duration: '20'
  })
  try {
    encoder.open(options)
  } finally {
    options.destroy()
  }
  return encoder
}

function liveHeader(output) {
  const options = ff.Dictionary.from({ live: '1', cluster_time_limit: '1000' })
  try {
    output.writeHeader(options)
  } finally {
    options.destroy()
  }
}

// s16 frames into a libopus encoder through a scratch frame (opus.js's way)
class PcmFeeder {
  constructor() {
    this._scratch = new ff.Frame()
    this._samples = new ff.Samples({ noAlignment: true })
  }

  frame(pcm, pts) {
    const scratch = this._scratch
    scratch.unref()
    describe(scratch, pcm.length)
    this._samples.fill(scratch)
    this._samples.data.set(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.length * 2))
    const frame = describe(new ff.Frame(), pcm.length)
    frame.alloc()
    this._samples.copy(frame)
    frame.pts = pts
    return frame
  }

  destroy() {
    this._scratch.destroy()
  }
}

function describe(frame, nbSamples) {
  frame.format = sampleFormats.S16
  frame.channelLayout = 'MONO'
  frame.sampleRate = RATE
  frame.nbSamples = nbSamples
  return frame
}

// A voice message: write(pcm) 20 ms at a time, piece() each second, end() → the last piece and
// { duration, waveform }
class VoiceRecorder {
  constructor({ bitrate = 48000 } = {}) {
    this._sink = new Sink()
    const format = new ff.OutputFormat('webm')
    this._output = new ff.OutputFormatContext(format, this._sink.io)
    this._encoder = opusEncoder(format, bitrate)
    this._stream = this._output.createStream()
    this._stream.codecParameters.fromContext(this._encoder)
    this._stream.timeBase = this._encoder.timeBase
    liveHeader(this._output)
    this._sink.hold()
    this._feeder = new PcmFeeder()
    this._packet = new ff.Packet()
    this._samples = 0
    this._energies = []
  }

  get duration() {
    return Math.round((this._samples / RATE) * 1000)
  }

  write(pcm) {
    this._energies.push(energyOf(pcm))
    const frame = this._feeder.frame(pcm, this._samples)
    this._samples += pcm.length
    try {
      this._send(frame)
    } finally {
      frame.destroy()
    }
  }

  _send(frame) {
    if (!this._encoder.sendFrame(frame)) return
    while (this._encoder.receivePacket(this._packet)) {
      this._packet.streamIndex = this._stream.index
      this._packet.rescaleTimestamps(this._encoder.timeBase, this._stream.timeBase)
      this._output.writeFrame(this._packet)
      this._packet.unref()
    }
  }

  piece() {
    return this._sink.take()
  }

  end() {
    this._send(null)
    this._output.writeTrailer()
    const last = this._sink.take(true)
    const meta = { duration: this.duration, waveform: waveformOf(this._energies) }
    this.destroy()
    return { last, meta }
  }

  destroy() {
    this._feeder?.destroy()
    this._encoder?.destroy()
    this._output?.destroy()
    this._packet?.destroy()
    this._feeder = null
    this._encoder = null
    this._output = null
    this._packet = null
  }
}

// A video message: VP8 (1 Mbps) and Opus (64 kbps) in one WebM; video(frame, ms) with a YUV420P
// frame of the size it was opened with, audio(pcm) 20 ms at a time
class ClipRecorder {
  constructor({ width, height, fps = 24, videoBitrate = 1000000, audioBitrate = 64000 }) {
    this.width = even(width)
    this.height = even(height)
    this._sink = new Sink()
    const format = new ff.OutputFormat('webm')
    this._output = new ff.OutputFormatContext(format, this._sink.io)
    const video = new ff.CodecContext(new ff.Encoder('libvpx'))
    video.width = this.width
    video.height = this.height
    video.pixelFormat = pixelFormats.YUV420P
    video.timeBase = new ff.Rational(1, 1000)
    video.frameRate = new ff.Rational(fps, 1)
    video.gopSize = fps * 2
    if (format.flags & formatFlags.GLOBALHEADER) video.flags |= codecFlags.GLOBAL_HEADER
    const options = ff.Dictionary.from({
      b: String(videoBitrate),
      deadline: 'realtime',
      'cpu-used': '8',
      'lag-in-frames': '0',
      'auto-alt-ref': '0',
      threads: '2'
    })
    try {
      video.open(options)
    } finally {
      options.destroy()
    }
    this._video = video
    this._videoStream = this._output.createStream()
    this._videoStream.codecParameters.fromContext(video)
    this._videoStream.timeBase = video.timeBase
    this._audio = opusEncoder(format, audioBitrate)
    this._audioStream = this._output.createStream()
    this._audioStream.codecParameters.fromContext(this._audio)
    this._audioStream.timeBase = this._audio.timeBase
    // Chromium's WebM parser wants each cluster's blocks in time order across tracks, and the
    // muxer would shift the sound by Opus's pre-skip after interleaving (a block written at 61 ms
    // after the picture at 60 ms is refused: "Got a block with a timecode before the previous
    // block", seen in Chrome's MediaSource). So the sound's packets carry the pre-skip themselves
    // and the muxer shifts nothing
    this._padding = this._audioStream.codecParameters.initialPadding || 0
    this._audioStream.codecParameters.initialPadding = 0
    liveHeader(this._output)
    this._sink.hold()
    this._feeder = new PcmFeeder()
    this._packet = new ff.Packet()
    this._samples = 0
    this._lastVideo = -1
    this._started = null
  }

  get duration() {
    return Math.round((this._samples / RATE) * 1000)
  }

  // at: when the frame was taken (ms, the phone's clock); its time in the clip follows the sound
  video(frame, at) {
    if (this._started === null) this._started = at
    let pts = Math.max(0, Math.round(at - this._started))
    if (pts <= this._lastVideo) pts = this._lastVideo + 1
    this._lastVideo = pts
    frame.pts = pts
    this._sendVideo(frame)
  }

  audio(pcm) {
    const frame = this._feeder.frame(pcm, this._samples)
    this._samples += pcm.length
    try {
      this._sendAudio(frame)
    } finally {
      frame.destroy()
    }
  }

  _sendVideo(frame) {
    if (!this._video.sendFrame(frame)) return
    while (this._video.receivePacket(this._packet)) this._write(this._video, this._videoStream)
  }

  _sendAudio(frame) {
    if (!this._audio.sendFrame(frame)) return
    while (this._audio.receivePacket(this._packet)) {
      this._packet.pts = this._packet.pts + this._padding
      this._packet.dts = this._packet.dts + this._padding
      this._write(this._audio, this._audioStream)
    }
  }

  _write(encoder, stream) {
    this._packet.streamIndex = stream.index
    this._packet.rescaleTimestamps(encoder.timeBase, stream.timeBase)
    this._output.writeFrame(this._packet)
    this._packet.unref()
  }

  piece() {
    return this._sink.take()
  }

  end() {
    this._sendVideo(null)
    this._sendAudio(null)
    this._output.writeTrailer()
    const last = this._sink.take(true)
    const meta = { duration: this.duration, width: this.width, height: this.height }
    this.destroy()
    return { last, meta }
  }

  destroy() {
    this._feeder?.destroy()
    this._video?.destroy()
    this._audio?.destroy()
    this._output?.destroy()
    this._packet?.destroy()
    this._feeder = null
    this._video = null
    this._audio = null
    this._output = null
    this._packet = null
  }
}

// A whole recording's sound as s16 mono 48 kHz (WebM or Ogg with Opus, as opus.js reads it)
function readAudio(buffer) {
  const input = new ff.InputFormatContext(new ff.IOContext(buffer))
  const packet = new ff.Packet()
  const frame = new ff.Frame()
  const samples = new ff.Samples({ noAlignment: true })
  let decoder = null
  let resampler = null
  const parts = []
  let total = 0
  try {
    const stream = input.getBestStream(mediaTypes.AUDIO)
    if (!stream) throw new Error('The recording has no sound')
    decoder = stream.decoder()
    decoder.open()
    const out = new ff.Frame()
    const take = () => {
      while (decoder.receiveFrame(frame)) {
        if (!resampler) {
          resampler = new ff.Resampler(
            decoder.sampleRate,
            decoder.channelLayout,
            decoder.sampleFormat,
            RATE,
            'MONO',
            sampleFormats.S16
          )
        }
        out.unref()
        out.format = sampleFormats.S16
        out.channelLayout = 'MONO'
        out.sampleRate = RATE
        out.nbSamples = Math.ceil((frame.nbSamples * RATE) / decoder.sampleRate) + 64
        out.alloc()
        const n = resampler.convert(frame, out)
        out.nbSamples = n
        samples.read(out)
        const pcm = new Int16Array(n)
        pcm.set(
          new Int16Array(
            samples.data.buffer.slice(samples.data.byteOffset, samples.data.byteOffset + n * 2)
          )
        )
        parts.push(pcm)
        total += n
      }
    }
    while (input.readFrame(packet)) {
      if (packet.streamIndex === stream.index && decoder.sendPacket(packet)) take()
      packet.unref()
    }
    packet.unref()
    if (decoder.sendPacket(packet)) take()
    out.destroy()
  } finally {
    resampler?.destroy()
    decoder?.destroy()
    input.destroy()
    packet.destroy()
    frame.destroy()
  }
  const pcm = new Int16Array(total)
  let at = 0
  for (const part of parts) {
    pcm.set(part, at)
    at += part.length
  }
  return pcm
}

// s16 mono PCM as a WAV file's bytes
function wav(pcm, rate = RATE) {
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + pcm.byteLength, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcm.byteLength, 40)
  return Buffer.concat([header, Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength)])
}

// The first picture at or after `at` ms of a video recording, as a JPEG of at most `longest` px
// wide ({ data, width, height }), or null
function poster(buffer, { at = 500, longest = 640 } = {}) {
  const input = new ff.InputFormatContext(new ff.IOContext(buffer))
  const packet = new ff.Packet()
  const frame = new ff.Frame()
  const keep = new ff.Frame()
  let decoder = null
  let got = false
  try {
    const stream = input.getBestStream(mediaTypes.VIDEO)
    if (!stream) return null
    decoder = stream.decoder()
    decoder.open()
    const base = stream.timeBase
    while (input.readFrame(packet)) {
      if (packet.streamIndex === stream.index && decoder.sendPacket(packet)) {
        while (decoder.receiveFrame(frame)) {
          got = true
          keep.unref()
          copyPicture(frame, keep)
          const ms = (frame.pts * 1000 * base.numerator) / base.denominator
          if (ms >= at) break
        }
      }
      packet.unref()
      if (got && keep.pts !== undefined) {
        const ms = (keep.pts * 1000 * base.numerator) / base.denominator
        if (ms >= at) break
      }
    }
    if (!got) return null
    return jpeg(keep, longest)
  } finally {
    decoder?.destroy()
    input.destroy()
    packet.destroy()
    frame.destroy()
    keep.destroy()
  }
}

// A copy of a decoded picture that outlives the decoder's next frame
function copyPicture(frame, target) {
  target.width = frame.width
  target.height = frame.height
  target.format = frame.format
  target.alloc()
  const scaler = new ff.Scaler(
    frame.format,
    frame.width,
    frame.height,
    frame.format,
    frame.width,
    frame.height
  )
  scaler.scale(frame, target)
  scaler.destroy()
  target.pts = frame.pts
}

function jpeg(frame, longest) {
  const scale = Math.min(1, longest / Math.max(frame.width, frame.height))
  const width = even(frame.width * scale)
  const height = even(frame.height * scale)
  const picture = new ff.Frame()
  picture.width = width
  picture.height = height
  picture.format = pixelFormats.YUVJ420P
  picture.alloc()
  const scaler = new ff.Scaler(
    frame.format,
    frame.width,
    frame.height,
    pixelFormats.YUVJ420P,
    width,
    height
  )
  scaler.scale(frame, picture)
  scaler.destroy()
  const encoder = new ff.CodecContext(new ff.Encoder('mjpeg'))
  encoder.width = width
  encoder.height = height
  encoder.pixelFormat = pixelFormats.YUVJ420P
  encoder.timeBase = new ff.Rational(1, 25)
  const options = ff.Dictionary.from({ q: '3', qmin: '2', qmax: '6' })
  const packet = new ff.Packet()
  try {
    encoder.open(options)
    picture.pts = 0
    const chunks = []
    if (encoder.sendFrame(picture)) {
      while (encoder.receivePacket(packet)) {
        chunks.push(Buffer.from(packet.data))
        packet.unref()
      }
    }
    if (encoder.sendFrame(null)) {
      while (encoder.receivePacket(packet)) {
        chunks.push(Buffer.from(packet.data))
        packet.unref()
      }
    }
    if (chunks.length === 0) return null
    return { data: Buffer.concat(chunks), width, height }
  } finally {
    options.destroy()
    packet.destroy()
    encoder.destroy()
    picture.destroy()
  }
}

module.exports = { VoiceRecorder, ClipRecorder, readAudio, wav, poster, RATE, FRAME }
