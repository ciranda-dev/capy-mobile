import * as bus from '../worker/bus'
import { native } from './native'
import { gatewaysOf, type OrgView } from './gateways'

const orgs = new Map<string, OrgView>()
let sent = ''
let started = false

function say() {
  const json = JSON.stringify(gatewaysOf([...orgs.values()]))
  if (json === sent || !native) return
  sent = json
  native.setGateways(json).catch(() => {
    sent = ''
  })
}

// the organizations' snapshots the window already gets, turned into the watch's map each time one changes
export function startWatchGateways() {
  if (started || !native) return
  started = true
  bus.on((message) => {
    if (message.type === 'identity') {
      if (message.state === 'ready' && message.enterprise === true) bus.send({ type: 'get-orgs' })
      if (message.state !== 'ready') {
        orgs.clear()
        say()
      }
    } else if (message.type === 'orgs' && Array.isArray(message.orgs)) {
      const ids = new Set(
        message.orgs.map((org: any) => org?.id).filter((id: unknown) => typeof id === 'string')
      )
      for (const id of orgs.keys()) if (!ids.has(id)) orgs.delete(id)
      for (const id of ids) bus.send({ type: 'get-org', orgId: id })
      say()
    } else if (
      (message.type === 'org' || message.type === 'org-changed') &&
      typeof message.orgId === 'string'
    ) {
      orgs.set(message.orgId, message as OrgView)
      say()
    }
  })
}
