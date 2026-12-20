// expo-camera's zoom runs from 0 to 1 of the lens's range, a power of it on iOS and a share of it on Android
export const ZOOM_STEP = 0.1
const PER_DOUBLING = 0.2

export type Lens = { max: number; floor: number }

// past about 10x on iOS the picture is only noise; Android stays at 1x until zoom times its top ratio (often 8x) passes 1
export function lensOf(os: string): Lens {
  return os === 'ios' ? { max: 0.5, floor: 0 } : { max: 1, floor: 0.2 }
}

const clamp = (zoom: number, max: number) =>
  Math.round(Math.min(max, Math.max(0, zoom)) * 1000) / 1000

export function stepZoom(zoom: number, step: number, { max, floor }: Lens) {
  const next = clamp(zoom + step, max)
  if (step > 0) return Math.max(next, floor)
  return next < floor ? 0 : next
}

export function pinchZoom(start: number, ratio: number, { max }: Lens) {
  if (!(ratio > 0) || !Number.isFinite(ratio)) return start
  return clamp(start + Math.log2(ratio) * PER_DOUBLING, max)
}

export function zoomPercent(zoom: number, { max }: Lens) {
  return Math.round((zoom / max) * 100)
}
