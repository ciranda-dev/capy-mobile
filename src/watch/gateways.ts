const HTTPS = /^https:\/\/\S+$/
const TOPIC = /^[0-9a-f]{64}$/

export type OrgView = {
  orgId?: unknown
  watchGateway?: unknown
  network?: { blindPeers?: { key?: unknown }[] } | null
  rooms?: { topic?: unknown }[]
}

export type Gateways = { orgs: { gateway: string; blindPeers: string[]; rooms: string[] }[] }

const strings = (list: unknown[], ok: (s: string) => boolean) =>
  list.filter((item): item is string => typeof item === 'string' && ok(item))

// what the watch takes (capy-watch setGateways): each organization with its own gateway, and its rooms by discovery key
export function gatewaysOf(orgs: OrgView[]): Gateways {
  const out: Gateways = { orgs: [] }
  for (const org of orgs) {
    const gateway = org.watchGateway
    if (typeof gateway !== 'string' || !HTTPS.test(gateway)) continue
    const rooms = strings(
      (Array.isArray(org.rooms) ? org.rooms : []).map((room) => room?.topic),
      (topic) => TOPIC.test(topic)
    )
    if (rooms.length === 0) continue
    const peers = Array.isArray(org.network?.blindPeers) ? org.network.blindPeers : []
    const blindPeers = strings(
      peers.map((peer) => peer?.key),
      (key) => key.length > 0
    )
    out.orgs.push({ gateway, blindPeers, rooms })
  }
  return out
}
