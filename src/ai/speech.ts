export const RATE = 16000
export const MIN_VOICED_MS = 250
export const QUIET_DB = -48
const WINDOW = RATE / 10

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

export function isSpeech(voicedMs: number, pieces: Int16Array[]) {
  return voicedMs >= MIN_VOICED_MS && loudestDb(pieces) >= QUIET_DB
}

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

// left to detect, Whisper guesses per utterance and gets the short or quiet ones wrong
export function whisperLanguage(picked: unknown, appLanguage: string) {
  if (typeof picked === 'string' && LANGUAGES.some((item) => item.id === picked)) return picked
  const base = String(appLanguage || '').split('-')[0]
  return LANGUAGES.some((item) => item.id === base) ? base : 'auto'
}
