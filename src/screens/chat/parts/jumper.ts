// The chat's jumps (lib/jump.ts's rules) run on MessageList's FlatList, with its public scroll API
// only. The glide is always the system's own animated scroll (it runs on the native thread, so rows
// rendering meanwhile never make it stutter) and never longer than about a screen and a half; the
// list's cover (its opacity, on the native thread too) hides the instant moves of a far jump and
// the rows not drawn yet behind them. Where a row is comes from the rows mounted now (MessageList's
// cells: the FlatList's CellRendererComponent), never from the list's insides.
import { Animated, Easing, type FlatList } from 'react-native'
import {
  EASE,
  TIMES,
  centreOf,
  clampOffset,
  directionOf,
  estimateY,
  filled,
  landedOff,
  latestPark,
  parkOf,
  planJump,
  planLatest,
  type Cell,
  type Direction
} from '../lib/jump'

const ease = Easing.bezier(...EASE)
const dipEase = Easing.in(Easing.quad)

export type JumperDeps = {
  list: () => FlatList<any> | null
  keys: () => string[] // the rows' keys in the list's order (index 0 the newest)
  height: () => number // the list's height
  content: () => number // its content's
  offset: () => number // where it is now (the last scroll event)
  cells: () => Map<string, { y: number; h: number }> // the rows mounted and laid out, by key
  viewable: () => number[] // the indexes showing at least 10 %
  fully: () => number[] // and those showing whole
  calm: () => boolean // Reduce motion
  cover: Animated.Value // the list's opacity
  glow: (id: string) => void // light that message now
  working: (on: boolean) => void // looking for a row: the slot's spinner (after its delay)
  covering: (on: boolean) => void // the cover is moving (Android draws the list as one layer)
}

type Mode = 'far' | 'cut' | 'open'

