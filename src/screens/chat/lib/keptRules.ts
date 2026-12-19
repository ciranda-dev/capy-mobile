export type PeerStatus = { key: string; connected: boolean; bytes: number; mirrored: number }

export type Baseline = Record<string, { bytes: number; mirrored: number }>

export const SETTLE_MS = 500
export const MOST_MS = 10 * 60 * 1000

const count = (value: unknown) => (Number.isFinite(value) ? Math.max(0, Number(value)) : 0)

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
  at: number
  written: number | null
  base: Baseline | null
  size: number
}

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
