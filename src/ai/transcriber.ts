// Your voice as text in a call: the desktop's renderer/js/media/transcriber.js, the same rules on a
// phone. "Each participant processes their own audio", so the transcript is labelled by speaker
// without guessing who spoke. Every utterance your voice detector finds is cut from the same 20 ms
// pieces the call sends, resampled to Whisper's 16 kHz (pcm.ts, as each piece comes) and
// transcribed on this phone by the AI worklet. Utterances are transcribed one at a time, in order;
// one longer than MAX_MS is cut, Whisper hears 30 s at most. Pauses shorter than JOIN_MS don't end
// one: Whisper gets words wrong, or drops them, in pieces under a second. With transcription off
// the utterance still counts, as timing only, for insights.
//
// One difference from the desktop, named: while transcription is off the pieces aren't resampled
// or kept (a null stands for each, so the counts the rules use stay the same), which spares the
// phone the work; what is sent is the same.
import { Decimator, join } from './pcm'
import { isSpeech } from './speech'

const FRAME_MS = 20
const PREROLL = 15 // pieces kept before the detector says "talking": its 60 ms attack and a breath
const TAIL = 10 // pieces of the detector's 300 ms hangover dropped at the end (100 ms kept)
const MIN_MS = 300 // shorter than this is a cough or a click, not an utterance
const MAX_MS = 25000
const JOIN_MS = 700 // a pause this short between two bits of talking keeps them one utterance

export type Segment = { startMs: number; endMs: number; text: string; lang: string }

type Piece = Int16Array | null // 20 ms at 16 kHz, or null while transcription is off
type Utterance = {
  startMs: number
  talkMs: number // when the detector first said "talking" (startMs is before it: the pre-roll)
  frames: Piece[]
  off: null | { at: number; frame: number; timer: ReturnType<typeof setTimeout> }
}

export type Transcriber = {
  frame(samples: Float32Array): void
  talking(on: boolean): void
  stop(): Promise<void>
}

// clock() is ms since the call began; transcribing() says whether to make text; transcribe(pcm)
// turns 16 kHz s16le into { text, language } (rejecting err.noModel when no model is here);
// onSegment gets { startMs, endMs, text, lang } for each utterance, in order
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

  // The 48 kHz piece as 16 kHz, or null while there are to be no words
  function pieceOf(samples: Float32Array): Piece {
    if (!transcribing()) {
      resampling = false
      return null
    }
    if (!resampling) decimator.reset() // a fresh start: no sound from before the gap in it
    resampling = true
    return decimator.push(samples)
  }

  function frame(samples: Float32Array) {
    if (stopped) return
    const piece = pieceOf(samples)
    if (utterance) {
      utterance.frames.push(piece)
      if (!utterance.off && utterance.frames.length * FRAME_MS >= MAX_MS) {
        finish(clock(), 0) // a long one: what's here goes now, the rest follows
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
      clearTimeout(utterance.off.timer) // a short pause: the same utterance goes on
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
      // Ended, unless talking starts again within JOIN_MS. A timer, not counted pieces: muting
      // stops the pieces
      utterance.off = {
        at: clock(),
        frame: utterance.frames.length,
        timer: setTimeout(endAtPause, JOIN_MS)
      }
    }
  }

  // The pause lasted: the utterance ends where talking stopped, without the detector's hangover
  // or what came after it
  function endAtPause() {
    if (!utterance?.off) return
    const { at, frame: last } = utterance.off
    utterance.frames.length = Math.min(utterance.frames.length, last)
    finish(at - TAIL * FRAME_MS, TAIL)
  }

  // Ends the utterance at endMs, leaving out its last `drop` pieces (the hangover's silence)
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
      // too short or too quiet to be words: Whisper would make some up (speech.ts), so it goes as
      // a clip Whisper heard nothing in goes
      if (!isSpeech(voicedMs, pieces)) return
      // No model on this phone: no words, but the timing still counts for the insights (10.20)
      const result = await transcribe(join(pieces)).catch((err) => {
        if (!err?.noModel) console.error('transcription:', err?.message)
        return null
      })
      if (result) {
        text = (result.text || '').trim()
        lang = result.language || ''
        if (!text) return // Whisper heard no words: noise, not speech
      }
    }
    onSegment({ startMs: Math.round(startMs), endMs: Math.round(endMs), text, lang })
  }

  return {
    frame,
    talking,
    // The call ended, or the mic went off: what's being said is finished, not lost
    stop() {
      if (utterance?.off) endAtPause()
      else if (utterance) finish(clock(), 0)
      stopped = true
      return queue
    }
  }
}
