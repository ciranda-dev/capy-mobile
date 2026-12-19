import * as bus from '../../worker/bus'
import { hold } from '../../navigation/hold'

export const flow: {
  name: string
  look: number
  removed: boolean
  removedBy: string | null
  removedAt: number | null
  erased: boolean
  otherWords: boolean
  link: string
  linkStatus: Record<string, any> | null
  fresh: boolean
} = {
  name: '',
  look: 0,
  removed: false,
  removedBy: null,
  removedAt: null,
  erased: false,
  otherWords: false,
  link: '',
  linkStatus: null,
  fresh: false
}

bus.on((message) => {
  if (message.type === 'device-removed') {
    flow.removed = true
    flow.removedBy = typeof message.by === 'string' ? message.by.slice(0, 100) : null
    flow.removedAt =
      typeof message.at === 'number' && Number.isFinite(message.at) ? message.at : null
    flow.erased = message.erased === true
  } else if (message.type === 'link-status' && typeof message.state === 'string') {
    flow.linkStatus = message
  }
})

let recovering: (() => void) | null = null

export function holdRecovery() {
  if (!recovering) recovering = hold()
}

export function releaseRecovery() {
  recovering?.()
  recovering = null
}

export const isRecovering = () => recovering !== null

export function resetFlow() {
  flow.name = ''
  flow.look = 0
}
