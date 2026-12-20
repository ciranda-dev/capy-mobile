import { rooms, subscribe } from '../store/rooms'
import { pending } from '../screens/chat/lib/sends'
import { jobs } from '../screens/chat/lib/files'
import { busy as keptBusy, kept } from '../screens/chat/lib/kept'
import { lingerWhile } from './linger'
import { linger } from './worklet'

export const AFTER_SEND_MS = 15 * 1000

let lastSent = -Infinity
let sendingBefore = 0

const sending = () => {
  let count = 0
  for (const key of pending.keys()) {
    count += (pending.get(key) || []).filter((item) => !item.failed).length
  }
  for (const key of jobs.keys()) {
    count += (jobs.get(key) || []).filter((job) => job.state === 'sending').length
  }
  return count
}

const watch = () => {
  const now = sending()
  if (now < sendingBefore) lastSent = performance.now()
  sendingBefore = now
  linger.poke()
}
pending.onAny(watch)
jobs.onAny(watch)
kept.onAny(() => linger.poke())
subscribe(() => linger.poke())

lingerWhile(() => sending() > 0)
lingerWhile(keptBusy)
lingerWhile(() => performance.now() - lastSent < AFTER_SEND_MS)
lingerWhile(() => [...rooms.values()].some((room) => room.syncing))
