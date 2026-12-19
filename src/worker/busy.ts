// What keeps Capy going a while after it leaves the screen (linger.ts): a message still on its way to
// the room, files being sent, rooms still coming over from another device, the moments after a
// message or a file reached the room, while its blocks go out to the people and the blind peers
// that keep it, and (0.0.4 item 9) a voice message, a video message or files that no blind peer
// holds yet, as the worker measures it (lib/kept.ts). Imported once, by App.tsx.
import { rooms, subscribe } from '../store/rooms'
import { pending } from '../screens/chat/lib/sends'
import { jobs } from '../screens/chat/lib/files'
import { busy as keptBusy, kept } from '../screens/chat/lib/kept'
import { lingerWhile } from './linger'
import { linger } from './worklet'

// After a send reaches the room: the worker replicates it from then on, and says nothing of when a
// peer has it, so this is time for it, not a measure of it
export const AFTER_SEND_MS = 15 * 1000

let lastSent = 0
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

// a send that leaves the list has reached the room (or failed: then this is a few seconds more)
const watch = () => {
  const now = sending()
  if (now < sendingBefore) lastSent = Date.now()
  sendingBefore = now
  linger.poke()
}
pending.onAny(watch)
jobs.onAny(watch)
kept.onAny(() => linger.poke())
subscribe(() => linger.poke())

lingerWhile(() => sending() > 0)
lingerWhile(keptBusy)
lingerWhile(() => Date.now() - lastSent < AFTER_SEND_MS)
lingerWhile(() => [...rooms.values()].some((room) => room.syncing))
