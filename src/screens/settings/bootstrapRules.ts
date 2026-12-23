// HyperDHT takes its bootstrap nodes only when it starts, so saved nodes wait for the next start

export type Mode = 'public' | 'private' | 'nearby'
export type Bootstrap = { nodes: string[]; mode: Mode; restart: boolean }
export type Reach = { state: 'none' | 'checking' | 'ok' | 'down'; ms: number | null }
export type Refusal = 'invalid-node' | 'too-many-nodes' | 'no-nodes' | 'no-multicast' | 'failed'

export const MAX_NODES = 16
export const NOT_TESTED: Reach = { state: 'none', ms: null }

export function bootstrapOf(message: unknown): Bootstrap | null {
  const reply = message as { type?: unknown; nodes?: unknown; mode?: unknown; restart?: unknown }
  if (!reply || reply.type !== 'bootstrap' || !Array.isArray(reply.nodes)) return null
  const listed = reply.nodes.filter(
    (node): node is string => typeof node === 'string' && node.length > 0 && node.length <= 300
  )
  const nodes = [...new Set(listed)].slice(0, MAX_NODES)
  return {
    nodes,
    mode:
      reply.mode === 'nearby'
        ? 'nearby'
        : nodes.length > 0 && reply.mode === 'private'
          ? 'private'
          : 'public',
    restart: reply.restart === true
  }
}

export function reachOf(message: unknown): { node: string; reach: Reach } | null {
  const reply = message as { type?: unknown; node?: unknown; reachable?: unknown; ms?: unknown }
  if (!reply || reply.type !== 'bootstrap-node' || typeof reply.node !== 'string') return null
  if (reply.reachable !== true) return { node: reply.node, reach: { state: 'down', ms: null } }
  const ms =
    typeof reply.ms === 'number' && Number.isFinite(reply.ms) && reply.ms >= 0
      ? Math.round(reply.ms)
      : null
  return { node: reply.node, reach: { state: 'ok', ms } }
}

export function keepListed(reaches: Record<string, Reach>, nodes: string[]) {
  const kept: Record<string, Reach> = {}
  for (const node of nodes) if (reaches[node]) kept[node] = reaches[node]
  return kept
}

export function refusalOf(err: unknown): Refusal {
  const code = (err as { reply?: { code?: unknown } } | null)?.reply?.code
  return code === 'invalid-node' || code === 'too-many-nodes' || code === 'no-nodes'
    ? code
    : 'failed'
}

// the local network is a mode that needs no node, the private DHT still does; one saved without
// multicast stays shown, so the public network can be picked again
export function sectionOf(bootstrap: Bootstrap | null, multicast: boolean) {
  const count = bootstrap?.nodes.length ?? 0
  const mode = bootstrap?.mode ?? 'public'
  const nearbyOn = multicast || mode === 'nearby'
  return {
    shown: bootstrap !== null,
    count,
    empty: bootstrap !== null && count === 0,
    modesOn: count > 0 || nearbyOn,
    privateOn: count > 0,
    nearbyOn,
    mode,
    restart: bootstrap?.restart === true
  }
}

export function asksPrivate(text: string, mode: Mode) {
  return mode !== 'private' && text.split(/[\s,]+/).find(Boolean) === 'private'
}

// the worker refuses the word alone, so only a line with a node asks
export function asksNearby(text: string, mode: Mode) {
  const words = text.split(/[\s,]+/).filter(Boolean)
  return mode !== 'nearby' && words[0] === 'nearby' && words.length > 1
}

export const sendable = (text: string) => text.trim().length > 0
