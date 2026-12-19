// A small store of the call area's own state (what the stage, the panel and the live call
// session hold; the rooms' state is src/store/rooms.ts): a revision that every change bumps, so a
// screen re-renders through useSyncExternalStore, as src/store/rooms.ts does
import { useSyncExternalStore } from 'react'
import * as perf from '../../../lib/perf'

// name: how the load lines of src/lib/perf.ts count its changes
export function createSignal(name = '') {
  let rev = 0
  const listeners = new Set<() => void>()
  const subscribe = (fn: () => void) => {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  }
  const revision = () => rev
  return {
    changed() {
      rev++
      if (name) perf.count('signal', name, 0)
      for (const fn of [...listeners]) {
        try {
          fn()
        } catch (err) {
          console.error('call listener', err)
        }
      }
    },
    subscribe,
    revision,
    use() {
      return useSyncExternalStore(subscribe, revision)
    }
  }
}
