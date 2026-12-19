// The sounds of a call, made as the desktop's renderer/js/media/tones.js makes them with Web Audio
// (so the app ships no audio files): the same notes, envelopes and loop times, rendered once into
// 48 kHz PCM here and played by the native module, once or looped. Each loop returns its stop.
import { native, type RingDoes } from './native'

const RATE = 48000

// A soft bell: a sine with a little of its octave, a quick attack (12 ms) and an exponential fall
// to 0.0001 at `length`, the oscillators stopping 50 ms after (tones.js note)
function note(out: Float32Array, at: number, freq: number, length: number, gain: number) {
  const start = Math.floor(at * RATE)
  const attack = 0.012
  const end = Math.min(out.length, Math.floor((at + length + 0.05) * RATE))
  for (let i = start; i < end; i++) {
    const t = i / RATE - at
    let env: number
    if (t < attack) env = (gain * t) / attack
    else if (t < length) env = gain * Math.pow(0.0001 / gain, (t - attack) / (length - attack))
    else env = 0.0001
    const phase = 2 * Math.PI * freq * t
    out[i] += env * (Math.sin(phase) + 0.18 * Math.sin(2 * phase))
  }
}

// A steady tone with soft edges: 80 ms in, 120 ms out (tones.js hum)
function hum(out: Float32Array, at: number, freqs: number[], length: number, gain: number) {
  const start = Math.floor(at * RATE)
  const end = Math.min(out.length, Math.floor((at + length) * RATE))
  for (let i = start; i < end; i++) {
    const t = i / RATE - at
    let env = gain
    if (t < 0.08) env = (gain * t) / 0.08
    else if (t > length - 0.12) env = gain * Math.max(0, (length - t) / 0.12)
    let sum = 0
    for (const freq of freqs) sum += Math.sin(2 * Math.PI * freq * t)
    out[i] += env * sum
  }
}

function pcm(samples: Float32Array): Uint8Array {
  const out = new Int16Array(samples.length)
  for (let i = 0; i < samples.length; i++) {
    const value = samples[i] < -1 ? -1 : samples[i] > 1 ? 1 : samples[i]
    out[i] = Math.round(value * 32767)
  }
  return new Uint8Array(out.buffer)
}

const cache = new Map<string, Uint8Array>()

function rendered(name: string, seconds: number, draw: (out: Float32Array) => void) {
  let bytes = cache.get(name)
  if (!bytes) {
    const out = new Float32Array(Math.round(seconds * RATE))
    draw(out)
    bytes = pcm(out)
    cache.set(name, bytes)
  }
  return bytes
}

let count = 0

function play(name: string, bytes: Uint8Array, loop: boolean, ring: boolean): () => void {
  if (!native) return () => {}
  const id = name + ':' + ++count
  try {
    native.playTone(id, bytes, loop, ring)
  } catch (err) {
    console.error('media: a tone', err)
    return () => {}
  }
  return () => native?.stopTone(id)
}

const RING = [659.25, 830.61, 987.77, 1318.51] // E5 G#5 B5 E6
const RING_PERIOD = 2.4 // s, one loop of the ringtone

function ringtoneBytes() {
  return rendered('ringtone', RING_PERIOD, (out) => {
    RING.forEach((freq, i) => note(out, 0.05 + i * 0.11, freq, 0.9, 0.11))
    RING.slice(1).forEach((freq, i) => note(out, 0.05 + 0.62 + i * 0.11, freq, 0.9, 0.08))
  })
}

let rings = 0
const ringEnded = new Map<string, () => void>()
let ringWired = false
function wireRing() {
  if (ringWired || !native) return
  ringWired = true
  // the native side's own end of a ring (timeoutMs), when JavaScript's timers were held back
  native.addListener('onRingEnded', ({ id }: { id: string }) => {
    const ended = ringEnded.get(id)
    ringEnded.delete(id)
    ended?.()
  })
}

export const tones = {
  // While your call waits for someone to join: a low two-tone hum every 3 s
  ringback(): () => void {
    const bytes = rendered('ringback', 3, (out) => hum(out, 0.05, [440, 480], 1.1, 0.05))
    return play('ringback', bytes, true, false)
  },
  // Someone is calling you: a rising four-note chime every 2.4 s
  ringtone(): () => void {
    return play('ringtone', ringtoneBytes(), true, true)
  },
  // A call ringing (0.0.3): the ringtone with a vibration on each loop, as far as the phone allows
  // (Android: Do Not Disturb and the ringer mode; iOS: Silent mode silences the sound), for at most
  // timeoutMs even while JavaScript is held back; ended() hears that end. A build without the
  // native ring plays the ringtone alone. The call area's ring (0.0.5) asks for no vibration here
  // and buzzes from JavaScript instead (call/lib/ringBuzz.ts), reading `does.why`
  ring({
    sound,
    vibrate,
    timeoutMs,
    ended
  }: {
    sound: boolean
    vibrate: boolean
    timeoutMs: number
    ended?: () => void
  }): { stop: () => void; does: RingDoes } {
    const nothing = {
      stop: () => {},
      does: { sound: false, vibrate: false, why: 'none' } as RingDoes
    }
    if (!native) return nothing
    // a ring with neither still asks the native side, which says what the phone lets it do (`why`:
    // Android's Do Not Disturb and ringer mode) and ends it by itself after timeoutMs
    if (!native.startRing) {
      if (!sound) return nothing
      return {
        stop: play('ringtone', ringtoneBytes(), true, true),
        does: { sound, vibrate: false, why: 'ring' }
      }
    }
    wireRing()
    const id = 'ring' + ++rings
    let does: RingDoes
    try {
      does = native.startRing(id, ringtoneBytes(), sound, vibrate, RING_PERIOD, timeoutMs)
    } catch (err) {
      console.error('media: the ring', err)
      return nothing
    }
    if (ended) ringEnded.set(id, ended)
    return {
      stop: () => {
        ringEnded.delete(id)
        native?.stopRing?.(id)
      },
      does
    }
  },
  // Someone joined (up) or left (down) the call you're in
  chime(kind: 'join' | 'leave'): void {
    const [first, second] = kind === 'join' ? [523.25, 783.99] : [783.99, 523.25] // C5 G5
    const bytes = rendered('chime-' + kind, 1.2, (out) => {
      note(out, 0.02, first, 0.5, 0.08)
      note(out, 0.14, second, 0.6, 0.08)
    })
    play('chime', bytes, false, false)
  },
  // A hand went up in your call: two quick bright bells
  handUp(): void {
    const bytes = rendered('hand', 1.2, (out) => {
      note(out, 0.02, 1046.5, 0.45, 0.09) // C6
      note(out, 0.12, 1318.51, 0.6, 0.09) // E6
    })
    play('hand', bytes, false, false)
  }
}
