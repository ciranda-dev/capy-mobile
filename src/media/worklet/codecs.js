// The call's codecs on bare-ffmpeg (libopus, libvpx and FFmpeg's own VP8 decoder), as the
// desktop's renderer/js/media/voice.js and camera.js configure WebCodecs: Opus at 48 kHz mono,
// 32 kbps, one packet per 20 ms frame (raw Opus packets, no container, as WebCodecs' 'opus'
// format gives); VP8 in realtime mode with a keyframe at least every 3 s. The API calls follow
// the desktop worker's own bare-ffmpeg code (workers/lib/voice/opus.js). bare-ffmpeg 1.6.1 has no
// way to mark one frame as a keyframe (AVFrame.pict_type has no setter) and libvpx reads its
// bitrate only when it opens (an option set later changes nothing: measured), so a keyframe is made
// by starting the encoder over (a new libvpx encoder's first frame is always one), and a new
// bitrate rides on the next keyframe.
const ff = require('bare-ffmpeg')

const { sampleFormats, pixelFormats } = ff.constants
const RATE = 48000
const FRAME = 960

class OpusEncoder {
  constructor({ bitrate = 32000, application = 'voip' } = {}) {
    const encoder = new ff.CodecContext(new ff.Encoder('libopus'))
    encoder.sampleRate = RATE
    encoder.sampleFormat = sampleFormats.S16
    encoder.channelLayout = 'MONO'
    encoder.timeBase = new ff.Rational(1, RATE)
    const options = ff.Dictionary.from({
      b: String(bitrate),
      application,
      frame_duration: '20'
    })
    try {
      encoder.open(options)
    } finally {
      options.destroy()
    }
    this._encoder = encoder
    this._packet = new ff.Packet()
    this._scratch = new ff.Frame()
    this._samples = new ff.Samples({ noAlignment: true })
    this._pts = 0
  }

  // One 20 ms frame of s16 (960 samples) → its packets' bytes (one, as a rule)
  encode(pcm) {
    const frame = describe(new ff.Frame(), FRAME)
    const scratch = this._scratch
    try {
      scratch.unref()
      describe(scratch, FRAME)
      this._samples.fill(scratch)
      this._samples.data.set(new Uint8Array(pcm.buffer, pcm.byteOffset, FRAME * 2))
      frame.alloc()
      this._samples.copy(frame)
      frame.pts = this._pts
      this._pts += FRAME
      const out = []
      if (!this._encoder.sendFrame(frame)) return out
      while (this._encoder.receivePacket(this._packet)) {
        out.push(Buffer.from(this._packet.data))
        this._packet.unref()
      }
      return out
    } finally {
      frame.destroy()
    }
  }

  destroy() {
    this._encoder?.destroy()
    this._packet?.destroy()
    this._scratch?.destroy()
    this._encoder = null
    this._packet = null
    this._scratch = null
  }
}

function describe(frame, nbSamples) {
  frame.format = sampleFormats.S16
  frame.channelLayout = 'MONO'
  frame.sampleRate = RATE
  frame.nbSamples = nbSamples
  return frame
}

class OpusDecoder {
  constructor() {
    const decoder = new ff.CodecContext(new ff.Decoder('opus'))
    decoder.sampleRate = RATE
    decoder.channelLayout = 'MONO'
    decoder.open()
    this._decoder = decoder
    this._frame = new ff.Frame()
    this._samples = new ff.Samples({ noAlignment: true })
  }

  // A packet's bytes → s16 PCM (Int16Array), or null when it held none
  decode(bytes) {
    const packet = new ff.Packet(bytes)
    try {
      if (!this._decoder.sendPacket(packet)) return null
      const parts = []
      while (this._decoder.receiveFrame(this._frame)) parts.push(this._s16(this._frame))
      if (parts.length === 0) return null
      return parts.length === 1 ? parts[0] : concat16(parts)
    } finally {
      packet.destroy()
    }
  }

  _s16(frame) {
    const n = frame.nbSamples
    this._samples.read(frame)
    const data = this._samples.data
    const out = new Int16Array(n)
    if (frame.format === sampleFormats.S16) {
      out.set(new Int16Array(data.buffer, data.byteOffset, n))
      return out
    }
    // Floats (planar or not: mono either way)
    const floats = new Float32Array(data.buffer.slice(data.byteOffset, data.byteOffset + n * 4))
    for (let i = 0; i < n; i++) {
      const value = floats[i] < -1 ? -1 : floats[i] > 1 ? 1 : floats[i]
      out[i] = Math.round(value * 32767)
    }
    return out
  }

  destroy() {
    this._decoder?.destroy()
    this._frame?.destroy()
    this._decoder = null
    this._frame = null
  }
}

