export const EASE = [0.2, 0.7, 0.2, 1] as const
export const NEAR = 1.5
export const MIN_ROWS = 4
export const PARK = 0.6

export const TIMES = {
  dip: 90,
  reveal: 180,
  round: 60,
  dark: 1500,
  landed: 400,
  calmOut: 120,
  calmIn: 160,
  back: 120
}

export const GLOW = { in: 120, hold: 480, out: 1000, calmHold: 1400, calmOut: 200, linger: 100 }

export const SLOT = { delay: 300, appear: 120, least: 500, cross: 160, fade: 160 }

export type Plan = 'still' | 'glide' | 'far' | 'cut'
export type Direction = 'up' | 'down'
export type Cell = { index: number; y: number; h: number }

export function rowsPerScreen(viewable: number[]) {
  return Math.max(MIN_ROWS, viewable.length)
}

export function gapOf(target: number, viewable: number[]) {
  if (viewable.length === 0) return Infinity
  let gap = Infinity
  for (const index of viewable) gap = Math.min(gap, Math.abs(target - index))
  return gap
}

export function planJump({
  target,
  viewable,
  fully,
  measured,
  calm
}: {
  target: number
  viewable: number[]
  fully: number[]
  measured: boolean
  calm: boolean
}): Plan {
  if (fully.includes(target)) return 'still'
  if (calm) return 'cut'
  if (measured && gapOf(target, viewable) <= NEAR * rowsPerScreen(viewable)) return 'glide'
  return 'far'
}

export function planLatest({ viewable, calm }: { viewable: number[]; calm: boolean }): Plan {
  if (calm) return 'cut'
  return gapOf(0, viewable) <= NEAR * rowsPerScreen(viewable) ? 'glide' : 'far'
}

export function directionOf(target: number, viewable: number[]): Direction {
  if (viewable.length === 0) return 'up'
  return target < Math.min(...viewable) ? 'down' : 'up'
}

export function clampOffset(offset: number, height: number, content: number) {
  return Math.min(Math.max(0, offset), Math.max(0, content - height))
}

export function centreOf(cell: { y: number; h: number }, height: number, content: number) {
  return clampOffset(cell.y + cell.h / 2 - height / 2, height, content)
}

export function parkOf(
  cell: { y: number; h: number },
  height: number,
  content: number,
  direction: Direction,
  centred = false
) {
  const centre = cell.y + cell.h / 2 - height / 2
  if (centred) return clampOffset(centre, height, content)
  return clampOffset(centre + (direction === 'up' ? -1 : 1) * PARK * height, height, content)
}

export function latestPark(height: number, content: number) {
  return clampOffset(PARK * height, height, content)
}

export function estimateY(target: number, cells: Cell[], fallback = 60) {
  let below: Cell | null = null
  let above: Cell | null = null
  let low: Cell | null = null
  let high: Cell | null = null
  for (const cell of cells) {
    if (cell.index === target) return cell.y
    if (cell.index < target && (!below || cell.index > below.index)) below = cell
    if (cell.index > target && (!above || cell.index < above.index)) above = cell
    if (!low || cell.index < low.index) low = cell
    if (!high || cell.index > high.index) high = cell
  }
  const pitch =
    low && high && high.index > low.index
      ? (high.y + high.h - low.y) / (high.index - low.index + 1)
      : low
        ? low.h || fallback
        : fallback
  if (below && above) {
    return below.y + ((target - below.index) * (above.y - below.y)) / (above.index - below.index)
  }
  if (below) return below.y + (target - below.index) * pitch
  if (above) return Math.max(0, above.y - (above.index - target) * pitch)
  return target * pitch
}

export function filled(cells: { y: number; h: number }[], from: number, to: number, slack = 24) {
  if (to - from <= slack) return true
  let reach = from
  for (const cell of [...cells].sort((a, b) => a.y - b.y)) {
    if (cell.y + cell.h <= reach) continue
    if (cell.y > reach + slack) return false
    reach = cell.y + cell.h
    if (reach >= to - slack) return true
  }
  return reach >= to - slack
}

export function landedOff(
  cell: { y: number; h: number },
  offset: number,
  height: number,
  content: number
) {
  return Math.abs(centreOf(cell, height, content) - offset) > Math.max(24, 0.15 * height)
}

export function glowSteps(calm: boolean) {
  return calm
    ? {
        from: 1,
        steps: [
          { to: 1, ms: GLOW.calmHold },
          { to: 0, ms: GLOW.calmOut }
        ]
      }
    : {
        from: 0,
        steps: [
          { to: 1, ms: GLOW.in },
          { to: 1, ms: GLOW.hold },
          { to: 0, ms: GLOW.out }
        ]
      }
}

export function glowTotal(calm: boolean) {
  return glowSteps(calm).steps.reduce((sum, step) => sum + step.ms, 0) + GLOW.linger
}

export function spinnerWait(shownAt: number, now: number) {
  return Math.max(0, SLOT.least - (now - shownAt))
}
