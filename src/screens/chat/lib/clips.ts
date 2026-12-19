import * as bus from '../../../worker/bus'
import { keyed } from './live'
import * as keptSends from './kept'
import { rewatch } from './files'
import { onMoved, rebase } from '../../../lib/blobOrigin'
import type { Recorded } from '../parts/media'

const OPEN_MS = 30000

export type ClipState = {
  roomId: string
  links: (string | null)[]
  done: boolean
  known: boolean
  meta: { duration: number; waveform: number[] } | null
}

export const clips = keyed<ClipState>()
let sends: Promise<unknown> = Promise.resolve()

export function sendClip(roomId: string, recorded: Recorded, kind?: 'voice') {
  const handing = keptSends.starts()
  const sent = sends.then(async () => {
    const base = await keptSends.baseline()
    const clipId = await openClip(roomId, kind)
    const size = bytesOf(recorded.pieces) / (kind === 'voice' ? 2 : 1)
    keptSends.follow(roomId, clipId, { base, size, clip: true })
    for (const data of recorded.pieces) bus.send({ type: 'clip-chunk', roomId, clipId, data })
    const meta =
      kind === 'voice'
        ? {
            duration: Math.max(0, Math.round(recorded.duration)),
            waveform: (recorded.waveform || [])
              .slice(0, 64)
              .map((bar) => Math.max(0, Math.min(100, Math.round(bar))))
          }
        : null
    bus.send({ type: 'clip-end', roomId, clipId, ...(meta && { meta }) })
    keptSends.ended(clipId)
    return clipId
  })
  sends = sent.catch(() => {})
  sent.then(handing, handing)
  return sent
}

function bytesOf(pieces: string[]) {
  let bytes = 0
  for (const piece of pieces) {
    const pad = piece.endsWith('==') ? 2 : piece.endsWith('=') ? 1 : 0
    bytes += Math.max(0, Math.floor((piece.length * 3) / 4) - pad)
  }
  return bytes
}

function openClip(roomId: string, kind?: 'voice'): Promise<string> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      off()
      reject(new Error(''))
    }, OPEN_MS)
    const off = bus.on((message) => {
      if (message.type === 'clip-started' && message.roomId === roomId) {
        clearTimeout(timer)
        off()
        resolve(message.clipId)
      } else if (message.type === 'error' && message.request === 'clip-start') {
        clearTimeout(timer)
        off()
        reject(new Error(String(message.message)))
      }
    })
    bus.send({ type: 'clip-start', roomId, ...(kind && { kind }) })
  })
}

export function askClip(roomId: string, clipId: string) {
  if (clips.has(clipId)) return
  clips.set(clipId, { roomId, links: [], done: false, known: false, meta: null })
  bus.send({ type: 'get-clip', roomId, clipId })
}

export function useClip(clipId: string) {
  return clips.use(clipId)
}

let wired = false
export function wire() {
  if (wired) return
  wired = true
  onMoved((from, to) => {
    for (const key of clips.keys()) {
      const state = clips.get(key)
      if (!state) continue
      clips.set(key, { ...state, links: state.links.map((link) => rebase(link, from, to)) })
    }
  })
  bus.on((message) => {
    if (message.type === 'clip' && typeof message.clipId === 'string') {
      const before = clips.get(message.clipId)
      const links = [...(before?.links || [])]
      for (const fragment of Array.isArray(message.fragments) ? message.fragments : []) {
        if (Number.isInteger(fragment?.fragIdx) && typeof fragment?.link === 'string') {
          links[fragment.fragIdx] = fragment.link
        }
      }
      const done = message.done === true
      const meta =
        message.meta &&
        Number.isFinite(message.meta.duration) &&
        Array.isArray(message.meta.waveform)
          ? message.meta
          : (before?.meta ?? null)
      clips.set(message.clipId, {
        roomId: message.roomId ?? before?.roomId,
        links,
        done,
        known: true,
        meta
      })
      if (done && !before?.done && message.roomId) rewatch(message.roomId, message.clipId)
    } else if (message.type === 'identity' && message.state !== 'ready') {
      clips.clear()
    }
  })
}