function concat16(parts) {
  let length = 0
  for (const part of parts) length += part.length
  const out = new Int16Array(length)
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

// A raw camera frame (the native module's 16-byte header, then NV12 or I420) as a frame of
// YUV420P at most `longest` on its long side, its shape kept, in even numbers (VP8's rule)
class FrameReader {
  constructor() {
    this._scalers = new Map()
    this._images = new Map()
  }

  read(bytes, longest = 640) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const width = view.getUint16(0, true)
    const height = view.getUint16(2, true)
    const at = view.getUint32(4, true)
    const format = bytes[8] === 1 ? pixelFormats.NV12 : pixelFormats.YUV420P
    const facing = bytes[9] === 1 ? 'back' : 'front'
    if (width < 2 || height < 2) return null
    const needed = 16 + width * height + (width * height) / 2
    if (bytes.byteLength < needed) return null
    const scale = Math.min(1, longest / Math.max(width, height))
    const targetWidth = even(width * scale)
    const targetHeight = even(height * scale)
    const source = this._image(format, width, height)
    source.data.set(bytes.subarray(16, needed))
    const input = new ff.Frame()
    input.width = width
    input.height = height
    input.format = format
    source.fill(input)
    const output = new ff.Frame()
    output.width = targetWidth
    output.height = targetHeight
    output.format = pixelFormats.YUV420P
    output.alloc()
    this._scaler(format, width, height, targetWidth, targetHeight).scale(input, output)
    input.destroy()
    return { frame: output, width: targetWidth, height: targetHeight, at, facing }
  }

  _image(format, width, height) {
    const key = format + ':' + width + 'x' + height
    let image = this._images.get(key)
    if (!image) {
      if (this._images.size > 4) this._images.clear()
      image = new ff.Image(format, width, height, 1)
      this._images.set(key, image)
    }
    return image
  }

  _scaler(format, width, height, targetWidth, targetHeight) {
    const key = [format, width, height, targetWidth, targetHeight].join(':')
    let scaler = this._scalers.get(key)
    if (!scaler) {
      if (this._scalers.size > 4) {
        for (const old of this._scalers.values()) old.destroy()
        this._scalers.clear()
      }
      scaler = new ff.Scaler(format, width, height, pixelFormats.YUV420P, targetWidth, targetHeight)
      this._scalers.set(key, scaler)
    }
    return scaler
  }

  destroy() {
    for (const scaler of this._scalers.values()) scaler.destroy()
    this._scalers.clear()
    this._images.clear()
  }
}

function even(value) {
  return Math.max(2, Math.round(value / 2) * 2)
}

// VP8 out. libvpx (through bare-ffmpeg 1.6.1) takes its bitrate only when it opens, and a new
// encoder's first frame is a keyframe, so a new bitrate costs a keyframe: ten times a frame's bytes
// in one burst, which on a lossy link loses more fragments and brings more asks for keyframes
// (adapt.js). So a new bitrate waits for a keyframe that comes anyway: libvpx's own, every
// `keyEvery` frames (the encoder opens again in its place, with the new bitrate), or one asked for,
// or one for a new size. It never costs a keyframe of its own, and between them libvpx's rate
// control runs on undisturbed. (0.0.3 opened a new encoder for each new bitrate: a keyframe more
// every 4 s while the bitrate climbed, every 2 s while it fell)
class Vp8Encoder {
  constructor({ fps = 15, keyEvery = 45 } = {}) {
    this.fps = fps
    this.keyEvery = keyEvery
    this._encoder = null
    this._size = null
    this._bitrate = 0
    this._sinceKey = 0
    this._packet = new ff.Packet()
    this._pts = 0
    this._started = false
    this._at = null
  }

  _open(width, height, bitrate) {
    this._encoder?.destroy()
    const encoder = new ff.CodecContext(new ff.Encoder('libvpx'))
    encoder.width = width
    encoder.height = height
    encoder.pixelFormat = pixelFormats.YUV420P
    encoder.timeBase = new ff.Rational(1, 1000)
    encoder.frameRate = new ff.Rational(this.fps, 1)
    encoder.gopSize = this.keyEvery
    const options = ff.Dictionary.from({
      b: String(bitrate),
      maxrate: String(bitrate),
      deadline: 'realtime',
      'cpu-used': '8',
      'lag-in-frames': '0',
      'error-resilient': '1',
      'auto-alt-ref': '0',
      'max-intra-rate': '300',
      threads: '2'
    })
    try {
      encoder.open(options)
    } finally {
      options.destroy()
    }
    this._encoder = encoder
    this._size = { width, height }
    this._bitrate = bitrate
    this._sinceKey = 0
  }

