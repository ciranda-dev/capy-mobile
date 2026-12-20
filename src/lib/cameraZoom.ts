// expo-camera's zoom runs from 0 to 1 of the lens's range, a power of it on iOS and a share of it on Android
export const ZOOM_STEP = 0.1
const PER_DOUBLING = 0.2

// past about 10x on iOS the picture is only noise
export function zoomMax(os: string) {
  return os === 'ios' ? 0.5 : 1
}

const clamp = (zoom: number, max: number) =>
  Math.round(Math.min(max, Math.max(0, zoom)) * 1000) / 1000

export function stepZoom(zoom: number, step: number, max: number) {
  return clamp(zoom + step, max)
}

export function pinchZoom(start: number, ratio: number, max: number) {
  if (!(ratio > 0) || !Number.isFinite(ratio)) return start
  return clamp(start + Math.log2(ratio) * PER_DOUBLING, max)
}
