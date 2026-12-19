type Fn<T extends any[]> = (...args: T) => void

export function emitter<T extends any[]>() {
  const set = new Set<Fn<T>>()
  return {
    on(fn: Fn<T>) {
      set.add(fn)
      return () => {
        set.delete(fn)
      }
    },
    emit(...args: T) {
      for (const fn of set) {
        try {
          fn(...args)
        } catch (err) {
          console.error('media listener', err)
        }
      }
    }
  }
}
