// Jumping to a message and to the newest (src/screens/chat/lib/jump.ts, run by parts/jumper.ts): a
// row on screen only glows, a near one gets the system's glide, a far one waits 0.6 of a screen
// short of it on the side the list comes from and glides the last stretch in, Reduce motion cuts;
// a row not mounted is looked for where the mounted ones say it is, and the list comes back only
// over rows already drawn. Run with `npm run test:unit`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  GLOW,
  MIN_ROWS,
  PARK,
  SLOT,
  centreOf,
  clampOffset,
  directionOf,
  estimateY,
  filled,
  gapOf,
  glowSteps,
  glowTotal,
  landedOff,
  latestPark,
  parkOf,
  planJump,
  planLatest,
  rowsPerScreen,
  spinnerWait
} from '../src/screens/chat/lib/jump.ts'

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i)

test('rows per screen: those showing, never fewer than MIN_ROWS', () => {
  assert.equal(rowsPerScreen(range(0, 9)), 10)
  assert.equal(rowsPerScreen([3, 4]), MIN_ROWS)
  assert.equal(rowsPerScreen([]), MIN_ROWS)
})

test('the gap is counted from the nearest row showing', () => {
  assert.equal(gapOf(20, range(0, 9)), 11)
  assert.equal(gapOf(5, range(0, 9)), 0)
  assert.equal(gapOf(2, range(10, 19)), 8)
  assert.equal(gapOf(2, []), Infinity)
})

test('a row showing whole only glows, with or without Reduce motion', () => {
  const at = { target: 4, viewable: range(0, 9), fully: range(1, 8), measured: true }
  assert.equal(planJump({ ...at, calm: false }), 'still')
  assert.equal(planJump({ ...at, calm: true }), 'still')
})

test('a measured row within 1.5 screens of rows glides straight there', () => {
  const viewable = range(0, 9) // 10 rows a screen: 15 rows is the line
  assert.equal(
    planJump({ target: 9, viewable, fully: range(0, 8), measured: true, calm: false }),
    'glide'
  )
  assert.equal(planJump({ target: 24, viewable, fully: [], measured: true, calm: false }), 'glide')
  assert.equal(planJump({ target: 25, viewable, fully: [], measured: true, calm: false }), 'far')
  // not mounted: it goes the far way, however near the index says it is
  assert.equal(planJump({ target: 12, viewable, fully: [], measured: false, calm: false }), 'far')
  // going down (a pin after scrolling far up) the same
  const up = range(80, 89)
  assert.equal(
    planJump({ target: 70, viewable: up, fully: [], measured: true, calm: false }),
    'glide'
  )
  assert.equal(
    planJump({ target: 40, viewable: up, fully: [], measured: true, calm: false }),
    'far'
  )
})

test('Reduce motion: anything that has to move the list is a cut', () => {
  const viewable = range(0, 9)
  assert.equal(planJump({ target: 12, viewable, fully: [], measured: true, calm: true }), 'cut')
  assert.equal(planJump({ target: 120, viewable, fully: [], measured: false, calm: true }), 'cut')
})

test('Jump to latest glides when the newest is near, else the far way, and cuts when calm', () => {
  assert.equal(planLatest({ viewable: range(8, 17), calm: false }), 'glide')
  assert.equal(planLatest({ viewable: range(15, 24), calm: false }), 'glide')
  assert.equal(planLatest({ viewable: range(16, 25), calm: false }), 'far')
  assert.equal(planLatest({ viewable: range(8, 17), calm: true }), 'cut')
})

test('up is to an older row, above what shows; down to a newer one', () => {
  assert.equal(directionOf(40, range(0, 9)), 'up')
  assert.equal(directionOf(3, range(20, 29)), 'down')
  assert.equal(directionOf(5, []), 'up')
})

test('offsets stay between the newest and the content’s end', () => {
  assert.equal(clampOffset(-20, 800, 5000), 0)
  assert.equal(clampOffset(9000, 800, 5000), 4200)
  assert.equal(clampOffset(1000, 800, 5000), 1000)
  assert.equal(clampOffset(300, 800, 500), 0) // content shorter than the list
})

test('a row is centred as far as the ends allow', () => {
  assert.equal(centreOf({ y: 2000, h: 60 }, 800, 10000), 2000 + 30 - 400)
  assert.equal(centreOf({ y: 100, h: 60 }, 800, 10000), 0) // near the newest
  assert.equal(centreOf({ y: 9950, h: 40 }, 800, 10000), 9200) // the room's start
})

