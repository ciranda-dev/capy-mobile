const HTTPS = /^https:\/\/\S+$/
const TOPIC = /^[0-9a-f]{64}$/
const MAX_LABEL = 256
const MAX_ORGS = 64
const MAX_ROOMS = 4096

export type OrgView = {
  orgId?: unknown
  name?: unknown
  watchGateway?: unknown
  network?: { blindPeers?: { key?: unknown }[] } | null
  rooms?: { topic?: unknown }[]
  shared?: { topic?: unknown; host?: unknown; state?: unknown }[]
}

type Named = { id?: string; name?: string; rooms: string[]; hosts?: Record<string, string> }
export type Gateways = {
  orgs: (Named & { gateway: string; blindPeers: string[] })[]
  others: Named[]
}

const strings = (list: unknown[], ok: (s: string) => boolean) =>
  list.filter((item): item is string => typeof item === 'string' && ok(item))

const label = (text: unknown) =>
  typeof text === 'string' && text.length > 0 && text.length <= MAX_LABEL ? text : null

// capy-watch's setGateways: an organization with no gateway goes in others, which a watch from before them skips
export function gatewaysOf(orgs: OrgView[]): Gateways {
  const out: Gateways = { orgs: [], others: [] }
  const ownOf = (org: OrgView) =>
    strings(
      (Array.isArray(org.rooms) ? org.rooms : []).map((room) => room?.topic),
      (topic) => TOPIC.test(topic)
    )
  // a room goes once: under the organization that has it, else under the first one it is shared with
  const placed = new Set(orgs.flatMap(ownOf))
  for (const org of orgs) {
    const rooms = ownOf(org)
    // a room another organization shares with this one goes with this one's rooms, labelled with its host's name
    const hosts: Record<string, string> = {}
    for (const room of Array.isArray(org.shared) ? org.shared : []) {
      const topic = room?.state === 'joined' ? room.topic : null
      const host = label(room?.host)
      if (typeof topic !== 'string' || !TOPIC.test(topic) || !host || placed.has(topic)) continue
      placed.add(topic)
      hosts[topic] = host
      rooms.push(topic)
    }
    const id = label(org.orgId)
    const name = label(org.name)
    const named: Named = id && name ? { id, name, rooms } : { rooms }
    if (Object.keys(hosts).length > 0) named.hosts = hosts
    const gateway = org.watchGateway
    if (typeof gateway !== 'string' || !HTTPS.test(gateway)) {
      if (named.id) out.others.push(named)
      continue
    }
    if (rooms.length === 0 && !named.id) continue
    const peers = Array.isArray(org.network?.blindPeers) ? org.network.blindPeers : []
    const blindPeers = strings(
      peers.map((peer) => peer?.key),
      (key) => key.length > 0
    )
    out.orgs.push({ ...named, gateway, blindPeers, rooms })
  }
  return capped(out)
}

// the watch refuses a whole map over its limits: the gateways are kept first, then the names
function capped({ orgs, others }: Gateways): Gateways {
  let rooms = 0
  const fits = (org: Named) => {
    if (rooms + org.rooms.length > MAX_ROOMS) return false
    rooms += org.rooms.length
    return true
  }
  const kept = orgs.slice(0, MAX_ORGS).filter(fits)
  return { orgs: kept, others: others.slice(0, MAX_ORGS - kept.length).filter(fits) }
}
