const FLOOR_DB = -60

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

const ATTACK = 3
const HANGOVER = 15
const MARGIN = 12
const MIN_DB = -55
const MAX_FLOOR = -40
const QUIET_RISE = 0.02
const SPEECH_RISE = 0.0005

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

// a lost frame plays the last one heard back and forth from where it ended, fading out over the gap, not silence
function concealed(last, index, count) {
  const out = new Int16Array(last.length)
  const from = 1 - index / count
  const to = 1 - (index + 1) / count
  for (let i = 0; i < out.length; i++) {
    const at = index % 2 === 0 ? last.length - 1 - i : i
    out[i] = Math.round(last[at] * (from + ((to - from) * i) / out.length))
  }
  return out
}

module.exports = { levelOf, energyOf, createVad, waveformOf, concealed }
