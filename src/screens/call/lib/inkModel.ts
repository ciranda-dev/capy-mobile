export const LASER_FOR = 1200
export const SHOWN_FOR = 3000
export const FADE_FOR = 1000
export const QUIET_FOR = 10000
export const SEND_EVERY = 50
export const MAX_POINTS = 64
const MAX_LINES = 200
const MAX_TRAIL = 60
const MAX_LINE_POINTS = 4000
const ID = /^[A-Za-z0-9_-]{1,40}$/

export type Point = [number, number]
export type Area = { x: number; y: number; width: number; height: number }
export type Ink =
  | { screen: string; kind: 'laser'; point: Point }
  | { screen: string; kind: 'line'; id: string; points: Point[]; end: boolean; pinned: boolean }
  | { screen: string; kind: 'clear' }

type Line = {
  from: string
  points: Point[]
  pinned: boolean
  heardAt: number
  endedAt: number | null
}
type Trail = { x: number; y: number; at: number }[]
type Board = { lines: Map<string, Line>; lasers: Map<string, Trail> }

const inside = (point: unknown): point is Point =>
  Array.isArray(point) &&
  point.length === 2 &&
  point.every((n) => typeof n === 'number' && n >= 0 && n <= 1)

function opacityOf(line: Line, now: number) {
  if (line.pinned || line.endedAt === null) return 1
  return Math.min(1, Math.max(0, 1 - (now - line.endedAt - SHOWN_FOR) / FADE_FOR))
}

function prune(board: Board, now: number) {
  for (const [key, line] of board.lines) {
    if (line.endedAt === null && now - line.heardAt > QUIET_FOR) {
      line.endedAt = line.heardAt + QUIET_FOR
    }
    if (opacityOf(line, now) === 0) board.lines.delete(key)
  }
  for (const [from, trail] of board.lasers) {
    while (trail.length > 0 && now - trail[0].at >= LASER_FOR) trail.shift()
    if (trail.length === 0) board.lasers.delete(from)
  }
}

export function createInk() {
  const boards = new Map<string, Board>()
  return {
    show(screens: Set<string>) {
      let changed = false
      for (const screen of [...boards.keys()]) {
        if (screens.has(screen)) continue
        boards.delete(screen)
        changed = true
      }
      for (const screen of screens) {
        if (!boards.has(screen)) boards.set(screen, { lines: new Map(), lasers: new Map() })
      }
      return changed
    },
    apply(from: string, ink: any, now: number) {
      const board = boards.get(ink?.screen)
      if (!board) return false
      prune(board, now)
      if (ink.kind === 'clear') {
        for (const [key, line] of board.lines) {
          if (from === ink.screen || line.from === from) board.lines.delete(key)
        }
        return true
      }
      if (ink.kind === 'laser') {
        if (!inside(ink.point)) return false
        const trail = board.lasers.get(from) ?? []
        trail.push({ x: ink.point[0], y: ink.point[1], at: now })
        if (trail.length > MAX_TRAIL) trail.shift()
        board.lasers.set(from, trail)
        return true
      }
      if (ink.kind !== 'line' || typeof ink.id !== 'string' || !ID.test(ink.id)) return false
      if (!Array.isArray(ink.points)) return false
      const key = from + ' ' + ink.id
      let line = board.lines.get(key)
      if (!line) {
        const mine = [...board.lines].filter(([, other]) => other.from === from)
        if (mine.length >= MAX_LINES) board.lines.delete(mine[0][0])
        line = { from, points: [], pinned: ink.pinned === true, heardAt: now, endedAt: null }
        board.lines.set(key, line)
      }
      if (line.endedAt !== null) return false
      for (const point of ink.points.slice(0, MAX_POINTS)) {
        if (!inside(point) || line.points.length >= MAX_LINE_POINTS) continue
        line.points.push([point[0], point[1]])
      }
      line.heardAt = now
      if (ink.end === true) line.endedAt = now
      return true
    },
    drawn(screen: string, now: number) {
      const board = boards.get(screen)
      if (!board) return { lines: [], lasers: [], moving: false }
      prune(board, now)
      const lines = [...board.lines].map(([key, line]) => ({
        key,
        from: line.from,
        points: line.points,
        opacity: opacityOf(line, now)
      }))
      const lasers = [...board.lasers].map(([from, trail]) => ({
        from,
        points: trail.map(({ x, y, at }) => ({ x, y, fresh: 1 - (now - at) / LASER_FOR }))
      }))
      const moving = lasers.length > 0 || [...board.lines.values()].some((line) => !line.pinned)
      return { lines, lasers, moving }
    }
  }
}

