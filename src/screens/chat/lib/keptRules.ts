// Whether a blind peer holds a send of this phone (0.0.4 item 9), from what the worker measures:
// get-blind-peers answers with capy-worker's blind.js status, for each blind peer whether this
// device replicates with it now (`connected`), the bytes of everything this device gave the blind
// peers (`bytes`: the rooms' writers, their files' and recordings' cores, their keys cores) and how
// many of those bytes it holds (`mirrored`, from what it says it has of each core). Nothing here is
// guessed: a blind peer holds the send when it holds everything, or, when it was already missing
// some bytes before the send began (a core it cleared, or one it is still catching up on), when it
// misses no more than it did then and gained at least the send's own bytes since. Plain logic, with
// no clock or worker of its own (lib/kept.ts runs it; test/kept.test.ts checks it).

export type PeerStatus = { key: string; connected: boolean; bytes: number; mirrored: number }

// Each blind peer's counts just before a send began, by its key
export type Baseline = Record<string, { bytes: number; mirrored: number }>

export const SETTLE_MS = 500 // the worker wrote the last piece: its end entry follows within this
export const MOST_MS = 10 * 60 * 1000 // a send is followed this long at most

const count = (value: unknown) => (Number.isFinite(value) ? Math.max(0, Number(value)) : 0)

// The worker's answer, read defensively: a list of { key, connected, bytes, mirrored }
export function peersOf(list: unknown): PeerStatus[] {
  if (!Array.isArray(list)) return []
  return list
    .filter((peer) => peer && typeof peer.key === 'string')
    .map((peer) => ({
      key: peer.key,
      connected: peer.connected === true,
      bytes: count(peer.bytes),
      mirrored: count(peer.mirrored)
    }))
}

export function baselineOf(peers: PeerStatus[]): Baseline {
  const base: Baseline = {}
  for (const peer of peers) base[peer.key] = { bytes: peer.bytes, mirrored: peer.mirrored }
  return base
}

// Does a blind peer connected to this device hold a send of `size` bytes, measured `base` before
// it began (null: not measured, so only a blind peer that holds everything does)
export function holds(peers: PeerStatus[], base: Baseline | null, size: number) {
  for (const peer of peers) {
    if (!peer.connected) continue
    const missing = peer.bytes - peer.mirrored
    if (missing <= 0) return true
    const before = base?.[peer.key]
    if (!before) continue
    const missedBefore = Math.max(0, before.bytes - before.mirrored)
    if (missing <= missedBefore && peer.mirrored - before.mirrored >= size) return true
  }
  return false
}

export type Followed = {
  at: number // when it was handed to the worker
  written: number | null // when the worker had written all of it, null while it still writes
  base: Baseline | null
  size: number // bytes of its own: the recording's pieces, the files'
}

// What becomes of a followed send at an answer of the worker's, asked at `asked` (now: when it
// came): 'held' a blind peer holds it; 'none' there are no blind peers to hold it (nothing to wait
// for); 'expired' followed for too long; 'wait' not yet. An answer asked before the send's end
// entry could be written says nothing of it yet
export function judge(
  item: Followed,
  peers: PeerStatus[],
  asked: number,
  now: number
): 'held' | 'none' | 'expired' | 'wait' {
  if (now - item.at >= MOST_MS) return 'expired'
  if (item.written === null || asked < item.written + SETTLE_MS) return 'wait'
  if (peers.length === 0) return 'none'
  return holds(peers, item.base, item.size) ? 'held' : 'wait'
}
