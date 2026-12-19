// How loud a piece of audio is, and whether someone talks: the desktop's renderer/js/media/mic.js
// levelOf and vad.js, the same numbers, so a phone lights a tile and counts talking time as a
// computer does (talk.js in the worker counts on the 300 ms hangover). Samples are s16 here
// (what the phone's microphone gives); the arithmetic is on the same -1..1 scale.
const FLOOR_DB = -60

// 0 (silence) to 1, RMS in dB from FLOOR_DB to 0
function levelOf(pcm, from = 0, to = pcm.length) {
  let sum = 0
  for (let i = from; i < to; i++) {
    const sample = pcm[i] / 32768
    sum += sample * sample
  }
  const count = Math.max(1, to - from)
  const db = 20 * Math.log10(Math.sqrt(sum / count) || 1e-8)
  return Math.min(1, Math.max(0, (db - FLOOR_DB) / -FLOOR_DB))
}

function energyOf(pcm) {
  let sum = 0
  for (let i = 0; i < pcm.length; i++) {
    const sample = pcm[i] / 32768
    sum += sample * sample
  }
  return sum
}

const ATTACK = 3 // pieces: 60 ms
const HANGOVER = 15 // pieces: 300 ms
const MARGIN = 12
const MIN_DB = -55
const MAX_FLOOR = -40
const QUIET_RISE = 0.02
const SPEECH_RISE = 0.0005

// createVad(onChange) → { push(pcm), reset() }, vad.js exactly
function createVad(onChange) {
  let floor = -70
  let run = 0
  let quiet = 0
  let talking = false
  return {
    push(pcm) {
      const db = 10 * Math.log10(energyOf(pcm) / pcm.length || 1e-10)
      const speech = db > Math.max(floor + MARGIN, MIN_DB)
      if (db < floor) floor = db
      else floor = Math.min(MAX_FLOOR, floor + (db - floor) * (speech ? SPEECH_RISE : QUIET_RISE))
      run = speech ? run + 1 : 0
      quiet = speech ? 0 : quiet + 1
      if (!talking && run >= ATTACK) {
        talking = true
        onChange(true)
      } else if (talking && quiet >= HANGOVER) {
        talking = false
        onChange(false)
      }
    },
    reset() {
      run = 0
      quiet = 0
      if (!talking) return
      talking = false
      onChange(false)
    },
    get talking() {
      return talking
    }
  }
}

// The 48 bars of a voice message from each 20 ms frame's energy (renderer/js/views/chat/voice.js
// metaOf: each slice's loudness as the meter measures it, the loudest at 100, at least 4)
function waveformOf(energies, bars = 48, frame = 960) {
  const levels = []
  const total = energies.length
  for (let i = 0; i < bars; i++) {
    const from = Math.floor((i * total) / bars)
    const to = Math.max(from + 1, Math.floor(((i + 1) * total) / bars))
    let sum = 0
    let count = 0
    for (let n = from; n < to && n < total; n++) {
      sum += energies[n]
      count += frame
    }
    const db = 20 * Math.log10(Math.sqrt(sum / Math.max(1, count)) || 1e-8)
    levels.push(Math.min(1, Math.max(0, (db - FLOOR_DB) / -FLOOR_DB)))
  }
  const peak = Math.max(...levels, 0.05)
  return levels.map((level) => Math.max(4, Math.min(100, Math.round((level / peak) * 100))))
}

module.exports = { levelOf, energyOf, createVad, waveformOf }
