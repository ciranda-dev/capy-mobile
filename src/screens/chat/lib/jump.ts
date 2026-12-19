// Jumping to a message (a reply's quote, a pin, a search result) and to the newest, as chat apps do
// it: the list moves with the system's own scroll and the message settles in the middle; a message
// far away isn't flown to through the history: the list dips out for a moment, waits 0.6 of a
// screen short of it and glides the last stretch in; the message glows and the glow fades; and a
// message that must be loaded first shows a quiet spinner in the Jump to latest button. The rules
// here are plain (test/jump.test.ts); parts/jumper.ts runs them on the list.
// The inverted list's index 0 is the newest row, at the bottom, and content offset 0 shows it: an
// older row has a higher index and a higher y.

export const EASE = [0.2, 0.7, 0.2, 1] as const // the desktop's --ease, for the reveal and the glow
export const NEAR = 1.5 // screens of rows: nearer than this (and measured) the list glides straight there
export const MIN_ROWS = 4 // rows per screen, at least, when few rows show (tall cards, photos)
export const PARK = 0.6 // of the list's height: where a far jump waits before its last stretch

export const TIMES = {
  dip: 90, // the list dips out (ease-in quad)
  reveal: 180, // and comes back, the same frame as the last glide starts (EASE)
  round: 60, // between looks for a far row while the list is out (rows render in 50 ms batches)
  dark: 1500, // the most the list stays out looking for one; then it comes back where it is
  landed: 400, // a glide counts as landed after this if no momentum end came
  calmOut: 120, // Reduce motion: no glide, a cut softened by the cover
  calmIn: 160,
  back: 120 // a finger on the list mid-jump: the list comes back at once
}

// The glow on the message jumped to: in, hold, out (EASE); with Reduce motion on at once, held, out
export const GLOW = { in: 120, hold: 480, out: 1000, calmHold: 1400, calmOut: 200, linger: 100 }

// The Jump to latest button's slot: a spinner after 300 ms of looking, shown 500 ms at least
export const SLOT = { delay: 300, appear: 120, least: 500, cross: 160, fade: 160 }

export type Plan = 'still' | 'glide' | 'far' | 'cut'
export type Direction = 'up' | 'down'
export type Cell = { index: number; y: number; h: number } // a mounted row's layout in the content

// Rows per screen: those showing at least 10 %
export function rowsPerScreen(viewable: number[]) {
  return Math.max(MIN_ROWS, viewable.length)
}

// How many rows from what shows to the target
export function gapOf(target: number, viewable: number[]) {
  if (viewable.length === 0) return Infinity
  let gap = Infinity
  for (const index of viewable) gap = Math.min(gap, Math.abs(target - index))
  return gap
}

// What a jump to the row at `target` does: nothing but the glow when it shows whole; a cut under the
// cover with Reduce motion; the system's glide when it is measured and within 1.5 screens of rows;
// else the far way (dip, wait short of it, glide in)
export function planJump({
  target,
  viewable,
  fully,
  measured,
  calm
}: {
  target: number
  viewable: number[] // indexes showing at least 10 %
  fully: number[] // indexes showing whole
  measured: boolean // its row is mounted and laid out
  calm: boolean // Reduce motion
}): Plan {
  if (fully.includes(target)) return 'still'
  if (calm) return 'cut'
  if (measured && gapOf(target, viewable) <= NEAR * rowsPerScreen(viewable)) return 'glide'
  return 'far'
}

// Jump to latest: a glide when the newest is within 1.5 screens of rows, else the far way; with
// Reduce motion always a cut
export function planLatest({ viewable, calm }: { viewable: number[]; calm: boolean }): Plan {
  if (calm) return 'cut'
  return gapOf(0, viewable) <= NEAR * rowsPerScreen(viewable) ? 'glide' : 'far'
}

// Up to an older row (above what shows), down to a newer one
export function directionOf(target: number, viewable: number[]): Direction {
  if (viewable.length === 0) return 'up'
  return target < Math.min(...viewable) ? 'down' : 'up'
}

// The offsets the list can rest at: 0 (the newest) to the content's end
export function clampOffset(offset: number, height: number, content: number) {
  return Math.min(Math.max(0, offset), Math.max(0, content - height))
}

// The offset that puts a row's middle in the middle of the list, as far as the ends allow
export function centreOf(cell: { y: number; h: number }, height: number, content: number) {
  return clampOffset(cell.y + cell.h / 2 - height / 2, height, content)
}

// Where a far jump waits: 0.6 of the list's height short of the row's centred offset, on the side
// it comes from (going up the older row sits just off the top edge, going down just off the bottom
// one), so the last glide carries on the way the list was going; `centred` waits on the row itself
// (Reduce motion, a room opened at a message)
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

// Where Jump to latest waits before gliding to the newest
export function latestPark(height: number, content: number) {
  return clampOffset(PARK * height, height, content)
}

// Where a row that isn't mounted probably is, from the rows that are: between the nearest ones on
// each side, else on from the nearest at their average pitch (a row and the gap after it)
export function estimateY(target: number, cells: Cell[], fallback = 60) {
  let below: Cell | null = null // the nearest newer row (a lower index)
  let above: Cell | null = null // the nearest older one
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

// Do the rows laid out cover the content from `from` to `to` (gaps up to `slack`, the list's own
// spacing, allowed)? The list only comes back from a far jump over rows already drawn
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

// Has the glide put the row where it should be? Off by more than a few rows' worth (the list's
// layout moved under it while it went) it takes one more short glide
export function landedOff(
  cell: { y: number; h: number },
  offset: number,
  height: number,
  content: number
) {
  return Math.abs(centreOf(cell, height, content) - offset) > Math.max(24, 0.15 * height)
}

// The glow's steps from its start value: the opacity it goes to, and over how long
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

// How long the glow's overlays stay mounted
export function glowTotal(calm: boolean) {
  return glowSteps(calm).steps.reduce((sum, step) => sum + step.ms, 0) + GLOW.linger
}

// How long a spinner shown at `shownAt` must stay before it may go
export function spinnerWait(shownAt: number, now: number) {
  return Math.max(0, SLOT.least - (now - shownAt))
}