export function createJumper(deps: JumperDeps) {
  let token = 0 // the running jump; a new one, a finger or a cancel bumps it and its steps stop
  let active = false
  let target: string | null = null // what the running jump lights when it lands
  let landing: { seq: number; fn: (offset: number | null) => void } | null = null
  let seq = 0
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const frames = new Set<number>()

  const begin = () => {
    token++
    for (const id of timers) clearTimeout(id)
    for (const id of frames) cancelAnimationFrame(id)
    timers.clear()
    frames.clear()
    landing = null
    active = true
    return token
  }
  const later = (my: number, ms: number, fn: () => void) => {
    const id = setTimeout(() => {
      timers.delete(id)
      if (my === token) fn()
    }, ms)
    timers.add(id)
  }
  const frame = (my: number, fn: () => void) => {
    const id = requestAnimationFrame(() => {
      frames.delete(id)
      if (my === token) fn()
    })
    frames.add(id)
  }
  // the cover to `to`, from wherever it is, in a share of `ms` as long as the share it travels
  const fade = (
    my: number,
    to: number,
    ms: number,
    easing: (t: number) => number,
    done?: () => void
  ) => {
    deps.cover.stopAnimation((from) => {
      if (my !== token) return
      const way = Math.abs(to - (typeof from === 'number' ? from : 1))
      if (way < 0.01) {
        deps.cover.setValue(to)
        done?.()
        return
      }
      if (to < 1) deps.covering(true)
      Animated.timing(deps.cover, {
        toValue: to,
        duration: Math.round(ms * way),
        easing,
        useNativeDriver: true
      }).start(({ finished }) => {
        if (finished && my === token) done?.()
      })
    })
  }
  const reveal = (my: number, ms: number, done?: () => void) =>
    fade(my, 1, ms, ease, () => {
      deps.covering(false)
      done?.()
    })
  const finish = (my: number, id: string | null) => {
    if (my !== token) return
    active = false
    target = null
    if (id) deps.glow(id)
  }
  const indexOf = (id: string) => deps.keys().indexOf(id)
  const mounted = (): Cell[] => {
    const at = new Map(deps.keys().map((key, index) => [key, index]))
    const out: Cell[] = []
    for (const [key, cell] of deps.cells()) {
      const index = at.get(key)
      if (index !== undefined) out.push({ index, y: cell.y, h: cell.h })
    }
    return out
  }
  // the rows a glide from `from` to `to` passes over are drawn (between the newest row and the
  // oldest: the list's padding and header beyond them hold no row)
  const drawn = (from: number, to: number) => {
    const cells = mounted()
    const last = deps.keys().length - 1
    const newest = cells.find((cell) => cell.index === 0)
    const oldest = cells.find((cell) => cell.index === last)
    const low = Math.max(Math.min(from, to), newest ? newest.y : 0)
    const high = Math.min(
      Math.max(from, to) + deps.height(),
      oldest ? oldest.y + oldest.h : deps.content()
    )
    return filled(cells, low, high)
  }

  // the system's glide to the row's middle; it lights the row once it lands (its momentum end, or
  // TIMES.landed after it set off), and takes one more short glide if the layout moved under it
  const glide = (my: number, id: string, again = false) => {
    const cell = deps.cells().get(id)
    const list = deps.list()
    if (!cell || !list) return finish(my, null)
    const to = centreOf(cell, deps.height(), deps.content())
    list.scrollToOffset({ offset: to, animated: true })
    const mine = ++seq
    landing = {
      seq: mine,
      fn: (offset) => {
        if (my !== token || !landing || landing.seq !== mine) return
        landing = null
        const now = deps.cells().get(id)
        const at = offset ?? deps.offset()
        if (!again && now && landedOff(now, at, deps.height(), deps.content())) {
          glide(my, id, true)
          return
        }
        finish(my, id)
      }
    }
    later(my, TIMES.landed, () => {
      if (landing && landing.seq === mine) landing.fn(null)
    })
  }

  // A far row, with the list out: an exact wait short of it (or on it) once it's mounted and the
  // rows of the last stretch are drawn, else a move to where it probably is and another look in
  // TIMES.round; the list comes back where it is after TIMES.dark
  const round = (my: number, id: string, direction: Direction, since: number, mode: Mode) => {
    const list = deps.list()
    const index = indexOf(id)
    if (!list || index < 0) return giveUp(my)
    const height = deps.height()
    const content = deps.content()
    const cell = deps.cells().get(id)
    const late = Date.now() - since > TIMES.dark
    if (cell) {
      const park = parkOf(cell, height, content, direction, mode !== 'far')
      const centre = centreOf(cell, height, content)
      list.scrollToOffset({ offset: park, animated: false })
      if (!drawn(park, centre) && !late) {
        later(my, TIMES.round, () => round(my, id, direction, since, mode))
        return
      }
      frame(my, () => {
        deps.working(false)
        if (mode === 'far') {
          reveal(my, TIMES.reveal)
          glide(my, id)
        } else if (mode === 'cut') {
          reveal(my, TIMES.calmIn)
          finish(my, id)
        } else {
          reveal(my, TIMES.reveal, () => finish(my, id))
        }
      })
      return
    }
    if (late) return giveUp(my)
    const y = estimateY(index, mounted())
    list.scrollToOffset({
      offset: clampOffset(y + 30 - height / 2, height, content),
      animated: false
    })
    later(my, TIMES.round, () => round(my, id, direction, since, mode))
  }
  const giveUp = (my: number) => {
    deps.working(false)
    reveal(my, TIMES.reveal)
    finish(my, null)
  }

  return {
    // The list goes to a message of the rows and lights it; `opening`: the room opened at it, the
    // list still out (its cover starts at 0)
    toMessage(id: string, opening = false) {
      const my = begin()
      target = id
      const index = indexOf(id)
      if (index < 0) return giveUp(my)
      const viewable = deps.viewable()
      const direction = directionOf(index, viewable)
      if (opening) {
        deps.working(true)
        deps.covering(true)
        round(my, id, direction, Date.now(), 'open')
        return
      }
      const plan = planJump({
        target: index,
        viewable,
        fully: deps.fully(),
        measured: deps.cells().has(id),
        calm: deps.calm()
      })
      if (plan === 'still' || plan === 'glide') {
        deps.working(false)
        reveal(my, TIMES.back) // a jump before this one may have left the list out
        if (plan === 'still') finish(my, id)
        else glide(my, id)
        return
      }
      deps.working(true)
      const mode: Mode = plan === 'cut' ? 'cut' : 'far'
      fade(my, 0, mode === 'cut' ? TIMES.calmOut : TIMES.dip, dipEase, () =>
        round(my, id, direction, Date.now(), mode)
      )
    },

    // Jump to latest: a glide when the newest is near, else out, a wait 0.6 of a screen above it,
    // and the glide down (Reduce motion: out, at the newest, back)
    toLatest() {
      const my = begin()
      target = null
      deps.working(false)
      const list = deps.list()
      if (!list) return finish(my, null)
      const plan = planLatest({ viewable: deps.viewable(), calm: deps.calm() })
      if (plan === 'glide') {
        reveal(my, TIMES.back)
        list.scrollToOffset({ offset: 0, animated: true })
        finish(my, null)
        return
      }
      const calm = plan === 'cut'
      fade(my, 0, calm ? TIMES.calmOut : TIMES.dip, dipEase, () => {
        const park = calm ? 0 : latestPark(deps.height(), deps.content())
        deps.list()?.scrollToOffset({ offset: park, animated: false })
        const since = Date.now()
        const wait = () => {
          if (!drawn(park, 0) && Date.now() - since <= TIMES.dark) {
            later(my, TIMES.round, wait)
            return
          }
          frame(my, () => {
            reveal(my, calm ? TIMES.calmIn : TIMES.reveal)
            if (!calm) deps.list()?.scrollToOffset({ offset: 0, animated: true })
            finish(my, null)
          })
        }
        wait()
      })
    },

    // A finger on the list, a reply chosen, another screen: the jump stops where it is, the list
    // comes back at once, and the message lights if it shows
    cancel(byFinger = false) {
      if (!active) return
      const id = target
      const my = begin()
      deps.working(false)
      reveal(my, TIMES.back)
      const index = id ? indexOf(id) : -1
      finish(my, byFinger && id && deps.viewable().includes(index) ? id : null)
    },

    // The list's momentum end: a glide landed
    landed(offset: number) {
      landing?.fn(offset)
    },

    running: () => active,

    stop() {
      begin()
      active = false
      deps.cover.stopAnimation()
    }
  }
}

export type Jumper = ReturnType<typeof createJumper>