test('a far jump waits 0.6 of a screen short of the row, on the side it comes from', () => {
  const cell = { y: 5000, h: 60 }
  const centre = 5000 + 30 - 400
  // going up the row is still above the top edge: the list waits nearer the newest
  assert.equal(parkOf(cell, 800, 20000, 'up'), centre - PARK * 800)
  const above = cell.y + cell.h / 2 - parkOf(cell, 800, 20000, 'up')
  assert.ok(above > 800, 'the row’s middle is off the top edge')
  // going down it is below the bottom edge: the list waits on the older side
  assert.equal(parkOf(cell, 800, 20000, 'down'), centre + PARK * 800)
  assert.ok(cell.y + cell.h / 2 - parkOf(cell, 800, 20000, 'down') < 0)
  // Reduce motion or a room opened at it: on the row itself
  assert.equal(parkOf(cell, 800, 20000, 'up', true), centre)
  // and never past the ends
  assert.equal(parkOf({ y: 300, h: 60 }, 800, 20000, 'up'), 0)
  assert.equal(parkOf({ y: 19900, h: 60 }, 800, 20000, 'down'), 19200)
})

test('Jump to latest waits 0.6 of a screen above the newest', () => {
  assert.equal(latestPark(800, 20000), 480)
  assert.equal(latestPark(800, 1000), 200) // a short room: as far as it goes
})

test('a row not mounted is looked for between the mounted ones, or on from them', () => {
  const cells = [
    ...range(0, 9).map((index) => ({ index, y: 8 + index * 56, h: 50 })),
    ...range(40, 49).map((index) => ({ index, y: 3000 + (index - 40) * 56, h: 50 }))
  ]
  assert.equal(estimateY(45, cells), 3000 + 5 * 56) // mounted: exact
  // between row 9 (y 512) and row 40 (y 3000)
  const mid = estimateY(20, cells)
  assert.ok(mid > 512 && mid < 3000)
  assert.equal(mid, 512 + (11 * (3000 - 512)) / 31)
  // beyond the oldest mounted: on at their pitch
  const pitch = (3000 + 9 * 56 + 50 - 8) / 50
  assert.equal(estimateY(100, cells), 3000 + 9 * 56 + 51 * pitch)
  // before the newest mounted (only older ones mounted)
  const older = range(60, 69).map((index) => ({ index, y: 4000 + (index - 60) * 56, h: 50 }))
  assert.equal(estimateY(50, older), 4000 - 10 * ((9 * 56 + 50) / 10))
  // nothing mounted: the fallback pitch
  assert.equal(estimateY(10, []), 600)
  assert.equal(estimateY(10, [], 40), 400)
})

test('the list comes back only over rows drawn, with its own spacing allowed', () => {
  const cells = range(0, 19).map((index) => ({ y: index * 56, h: 50 }))
  assert.equal(filled(cells, 0, 1100), true)
  assert.equal(filled(cells, 200, 900), true)
  assert.equal(filled(cells, 0, 2000), false) // past the last drawn row
  const gap = cells.filter((_, i) => i < 5 || i > 8)
  assert.equal(filled(gap, 0, 1100), false) // rows 5 to 8 not drawn yet
  assert.equal(filled(gap, 500, 1100), true) // past the gap
  assert.equal(filled([], 300, 310), true) // nothing to cover
  assert.equal(filled([{ y: 10, h: 50 }], 0, 55), true) // the list's padding before the first row
})

test('a glide that landed far from the row takes one more', () => {
  const cell = { y: 5000, h: 60 }
  const centre = centreOf(cell, 800, 20000)
  assert.equal(landedOff(cell, centre, 800, 20000), false)
  assert.equal(landedOff(cell, centre + 100, 800, 20000), false) // within 0.15 of a screen
  assert.equal(landedOff(cell, centre + 200, 800, 20000), true)
  assert.equal(landedOff(cell, centre - 200, 800, 20000), true)
})

test('the glow goes in, holds and fades; with Reduce motion it is there at once and fades short', () => {
  const steps = glowSteps(false)
  assert.equal(steps.from, 0)
  assert.deepEqual(
    steps.steps.map((step) => [step.to, step.ms]),
    [
      [1, GLOW.in],
      [1, GLOW.hold],
      [0, GLOW.out]
    ]
  )
  assert.equal(glowTotal(false), 120 + 480 + 1000 + GLOW.linger)
  const calm = glowSteps(true)
  assert.equal(calm.from, 1)
  assert.deepEqual(
    calm.steps.map((step) => [step.to, step.ms]),
    [
      [1, 1400],
      [0, 200]
    ]
  )
  assert.equal(glowTotal(true), 1600 + GLOW.linger)
})

test('a spinner shown stays 500 ms at least', () => {
  assert.equal(spinnerWait(1000, 1100), SLOT.least - 100)
  assert.equal(spinnerWait(1000, 1500), 0)
  assert.equal(spinnerWait(1000, 4000), 0)
})
