import { Decimator, join } from './pcm'
import { isSpeech } from './speech'

const FRAME_MS = 20
const PREROLL = 15
const TAIL = 10
const MIN_MS = 300
const MAX_MS = 25000
const JOIN_MS = 700

export type Segment = { startMs: number; endMs: number; text: string; lang: string }

type Piece = Int16Array | null
type Utterance = {
  startMs: number
  talkMs: number
  frames: Piece[]
  off: null | { at: number; frame: number; timer: ReturnType<typeof setTimeout> }
}

export type Transcriber = {
  frame(samples: Float32Array): void
  talking(on: boolean): void
  stop(): Promise<void>
}

export function createTranscriber({
  clock,
  transcribing,
  transcribe,
  onSegment
}: {
  clock: () => number
  transcribing: () => boolean
  transcribe: (pcm: Int16Array) => Promise<{ text: string; language?: string }>
  onSegment: (segment: Segment) => void
}): Transcriber {
  const preroll: Piece[] = []
  const decimator = new Decimator()
  let resampling = false
  let utterance: Utterance | null = null
  let queue: Promise<void> = Promise.resolve()
  let stopped = false

  function pieceOf(samples: Float32Array): Piece {
    if (!transcribing()) {
      resampling = false
      return null
    }
    if (!resampling) decimator.reset()
    resampling = true
    return decimator.push(samples)
  }

  function frame(samples: Float32Array) {
    if (stopped) return
    const piece = pieceOf(samples)
    if (utterance) {
      utterance.frames.push(piece)
      if (!utterance.off && utterance.frames.length * FRAME_MS >= MAX_MS) {
        finish(clock(), 0)
        utterance = { startMs: clock(), talkMs: clock(), frames: [], off: null }
      }
      return
    }
    preroll.push(piece)
    if (preroll.length > PREROLL) preroll.shift()
  }

  function talking(on: boolean) {
    if (stopped) return
    if (on && utterance?.off) {
      clearTimeout(utterance.off.timer)
      utterance.off = null
    } else if (on && !utterance) {
      const frames = preroll.splice(0)
      utterance = {
        startMs: clock() - frames.length * FRAME_MS,
        talkMs: clock(),
        frames,
        off: null
      }
    } else if (!on && utterance && !utterance.off) {
      // a timer, not counted pieces: muting stops the pieces
      utterance.off = {
        at: clock(),
        frame: utterance.frames.length,
        timer: setTimeout(endAtPause, JOIN_MS)
      }
    }
  }

  function endAtPause() {
    if (!utterance?.off) return
    const { at, frame: last } = utterance.off
    utterance.frames.length = Math.min(utterance.frames.length, last)
    finish(at - TAIL * FRAME_MS, TAIL)
  }

  function finish(endMs: number, drop: number) {
    if (!utterance) return
    const { startMs, talkMs, frames, off } = utterance
    if (off) clearTimeout(off.timer)
    utterance = null
    const kept = frames.slice(0, Math.max(0, frames.length - drop))
    const end = Math.max(startMs, endMs)
    if (end - startMs < MIN_MS || kept.length === 0) return
    const voiced = end - talkMs
    queue = queue
      .then(() => send(startMs, end, kept, voiced))
      .catch((err) => {
        console.error('transcription:', err?.message)
      })
  }

  async function send(startMs: number, endMs: number, frames: Piece[], voicedMs: number) {
    let text = ''
    let lang = ''
    const pieces = frames.filter((piece): piece is Int16Array => piece !== null)
    if (transcribing() && pieces.length > 0) {
      if (!isSpeech(voicedMs, pieces)) return
      const result = await transcribe(join(pieces)).catch((err) => {
        if (!err?.noModel) console.error('transcription:', err?.message)
        return null
      })
      if (result) {
        text = (result.text || '').trim()
        lang = result.language || ''
        if (!text) return
      }
    }
    onSegment({ startMs: Math.round(startMs), endMs: Math.round(endMs), text, lang })
  }

  return {
    frame,
    talking,
    stop() {
      if (utterance?.off) endAtPause()
      else if (utterance) finish(clock(), 0)
      stopped = true
      return queue
    }
  }
}
