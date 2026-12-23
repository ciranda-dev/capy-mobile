const MB = 1e6

export const VOICE = {
  id: 'TTS_MULTILINGUAL_SUPERTONIC3_Q8_0',
  name: 'Supertonic 3',
  size: 126745792,
  // between the 86 MB peak measured on a Mac and QVAC's 614 MB projection
  floor: 300 * MB,
  license: 'BigScience Open RAIL-M License'
}

export const SPEEDS = [0.75, 1, 1.25, 1.5, 2]
export const VOICES = ['F1', 'F2', 'F3', 'F4', 'F5', 'M1', 'M2', 'M3', 'M4', 'M5']
export const VOICE_LANGUAGES = ['en', 'pt', 'es', 'ar']

export function speedOf(value: unknown) {
  return typeof value === 'number' && SPEEDS.includes(value) ? value : 1
}

export function nextSpeed(value: unknown) {
  return SPEEDS[(SPEEDS.indexOf(speedOf(value)) + 1) % SPEEDS.length]
}

export function voicesOf(value: unknown): Record<string, string> {
  const stored: Record<string, unknown> =
    value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const out: Record<string, string> = {}
  for (const code of VOICE_LANGUAGES) {
    const id = stored[code]
    out[code] = typeof id === 'string' && VOICES.includes(id) ? id : VOICES[0]
  }
  return out
}

export function voiceFits(budget: number | null): 'fits' | 'heavy' | 'unknown' {
  if (budget === null) return 'unknown'
  return VOICE.floor > budget ? 'heavy' : 'fits'
}

export function wavOf(pcm: Uint8Array, rate: number) {
  const out = new Uint8Array(44 + pcm.byteLength)
  const view = new DataView(out.buffer)
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) out[at + i] = value.charCodeAt(i)
  }
  text(0, 'RIFF')
  view.setUint32(4, 36 + pcm.byteLength, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, pcm.byteLength, true)
  out.set(pcm, 44)
  return out
}
