import * as bus from '../../../worker/bus'
import { createSignal } from './store'

export type Element = { data: any; at: number; by: string; deleted: boolean }
export type View = { x: number; y: number; w: number; h: number }

const ON_FOR = 60 * 1000
const LEAD_FOR = 15 * 1000
const MAX_ELEMENTS = 10000

export const signal = createSignal('canvas')

type Board = {
  roomId: string
  boardId: string
  elements: Map<string, Element>
  seen: Map<string, number>
  leads: Map<string, { view: View; at: number }>
  off: () => void
}

let board: Board | null = null

function clean(id: unknown) {
  return typeof id === 'string' && id.length > 0 && id.length <= 64 ? id : null
}

function finite(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value)
}

// an element with no type or non-numeric coordinates would throw in every paint after it
function elementOf(data: any) {
  if (!data || typeof data !== 'object' || typeof data.type !== 'string') return null
  if (data.points !== undefined) {
    if (!Array.isArray(data.points)) return null
    const points = data.points
      .slice(0, 5000)
      .filter((p: any) => Array.isArray(p) && finite(p[0]) && finite(p[1]))
    return { ...data, points }
  }
  if (!['x', 'y', 'w', 'h'].every((key) => finite(data[key]))) return null
  return data
}

function merge(target: Board, id: unknown, data: any, at: unknown, by: string, deleted: unknown) {
  const key = clean(id)
  if (!key) return false
  const when = finite(at) ? (at as number) : 0
  const gone = deleted === true
  const element = gone ? null : elementOf(data)
  if (!gone && !element) return false
  const current = target.elements.get(key)
  if (current && (current.at > when || (current.at === when && current.by >= by))) return false
  if (!current && target.elements.size >= MAX_ELEMENTS) return false
  target.elements.set(key, {
    data: gone ? current?.data || {} : element,
    at: when,
    by,
    deleted: gone
  })
  return true
}

function viewOf(lead: any): View | null {
  if (!lead || typeof lead !== 'object') return null
  if (!['x', 'y', 'w', 'h'].every((key) => finite(lead[key]))) return null
  if (lead.w <= 0 || lead.h <= 0) return null
  return { x: lead.x, y: lead.y, w: lead.w, h: lead.h }
}

export function watch(roomId: string, boardId: string) {
  if (board && board.roomId === roomId && board.boardId === boardId) return
  stop()
  const next: Board = {
    roomId,
    boardId,
    elements: new Map(),
    seen: new Map(),
    leads: new Map(),
    off: () => {}
  }
  next.off = bus.on((message) => {
    if (message.roomId !== roomId) return
    if (message.type === 'canvas' && message.boardId === boardId) {
      for (const item of Array.isArray(message.elements)
        ? message.elements.slice(0, MAX_ELEMENTS)
        : []) {
        merge(next, item?.id, item?.data, item?.at, String(item?.by || ''), item?.deleted)
      }
      signal.changed()
    } else if (message.type === 'canvas-live' && message.boardId === boardId) {
      const from = typeof message.from === 'string' ? message.from : ''
      if (!from) return
      if (Array.isArray(message.ops)) {
        let changed = false
        for (const op of message.ops.slice(0, 1000)) {
          changed = merge(next, op?.id, op?.data, op?.at, from, op?.deleted) || changed
        }
        next.seen.set(from, performance.now())
        if (changed) signal.changed()
      } else if (message.cursor === null) {
        next.seen.delete(from)
        next.leads.delete(from)
        signal.changed()
      } else if (message.cursor && typeof message.cursor === 'object') {
        next.seen.set(from, performance.now())
        const view = viewOf(message.cursor.lead)
        if (view) next.leads.set(from, { view, at: performance.now() })
        else next.leads.delete(from)
        signal.changed()
      }
    }
  })
  board = next
  bus.send({ type: 'watch-canvas', roomId, boardId })
  bus.send({ type: 'get-canvas', roomId, boardId })
}

export function stop() {
  if (!board) return
  board.off()
  bus.send({ type: 'unwatch-canvas', roomId: board.roomId, boardId: board.boardId })
  board = null
  signal.changed()
}

export function elements(): [string, any][] {
  if (!board) return []
  return [...board.elements.entries()]
    .filter(([, element]) => !element.deleted)
    .sort((a, b) => (Number(a[1].data.z) || 0) - (Number(b[1].data.z) || 0) || a[1].at - b[1].at)
    .map(([id, element]) => [id, element.data])
}

export function onIt(): string[] {
  if (!board) return []
  const now = performance.now()
  return [...board.seen.entries()]
    .filter(([, at]) => now - at < ON_FOR)
    .sort((a, b) => b[1] - a[1])
    .map(([key]) => key)
}

export function leader(): { key: string; view: View } | null {
  if (!board) return null
  const now = performance.now()
  let best: { key: string; view: View; at: number } | null = null
  for (const [key, lead] of board.leads) {
    if (now - lead.at > LEAD_FOR) continue
    if (!best || lead.at > best.at) best = { key, view: lead.view, at: lead.at }
  }
  return best ? { key: best.key, view: best.view } : null
}

export function active() {
  return !!board && (onIt().length > 0 || elements().length > 0)
}
