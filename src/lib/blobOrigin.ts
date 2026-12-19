// Where the worker's blob server listens: every photo, file and clip link the chat holds starts
// with it. The worker says it at sign in ('blob-server'), and again when it moved: a phone's blob
// server stops listening while Capy is in the background and listens again when it's back, on
// another port when the old one was taken (capy-worker 1.0.15). The links the chat already holds
// are then moved to the new one (onMoved), so what is on screen keeps loading.
import * as bus from '../worker/bus'

type Moved = (from: string, to: string) => void

let origin: string | null = null
const movers = new Set<Moved>()
let wired = false

function wire() {
  if (wired) return
  wired = true
  bus.on((message) => {
    if (message.type !== 'blob-server' || typeof message.origin !== 'string') return
    const before = origin
    origin = message.origin
    if (before === null || before === origin) return
    for (const fn of movers) fn(before, origin)
  })
}

// listening from the app's start, so the origin of the sign in is known before anything moves
wire()

// fn(from, to) once the blob server listens somewhere else
export function onMoved(fn: Moved) {
  movers.add(fn)
  return () => {
    movers.delete(fn)
  }
}

// A link of the blob server's at `from`, as it reads at `to`; any other link as it is
export function rebase(link: string | null, from: string, to: string): string | null {
  if (typeof link !== 'string' || !link.startsWith(from + '/')) return link
  return to + link.slice(from.length)
}
