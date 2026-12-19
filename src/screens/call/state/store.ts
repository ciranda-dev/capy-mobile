import { useSyncExternalStore } from 'react'
import * as perf from '../../../lib/perf'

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