export function fitIn(
  box: { width: number; height: number },
  picture: { width: number; height: number }
): Area | null {
  if (box.width <= 0 || box.height <= 0 || picture.width <= 0 || picture.height <= 0) return null
  const scale = Math.min(box.width / picture.width, box.height / picture.height)
  const width = picture.width * scale
  const height = picture.height * scale
  return { x: (box.width - width) / 2, y: (box.height - height) / 2, width, height }
}

export function pointIn(area: Area, x: number, y: number): Point {
  const at = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 10000) / 10000
  return [at((x - area.x) / area.width), at((y - area.y) / area.height)]
}

let made = 0

export function createPen(send: (ink: Ink) => void, draw: (ink: Ink) => void) {
  let laser: Ink | null = null
  let laserTimer: ReturnType<typeof setTimeout> | null = null
  let line: {
    screen: string
    id: string
    pinned: boolean
    points: Point[]
    last: Point
    skipped: Point | null
  } | null = null
  let lineTimer: ReturnType<typeof setTimeout> | null = null

  function sendLaser() {
    laserTimer = null
    if (!laser) return
    send(laser)
    laser = null
    laserTimer = setTimeout(sendLaser, SEND_EVERY)
  }

  function flush(end: boolean) {
    if (!line) return
    do {
      const points = line.points.splice(0, MAX_POINTS)
      const last = end && line.points.length === 0
      send({
        screen: line.screen,
        kind: 'line',
        id: line.id,
        points,
        end: last,
        pinned: line.pinned
      })
    } while (line.points.length > 0)
  }

  function sendLine() {
    lineTimer = null
    if (!line || line.points.length === 0) return
    flush(false)
    lineTimer = setTimeout(sendLine, SEND_EVERY)
  }

  function end() {
    if (!line) return
    if (lineTimer) clearTimeout(lineTimer)
    lineTimer = null
    const { screen, id, pinned, skipped } = line
    // the stroke ends where the finger lifted, even right next to its last point
    if (skipped) {
      draw({ screen, kind: 'line', id, points: [skipped], end: false, pinned })
      line.points.push(skipped)
    }
    draw({ screen, kind: 'line', id, points: [], end: true, pinned })
    flush(true)
    line = null
  }

  return {
    laser(screen: string, point: Point) {
      draw({ screen, kind: 'laser', point })
      laser = { screen, kind: 'laser', point }
      if (!laserTimer) sendLaser()
    },
    start(screen: string, point: Point, pinned: boolean) {
      end()
      const id = Date.now().toString(36) + '-' + (made++).toString(36)
      line = { screen, id, pinned, points: [point], last: point, skipped: null }
      draw({ screen, kind: 'line', id, points: [point], end: false, pinned })
      sendLine()
    },
    move(point: Point) {
      if (!line) return
      // as the desktop does: a slow stroke stays under the points a line may carry
      if (Math.hypot(point[0] - line.last[0], point[1] - line.last[1]) < 0.001) {
        line.skipped = point
        return
      }
      line.last = point
      line.skipped = null
      const { screen, id, pinned } = line
      draw({ screen, kind: 'line', id, points: [point], end: false, pinned })
      line.points.push(point)
      if (!lineTimer) sendLine()
    },
    end,
    stop() {
      if (laserTimer) clearTimeout(laserTimer)
      if (lineTimer) clearTimeout(lineTimer)
      laser = null
      line = null
      laserTimer = lineTimer = null
    },
    clear(screen: string) {
      draw({ screen, kind: 'clear' })
      send({ screen, kind: 'clear' })
    }
  }
}
