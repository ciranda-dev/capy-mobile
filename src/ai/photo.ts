export const MAX_INSTRUCTION = 200
export const PHOTO_MODEL = 'FLUX_2_KLEIN_4B_Q4_0'

export type Style = { label: string; say: string }

// the model reads English best, so a style sends its English words whatever the language
export const STYLES: Style[] = [
  { label: 'Cartoon', say: 'make it a colourful 3D animated cartoon' },
  { label: 'Anime', say: 'make it an anime drawing' },
  { label: 'Watercolour', say: 'make it a soft watercolour painting' },
  { label: 'Pixel art', say: 'make it pixel art' }
]

export type PhotoFit = {
  verdict: 'checking' | 'fits' | 'too-large' | 'unavailable' | 'unknown'
  need: number | null
  free: number | null
  size: number | null
  cached: boolean
}

export const CHECKING: PhotoFit = {
  verdict: 'checking',
  need: null,
  free: null,
  size: null,
  cached: false
}

export type Download = { percentage: number; downloaded: number; total: number; waiting: boolean }

export function fitOf(frame: any): PhotoFit {
  const bytes = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null
  const verdict = ['fits', 'too-large', 'unavailable'].includes(frame?.verdict)
    ? frame.verdict
    : 'unknown'
  return {
    verdict,
    need: bytes(frame?.need),
    free: bytes(frame?.free),
    size: bytes(frame?.size) || null,
    cached: frame?.cached === true
  }
}

export function sayOf(typed: string, style: Style | null, shown: string) {
  return style && typed === shown ? style.say : typed.trim()
}

export function nextDownload(before: Download | null, frame: any, size: number | null) {
  if (frame?.t !== 'progress') {
    const last = before ?? { percentage: 0, downloaded: 0, total: size || 0, waiting: false }
    return { ...last, waiting: frame?.t === 'waiting' }
  }
  if (Number(frame.percentage) >= 100) return null
  return {
    percentage: Number(frame.percentage) || 0,
    downloaded: Number(frame.downloaded) || 0,
    total: Number(frame.total) || size || 0,
    waiting: false
  }
}
