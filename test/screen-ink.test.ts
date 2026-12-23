import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import {
  FADE_FOR,
  LASER_FOR,
  MAX_POINTS,
  QUIET_FOR,
  SEND_EVERY,
  SHOWN_FOR,
  createInk,
  createPen,
  fitIn,
  pointIn,
  type Ink
} from '../src/screens/call/lib/inkModel.ts'

const A = 'aa'.repeat(32)
const B = 'bb'.repeat(32)
const S = 'cc'.repeat(32)

function shown(...screens: string[]) {
  const ink = createInk()
  ink.show(new Set(screens))
  return ink
}

const line = (id: string, points: number[][], end = false, pinned = false) => ({
  screen: S,
  kind: 'line',
  id,
  points,
  end,
  pinned
})

test('ink for a screen nobody shows is ignored, and a share that ends takes its ink', () => {
  const ink = shown(S)
  assert.equal(ink.apply(A, { ...line('l1', [[0.1, 0.1]]), screen: B }, 0), false)
  assert.equal(ink.apply(A, line('l1', [[0.1, 0.1]]), 0), true)
  assert.equal(ink.drawn(S, 0).lines.length, 1)
  assert.equal(ink.show(new Set()), true)
  assert.equal(ink.drawn(S, 0).lines.length, 0)
  assert.equal(ink.apply(A, line('l2', [[0.1, 0.1]]), 0), false)
})

test('a line grows by the new points of each message, and drops what is off the picture', () => {
  const ink = shown(S)
  ink.apply(A, line('l1', [[0, 0]]), 0)
  ink.apply(A, line('l1', [[0.5, 0.5], [2, 0], [0.5]]), 50)
  ink.apply(A, line('l1', [[1, 1]], true), 100)
  assert.deepEqual(ink.drawn(S, 100).lines[0].points, [
    [0, 0],
    [0.5, 0.5],
    [1, 1]
  ])
  assert.equal(ink.apply(A, line('l1', [[0.2, 0.2]]), 150), false, 'nothing after its end')
  assert.equal(ink.apply(A, line('bad id', [[0.2, 0.2]]), 150), false)
  ink.apply(B, line('l1', [[0.3, 0.3]]), 150)
  assert.equal(ink.drawn(S, 150).lines.length, 2, 'the same id from two people is two lines')
})

test('a line stays 3 s after it ends, fades over 1 s, and a kept one stays', () => {
  const ink = shown(S)
  ink.apply(A, line('l1', [[0, 0]], true), 0)
  ink.apply(A, line('l2', [[0, 0]], true, true), 0)
  const at = (now: number) => ink.drawn(S, now).lines.map((l) => [l.key, l.opacity])
  assert.deepEqual(at(SHOWN_FOR), [
    [A + ' l1', 1],
    [A + ' l2', 1]
  ])
  assert.deepEqual(at(SHOWN_FOR + FADE_FOR / 2), [
    [A + ' l1', 0.5],
    [A + ' l2', 1]
  ])
  assert.deepEqual(at(SHOWN_FOR + FADE_FOR), [[A + ' l2', 1]])
  assert.equal(ink.drawn(S, 60000).moving, false, 'only kept lines: nothing to animate')
})

test('a line with no end for 10 s is taken as ended', () => {
  const ink = shown(S)
  ink.apply(A, line('l1', [[0, 0]]), 0)
  assert.equal(ink.drawn(S, QUIET_FOR).lines[0].opacity, 1)
  assert.equal(ink.drawn(S, QUIET_FOR + SHOWN_FOR + FADE_FOR / 2).lines[0].opacity, 0.5)
  assert.equal(ink.drawn(S, QUIET_FOR + SHOWN_FOR + FADE_FOR).lines.length, 0)
})