  // The frames a second it is fed now (a big call sends fewer): the next encoder is set to it, and
  // its keyframes keep their time apart
  setRate(fps, keyEvery) {
    if (fps > 0) this.fps = fps
    if (keyEvery > 0) this.keyEvery = keyEvery
  }

  // frame: YUV420P; → [{ bytes, key }]. bitrate: the one wanted now, taken at the next keyframe.
  // at: when the camera took it (ms, the phone's clock, u32): its time in the stream, so libvpx's
  // rate control spends the bitrate over the frames that really came, however many a second
  encode(frame, { width, height, bitrate, key = false, at = null }) {
    // libvpx's own keyframe is this frame: a bitrate waiting for one is taken here
    const due = this._sinceKey >= this.keyEvery - 1 && bitrate !== this._bitrate
    if (
      !this._encoder ||
      key ||
      due ||
      width !== this._size.width ||
      height !== this._size.height
    ) {
      this._open(width, height, bitrate)
    }
    if (this._started) {
      let gap = Math.round(1000 / this.fps)
      if (Number.isInteger(at) && Number.isInteger(this._at)) {
        const since = (at - this._at) >>> 0 // the clock's u32 wraps
        if (since >= 1 && since <= 1000) gap = since
      }
      this._pts += gap
    }
    this._started = true
    this._at = at
    frame.pts = this._pts
    this._sinceKey++
    const out = []
    if (!this._encoder.sendFrame(frame)) return out
    while (this._encoder.receivePacket(this._packet)) {
      const isKey = this._packet.isKeyframe
      if (isKey) this._sinceKey = 0
      out.push({ bytes: Buffer.from(this._packet.data), key: isKey })
      this._packet.unref()
    }
    return out
  }

  // The bitrate it encodes at now (a new one waits for the next keyframe)
  get bitrate() {
    return this._bitrate
  }

  destroy() {
    this._encoder?.destroy()
    this._packet?.destroy()
    this._encoder = null
    this._packet = null
  }
}

// VP8 in, scaled for the views showing it: NV12 (iOS draws it as is) or RGBA (Android)
class Vp8Decoder {
  constructor() {
    const decoder = new ff.CodecContext(new ff.Decoder('vp8'))
    decoder.open()
    this._decoder = decoder
    this._frame = new ff.Frame() // the last frame decoded
    this._next = new ff.Frame() // where the next one is received (a failed receive empties it)
    this._scaler = null
    this._scalerKey = ''
    this._image = null
  }

  // → the last frame decoded from these bytes, or null
  decode(bytes) {
    const packet = new ff.Packet(bytes)
    try {
      if (!this._decoder.sendPacket(packet)) return null
      let got = false
      while (this._decoder.receiveFrame(this._next)) {
        const last = this._frame
        this._frame = this._next
        this._next = last
        got = true
      }
      return got ? this._frame : null
    } finally {
      packet.destroy()
    }
  }

  // The last frame, scaled to cover want ({ width, height }, at most its own size and, given
  // longest, at most that on its long side), as bytes
  picture(want, format, longest = 0) {
    const frame = this._frame
    const width = frame.width
    const height = frame.height
    if (width < 2 || height < 2) return null
    const scale = Math.min(
      1,
      longest > 0 ? longest / Math.max(width, height) : 1,
      Math.max((want?.width || width) / width, (want?.height || height) / height)
    )
    const targetWidth = even(width * scale)
    const targetHeight = even(height * scale)
    const pixel = format === 'rgba' ? pixelFormats.RGBA : pixelFormats.NV12
    const key = [frame.format, width, height, targetWidth, targetHeight, pixel].join(':')
    if (key !== this._scalerKey) {
      this._scaler?.destroy()
      this._scaler = new ff.Scaler(frame.format, width, height, pixel, targetWidth, targetHeight)
      this._scalerKey = key
      this._image = new ff.Image(pixel, targetWidth, targetHeight, 1)
    }
    const output = new ff.Frame()
    output.width = targetWidth
    output.height = targetHeight
    output.format = pixel
    output.alloc()
    try {
      this._scaler.scale(frame, output)
      this._image.read(output)
      return {
        width: targetWidth,
        height: targetHeight,
        sourceWidth: width,
        sourceHeight: height,
        data: Buffer.from(this._image.data)
      }
    } finally {
      output.destroy()
    }
  }

  destroy() {
    this._scaler?.destroy()
    this._decoder?.destroy()
    this._frame?.destroy()
    this._next?.destroy()
    this._scaler = null
    this._decoder = null
    this._frame = null
    this._next = null
  }
}

module.exports = {
  OpusEncoder,
  OpusDecoder,
  Vp8Encoder,
  Vp8Decoder,
  FrameReader,
  RATE,
  FRAME,
  even
}
