// What Whisper is given in a call (0.0.3, item 14): the language it's told (below), and whether an
// utterance is worth giving it at all. The voice detector only hears that a sound is louder than
// the room, so a breath, a knock or a word from across the room reaches the transcriber as an
// utterance; given a clip that short or that quiet Whisper writes words nobody said, in whatever
// language it guesses. Such a clip gets no words (and, as one Whisper hears nothing in, no line).
// Plain logic, no imports (test/speech.test.ts).

export const RATE = 16000 // Whisper's samples a second
export const MIN_VOICED_MS = 250 // talking shorter than this is no word (Silero's shortest speech)
export const QUIET_DB = -48 // dBFS: an utterance whose loudest tenth of a second is under this
const WINDOW = RATE / 10 // samples: a tenth of a second

// The loudness of the loudest tenth of a second of 16 kHz s16le pieces, in dBFS (-Infinity when
// silent or empty)
export function loudestDb(pieces: Int16Array[]) {
  let loudest = 0
  let sum = 0
  let count = 0
  for (const piece of pieces) {
    for (let i = 0; i < piece.length; i++) {
      const sample = piece[i] / 32768
      sum += sample * sample
      if (++count === WINDOW) {
        loudest = Math.max(loudest, sum / count)
        sum = 0
        count = 0
      }
    }
  }
  if (count > 0) loudest = Math.max(loudest, sum / count)
  return loudest > 0 ? 10 * Math.log10(loudest) : -Infinity
}

// Whether Whisper should hear it: talking long enough, and loud enough somewhere
export function isSpeech(voicedMs: number, pieces: Int16Array[]) {
  return voicedMs >= MIN_VOICED_MS && loudestDb(pieces) >= QUIET_DB
}

// Whisper's languages a phone offers, the desktop's (renderer/js/ai.js LANGUAGES): picking yours
// is more accurate than detecting it. 'auto' detects (its label is t()'d where it is shown)
export const LANGUAGES = [
  { id: 'auto', label: 'Detect automatically' },
  { id: 'en', label: 'English' },
  { id: 'pt', label: 'Português' },
  { id: 'es', label: 'Español' },
  { id: 'fr', label: 'Français' },
  { id: 'de', label: 'Deutsch' },
  { id: 'it', label: 'Italiano' },
  { id: 'nl', label: 'Nederlands' },
  { id: 'pl', label: 'Polski' },
  { id: 'ru', label: 'Русский' },
  { id: 'uk', label: 'Українська' },
  { id: 'tr', label: 'Türkçe' },
  { id: 'ja', label: '日本語' },
  { id: 'zh', label: '中文' },
  { id: 'ko', label: '한국어' },
  { id: 'hi', label: 'हिन्दी' },
  { id: 'ar', label: 'العربية' }
]

// The language Whisper is told: the one picked ('auto' only when someone picks detecting it), else
// the app's language (pt-BR → pt). Left to detect it, Whisper guesses for each utterance and gets
// the short or quiet ones wrong: a Portuguese speaker's call had lines in Italian and in Arabic
// script
export function whisperLanguage(picked: unknown, appLanguage: string) {
  if (typeof picked === 'string' && LANGUAGES.some((item) => item.id === picked)) return picked
  const base = String(appLanguage || '').split('-')[0]
  return LANGUAGES.some((item) => item.id === base) ? base : 'auto'
}