test('the laser keeps the last 1.2 s of points, fresher at the head', () => {
  const ink = shown(S)
  ink.apply(A, { screen: S, kind: 'laser', point: [0.1, 0.1] }, 0)
  ink.apply(A, { screen: S, kind: 'laser', point: [0.2, 0.2] }, 600)
  assert.equal(ink.apply(A, { screen: S, kind: 'laser', point: [1.5, 0] }, 600), false)
  const [trail] = ink.drawn(S, 600).lasers
  assert.deepEqual(
    trail.points.map((p) => p.fresh),
    [0.5, 1]
  )
  assert.equal(ink.drawn(S, LASER_FOR).lasers[0].points.length, 1)
  assert.deepEqual(ink.drawn(S, 600 + LASER_FOR).lasers, [])
})

test('clear takes the sender’s own lines; from the sharer, everyone’s', () => {
  const ink = shown(S)
  ink.apply(A, line('a', [[0, 0]], true, true), 0)
  ink.apply(B, line('b', [[0, 0]], true, true), 0)
  ink.apply(S, line('s', [[0, 0]], true, true), 0)
  ink.apply(A, { screen: S, kind: 'clear' }, 1)
  assert.deepEqual(
    ink.drawn(S, 1).lines.map((l) => l.from),
    [B, S]
  )
  ink.apply(S, { screen: S, kind: 'clear' }, 2)
  assert.deepEqual(ink.drawn(S, 2).lines, [])
})

test('a point is read on the picture inside its letterbox, rounded to 4 decimals', () => {
  const area = fitIn({ width: 400, height: 400 }, { width: 1920, height: 1080 })
  assert.deepEqual(area, { x: 0, y: 87.5, width: 400, height: 225 })
  assert.deepEqual(pointIn(area!, 100, 87.5), [0.25, 0])
  assert.deepEqual(pointIn(area!, 133.33333, 400), [0.3333, 1])
  assert.deepEqual(pointIn(area!, -5, 150), [0, 0.2778])
  assert.equal(fitIn({ width: 0, height: 10 }, { width: 10, height: 10 }), null)
})

test('the pen shows every point at once and sends new points every 50 ms, ending the line', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const sent: Ink[] = []
    const drawn: Ink[] = []
    const pen = createPen(
      (ink) => sent.push(ink),
      (ink) => drawn.push(ink)
    )
    pen.start(S, [0.1, 0.1], true)
    assert.equal(sent.length, 1, 'the first point goes at once')
    const first = sent[0] as Extract<Ink, { kind: 'line' }>
    assert.match(first.id, /^[A-Za-z0-9_-]{1,40}$/)
    assert.deepEqual(first, {
      screen: S,
      kind: 'line',
      id: first.id,
      points: [[0.1, 0.1]],
      end: false,
      pinned: true
    })
    for (let i = 0; i < 70; i++) pen.move([0.5, i / 100])
    assert.equal(drawn.length, 71)
    assert.equal(sent.length, 1)
    mock.timers.tick(SEND_EVERY)
    assert.deepEqual(
      sent.slice(1).map((ink: any) => [ink.points.length, ink.end]),
      [
        [MAX_POINTS, false],
        [70 - MAX_POINTS, false]
      ]
    )
    pen.move([0.9, 0.9])
    pen.end()
    assert.deepEqual(
      sent.slice(3).map((ink: any) => [ink.points, ink.end, ink.id]),
      [[[[0.9, 0.9]], true, first.id]]
    )
    mock.timers.tick(SEND_EVERY * 4)
    assert.equal(sent.length, 4, 'nothing after the end')
  } finally {
    mock.timers.reset()
  }
})

