import * as bus from '../../worker/bus'
import { hold } from '../../navigation/hold'

// What the first run carries from one screen to the next, as the desktop's onboarding keeps it in
// its ctx.state: the name and the look, a removed device, a link. In memory only: a restart starts
// over, as the desktop's does. Since 0.0.4 (item 16, the desktop's 1.0.17) the first run shows no
// words and asks no quiz: the words stay in the worker until Settings → Recovery words asks for
// them, so nothing of them is ever here
export const flow: {
  name: string
  look: number
  removed: boolean // another device removed this one: the welcome says so
  // 1.0.12: who removed it and when, and whether Capy erased what it kept here (M3·d)
  removedBy: string | null
  removedAt: number | null
  erased: boolean
  otherWords: boolean // "Use other words" while waiting: back on the words, not the welcome
  link: string // the device link in Link to my account's field (a capy://device link opened Capy)
  linkStatus: Record<string, any> | null // the worker's last link-status
  fresh: boolean // Recovery went on without the other devices (start-fresh)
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

// Another device of yours removed this one, which forgot its words (5.0): the welcome says so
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

// Recovery's last card ("Recovery · Done", M4·e) holds the first run open once the words went, so
// the account that opens doesn't skip it; it lets go on Open Capy, or when the words open nothing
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
