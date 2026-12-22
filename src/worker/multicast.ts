import type { Message } from './bus'
import { multicastLock as lock } from './native'

export const multicast = lock !== null

// the worker may search from its first line, before its first message arrives
let searching = true
let suspended = false

// Android's Wi-Fi drops the multicast the worker searches with unless the lock is held
export function followSearch(message: Message) {
  if (message.type === 'nearby') {
    // no fields: not on the local network; failed: no search
    searching = message.nodes !== undefined && message.failed !== true
  } else if (message.type === 'worker-failed') {
    return endSearch()
  } else if (message.type === 'suspended') {
    suspended = true
  } else if (message.type === 'resumed') {
    suspended = false
  } else {
    return
  }
  holdIfSearching()
}

// the worklet resumes as Capy comes to the front, seconds before the worker says it is back
export function followApp(state: string) {
  if (state !== 'active') return
  suspended = false
  holdIfSearching()
}

export function endSearch() {
  searching = false
  holdIfSearching()
}

export function holdIfSearching() {
  try {
    if (searching && !suspended) lock?.hold()
    else lock?.release()
  } catch (err) {
    console.error('multicast lock:', err)
  }
}
