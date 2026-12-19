// Voice messages (7.1) and video messages (3.1) in the room, as the desktop's clips.js and voice.js
// send and read them. A recording goes into the room as a clip: clip-start (kind 'voice' for a
// voice message) is answered by clip-started with its id (its message is in the room from then on),
// then its pieces in order (clip-chunk, base64) and clip-end (a voice message's length and
// waveform; 1.0.17: it goes as recorded, with no voice filter in the worker). One recording at a
// time, so each clip-started answers its own clip-start. Reading one: get-clip is answered by 'clip'
// with its pieces' blob-server links, and again each time it grows until it ends.
import * as bus from '../../../worker/bus'
import { keyed } from './live'
import * as keptSends from './kept'
import { rewatch } from './files'
import { onMoved, rebase } from '../../../lib/blobOrigin'
import type { Recorded } from '../parts/media'

const OPEN_MS = 30000 // the most a clip-start waits for the worker's answer

export type ClipState = {
  roomId: string
  links: (string | null)[]
  done: boolean
  known: boolean // the worker answered at least once
  meta: { duration: number; waveform: number[] } | null
}

// clip id -> what the worker said of it
export const clips = keyed<ClipState>()
let sends: Promise<unknown> = Promise.resolve()

// A finished recording into the room. Resolves with the clip's id once every piece is on its way;
// rejects with the worker's refusal of clip-start, and then nothing was sent. From the start until a
// blind peer holds it (0.0.4 item 9, lib/kept.ts) Capy keeps going in the background, and its
// bubble says "Sending…"
export function sendClip(roomId: string, recorded: Recorded, kind?: 'voice') {
  const handing = keptSends.starts()
  const sent = sends.then(async () => {
    const base = await keptSends.baseline()
    const clipId = await openClip(roomId, kind)
    // a voice message's own bytes are at least half of what was recorded: the worker's voice
    // filter may write it again, smaller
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

// The bytes a recording's pieces hold (base64, as they go to the worker)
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

// A clip's pieces, asked once per clip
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
  // the blob server listens somewhere else since Capy came back: the pieces' links move with it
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
      // it had no pieces to measure until it ended
      if (done && !before?.done && message.roomId) rewatch(message.roomId, message.clipId)
    } else if (message.type === 'identity' && message.state !== 'ready') {
      clips.clear()
    }
  })
}
