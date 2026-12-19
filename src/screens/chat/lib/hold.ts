export const HOLD_MS = 300
export const SLIDE_CANCEL = 110
export const MIN_HELD_MS = 1000
export const MAX_MS = 120_000
export const NEAR_MS = 30_000

export function slidAway(dx: number, rtl: boolean) {
  return dx * (rtl ? -1 : 1) < -SLIDE_CANCEL
}

export function timeLeft(elapsed: number): number | null {
  const left = MAX_MS - elapsed
  return left <= NEAR_MS ? Math.max(0, left) : null
}

export function atLimit(elapsed: number) {
  return elapsed >= MAX_MS
}

export type HoldPhase = 'opening' | 'recording' | 'stopping'

export function onLetGo({
  phase,
  cancel,
  elapsed
}: {
  phase: HoldPhase
  cancel: boolean
  elapsed: number
}): 'discard' | 'panel' | 'short' | 'review' | 'none' {
  if (phase === 'stopping') return 'none'
  if (cancel) return 'discard'
  if (phase === 'opening') return 'panel'
  if (elapsed < MIN_HELD_MS) return 'short'
  return 'review'
}
