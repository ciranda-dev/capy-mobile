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

wire()

export function onMoved(fn: Moved) {
  movers.add(fn)
  return () => {
    movers.delete(fn)
  }
}

export function rebase(link: string | null, from: string, to: string): string | null {
  if (typeof link !== 'string' || !link.startsWith(from + '/')) return link
  return to + link.slice(from.length)
}
