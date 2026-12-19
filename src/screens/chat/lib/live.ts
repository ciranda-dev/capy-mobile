// A small keyed store for the chat's own state (a message's files, a clip's pieces, the sends on
// their way): values by key, a listener per key, and a hook that redraws only what reads that key.
// The rooms' state is src/store/rooms.ts; this is only what the chat alone keeps.
import { useCallback, useSyncExternalStore } from 'react'

export function keyed<T>() {
  const values = new Map<string, T>()
  const versions = new Map<string, number>()
  const listeners = new Map<string, Set<() => void>>()
  const all = new Set<() => void>()

  function bump(key: string) {
    versions.set(key, (versions.get(key) || 0) + 1)
    for (const fn of [...(listeners.get(key) || [])]) fn()
    for (const fn of [...all]) fn()
  }

  return {
    get: (key: string) => values.get(key),
    has: (key: string) => values.has(key),
    keys: () => [...values.keys()],
    set(key: string, value: T) {
      values.set(key, value)
      bump(key)
    },
    update(key: string, change: (value: T | undefined) => T) {
      values.set(key, change(values.get(key)))
      bump(key)
    },
    delete(key: string) {
      if (!values.delete(key)) return
      bump(key)
    },
    clear() {
      const keys = [...values.keys()]
      values.clear()
      for (const key of keys) bump(key)
    },
    onAny(fn: () => void) {
      all.add(fn)
      return () => {
        all.delete(fn)
      }
    },
    use(key: string | null): T | undefined {
      const subscribe = useCallback(
        (fn: () => void) => {
          if (!key) return () => {}
          let set = listeners.get(key)
          if (!set) listeners.set(key, (set = new Set()))
          set.add(fn)
          return () => {
            set!.delete(fn)
          }
        },
        [key]
      )
      const version = useCallback(() => (key ? versions.get(key) || 0 : 0), [key])
      useSyncExternalStore(subscribe, version)
      return key ? values.get(key) : undefined
    }
  }
}

// A value anyone can read and listen to (a flag, a list)
export function cell<T>(initial: T) {
  let value = initial
  let version = 0
  const listeners = new Set<() => void>()
  const subscribe = (fn: () => void) => {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  }
  return {
    get: () => value,
    set(next: T) {
      value = next
      version++
      for (const fn of [...listeners]) fn()
    },
    subscribe,
    use(): T {
      useSyncExternalStore(subscribe, () => version)
      return value
    }
  }
}
