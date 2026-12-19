// How big each remote picture is shown: every mounted VideoView says its size in pixels, and the
// codec worklet scales that stream's frames to the largest one (a tile gets a tile's worth, the
// stage a stage's), so no more bytes cross to the native views than the screen draws.
const sizes = new Map<string, Map<number, { width: number; height: number }>>()
const listeners = new Set<() => void>()

export function setWant(
  stream: string,
  id: number,
  size: { width: number; height: number } | null
) {
  let views = sizes.get(stream)
  if (!size) {
    views?.delete(id)
    if (views && views.size === 0) sizes.delete(stream)
    return
  }
  if (!views) {
    views = new Map()
    sizes.set(stream, views)
  }
  views.set(id, size)
  for (const fn of listeners) fn()
}

export function wantOf(stream: string): { width: number; height: number } | null {
  const views = sizes.get(stream)
  if (!views || views.size === 0) return null
  let width = 0
  let height = 0
  for (const size of views.values()) {
    width = Math.max(width, size.width)
    height = Math.max(height, size.height)
  }
  return { width: Math.round(width), height: Math.round(height) }
}

export function onWants(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
