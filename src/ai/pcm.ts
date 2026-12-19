// Sound into what Whisper hears: 16 kHz mono s16le, base64 for the AI worklet's pipe (the desktop's
// workers/qvac.js `transcribe`). The desktop's window resamples with the browser's
// OfflineAudioContext (media/transcriber.js) or decodes straight at 16 kHz (chat/voice.js); a phone
// has neither, so this is a windowed-sinc low-pass and resampler of its own: for the call's 48 kHz
// pieces a fixed 63-tap Hamming filter, cut off at 7.6 kHz, that keeps every third sample as the
// pieces arrive (no burst of work when an utterance ends), and for a voice message at any rate a
// table-driven one, run in slices that let the screen breathe.
import b4a from 'b4a'

export const RATE = 16000 // Whisper's
const TAPS = 63
const CUTOFF = 7600 // Hz, the -6 dB point at 48 kHz: under 16 kHz's Nyquist with room to fall

function hamming(n: number, length: number) {
  return 0.54 - 0.46 * Math.cos((2 * Math.PI * n) / (length - 1))
}

function sinc(x: number) {
  if (x === 0) return 1
  const px = Math.PI * x
  return Math.sin(px) / px
}

// The 48 kHz → 16 kHz low-pass, its taps summing to 1
const KERNEL = (() => {
  const fc = CUTOFF / 48000
  const middle = (TAPS - 1) / 2
  const taps = new Float32Array(TAPS)
  let sum = 0
  for (let n = 0; n < TAPS; n++) {
    taps[n] = 2 * fc * sinc(2 * fc * (n - middle)) * hamming(n, TAPS)
    sum += taps[n]
  }
  for (let n = 0; n < TAPS; n++) taps[n] /= sum
  return taps
})()

export function toS16(value: number) {
  const s = Math.max(-1, Math.min(1, value))
  return s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff)
}

// The call's 48 kHz pieces, one after the other, into 16 kHz: the filter's last TAPS - 1 samples
// carry over from one piece to the next, and so does where the next kept sample falls
export class Decimator {
  private tail = new Float32Array(TAPS - 1)
  private skip = 0 // samples of the next piece before its first kept one

  push(input: Float32Array): Int16Array {
    const all = new Float32Array(this.tail.length + input.length)
    all.set(this.tail)
    all.set(input, this.tail.length)
    const out = new Int16Array(Math.ceil(input.length / 3) + 1)
    let count = 0
    let i = this.tail.length + this.skip
    for (; i < all.length; i += 3) {
      let sum = 0
      for (let k = 0; k < TAPS; k++) sum += KERNEL[k] * all[i - k]
      out[count++] = toS16(sum)
    }
    this.skip = i - all.length
    this.tail = all.slice(all.length - (TAPS - 1))
    return out.subarray(0, count)
  }

  // A gap in the sound (the mic was muted): the next piece starts afresh
  reset() {
    this.tail = new Float32Array(TAPS - 1)
    this.skip = 0
  }
}

// Pieces of 16 kHz s16le into one
export function join(pieces: Int16Array[]): Int16Array {
  const length = pieces.reduce((sum, piece) => sum + piece.length, 0)
  const whole = new Int16Array(length)
  let at = 0
  for (const piece of pieces) {
    whole.set(piece, at)
    at += piece.length
  }
  return whole
}

export function base64Of(pcm: Int16Array) {
  return b4a.toString(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength), 'base64')
}

// The resampler for a voice message's sound at any rate: a Hamming-windowed sinc, ZEROS zero
// crossings each side, looked up in a table and interpolated, cut off a little under the lower
// rate's Nyquist. 48 kHz goes through the call's filter instead
const ZEROS = 12
const STEPS = 256 // table entries per zero crossing
const TABLE = (() => {
  const table = new Float32Array(ZEROS * STEPS + 2)
  for (let i = 0; i < table.length; i++) {
    const x = i / STEPS
    table[i] = x >= ZEROS ? 0 : sinc(x) * (0.54 + 0.46 * Math.cos((Math.PI * x) / ZEROS))
  }
  return table
})()

function kernelAt(x: number) {
  const at = Math.abs(x) * STEPS
  const i = Math.floor(at)
  if (i >= TABLE.length - 1) return 0
  const frac = at - i
  return TABLE[i] + (TABLE[i + 1] - TABLE[i]) * frac
}

const SLICE = RATE // samples made between two breaths of the JS thread

function breathe() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0))
}

function floatOf(samples: Float32Array | Int16Array): Float32Array {
  if (samples instanceof Float32Array) return samples
  const out = new Float32Array(samples.length)
  for (let i = 0; i < samples.length; i++) out[i] = samples[i] / 0x8000
  return out
}

// Any mono sound into 16 kHz s16le
export async function toWhisper(samples: Float32Array | Int16Array, rate: number) {
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('rate must be a positive number')
  const input = floatOf(samples)
  if (rate === RATE) {
    const out = new Int16Array(input.length)
    for (let i = 0; i < input.length; i++) out[i] = toS16(input[i])
    return out
  }
  if (rate === 48000) {
    const decimator = new Decimator()
    const pieces: Int16Array[] = []
    for (let from = 0; from < input.length; from += SLICE * 3) {
      pieces.push(decimator.push(input.subarray(from, from + SLICE * 3)))
      await breathe()
    }
    return join(pieces)
  }
  const ratio = RATE / rate
  const cutoff = Math.min(1, ratio) * 0.95
  const half = ZEROS / cutoff // the kernel's half width, in input samples
  const length = Math.floor(input.length * ratio)
  const out = new Int16Array(length)
  for (let n = 0; n < length; n++) {
    const center = n / ratio
    const first = Math.max(0, Math.ceil(center - half))
    const last = Math.min(input.length - 1, Math.floor(center + half))
    let sum = 0
    for (let k = first; k <= last; k++) sum += input[k] * kernelAt((k - center) * cutoff)
    out[n] = toS16(sum * cutoff)
    if (n % SLICE === SLICE - 1) await breathe()
  }
  return out
}