test('the laser goes at most every 50 ms, its last point too', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const sent: any[] = []
    const pen = createPen(
      (ink) => sent.push(ink),
      () => {}
    )
    pen.laser(S, [0.1, 0.1])
    pen.laser(S, [0.2, 0.2])
    pen.laser(S, [0.3, 0.3])
    assert.deepEqual(
      sent.map((ink) => ink.point),
      [[0.1, 0.1]]
    )
    mock.timers.tick(SEND_EVERY)
    assert.deepEqual(
      sent.map((ink) => ink.point),
      [
        [0.1, 0.1],
        [0.3, 0.3]
      ]
    )
    mock.timers.tick(SEND_EVERY * 3)
    assert.equal(sent.length, 2)
    pen.clear(S)
    assert.deepEqual(sent[2], { screen: S, kind: 'clear' })
  } finally {
    mock.timers.reset()
  }
})

test('one person filling the screen with lines or laser points can’t crowd out the others', () => {
  const ink = shown(S)
  for (let i = 0; i < 250; i++) ink.apply(B, line('b' + i, [[0, 0]], true, true), 0)
  const lines = ink.drawn(S, 0).lines
  assert.equal(lines.length, 200, 'as many as the desktop keeps')
  assert.equal(lines[0].key, B + ' b50', 'the oldest go first')
  assert.equal(ink.apply(A, line('mine', [[0, 0]]), 0), true)
  for (let i = 0; i < 100; i++) ink.apply(B, { screen: S, kind: 'laser', point: [0, 0] }, 0)
  assert.equal(ink.drawn(S, 0).lasers[0].points.length, 60)
})

test('a line needs a string id, and showing the same screens again keeps their ink', () => {
  const ink = shown(S)
  assert.equal(ink.apply(A, { ...line('x', [[0, 0]]), id: 123 }, 0), false)
  assert.equal(ink.apply(A, { ...line('x', [[0, 0]]), id: undefined }, 0), false)
  ink.apply(A, line('l1', [[0, 0]], true, true), 0)
  ink.apply(A, { screen: S, kind: 'laser', point: [0.5, 0.5] }, 0)
  assert.equal(ink.show(new Set([S])), false)
  assert.equal(ink.drawn(S, 0).lines.length, 1)
  assert.equal(ink.drawn(S, 0).lasers.length, 1)
})

test('the pen’s end goes out on its own, or on the last of the chunks still waiting', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const sent: any[] = []
    const pen = createPen(
      (ink) => sent.push(ink),
      () => {}
    )
    pen.start(S, [0, 0], false)
    mock.timers.tick(SEND_EVERY * 2)
    pen.end()
    assert.deepEqual(
      sent.map((ink) => [ink.points.length, ink.end]),
      [
        [1, false],
        [0, true]
      ]
    )
    sent.length = 0
    pen.start(S, [0, 0], false)
    for (let i = 0; i < 70; i++) pen.move([0.5, i / 100])
    pen.end()
    assert.deepEqual(
      sent.map((ink) => [ink.points.length, ink.end]),
      [
        [1, false],
        [MAX_POINTS, false],
        [70 - MAX_POINTS, true]
      ]
    )
  } finally {
    mock.timers.reset()
  }
})

test('a point next to the last is skipped, and a stopped pen sends nothing more', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const sent: any[] = []
    const drawn: any[] = []
    const pen = createPen(
      (ink) => sent.push(ink),
      (ink) => drawn.push(ink)
    )
    pen.start(S, [0.1, 0.1], false)
    pen.move([0.1, 0.1005])
    assert.equal(drawn.length, 1, 'under 0.001 from the last point')
    pen.move([0.1, 0.102])
    assert.equal(drawn.length, 2)
    pen.move([0.1, 0.1025])
    pen.end()
    assert.deepEqual(
      drawn.at(-2).points,
      [[0.1, 0.1025]],
      'the stroke ends where the finger lifted'
    )
    pen.start(S, [0.2, 0.2], false)
    pen.laser(S, [0.5, 0.5])
    pen.laser(S, [0.6, 0.6])
    const before = sent.length
    pen.stop()
    mock.timers.tick(SEND_EVERY * 4)
    assert.equal(sent.length, before, 'nothing after stop, not the waiting laser either')
  } finally {
    mock.timers.reset()
  }
})
