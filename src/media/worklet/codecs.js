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

// libvpx takes its bitrate only when it opens and its first frame is a keyframe, so a new rate waits for one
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

  setRate(fps, keyEvery) {
    if (fps > 0) this.fps = fps
    if (keyEvery > 0) this.keyEvery = keyEvery
  }

  encode(frame, { width, height, bitrate, key = false, at = null }) {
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
        const since = (at - this._at) >>> 0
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

class Vp8Decoder {
  constructor() {
    const decoder = new ff.CodecContext(new ff.Decoder('vp8'))
    decoder.open()
    this._decoder = decoder
    this._frame = new ff.Frame()
    this._next = new ff.Frame()
    this._scaler = null
    this._scalerKey = ''
    this._image = null
  }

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
