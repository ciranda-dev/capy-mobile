/* global __DEV__ */
import { useEffect, useRef } from 'react'

const handlers = new Map<string, (() => void)[]>()

export function useDevPress(label: string | undefined, onPress: (() => void) | undefined | null) {
  const latest = useRef(onPress)
  latest.current = onPress
  const on = !!onPress
  useEffect(() => {
    if (!__DEV__ || !label || !on) return
    const run = () => latest.current?.()
    const list = handlers.get(label) ?? []
    list.push(run)
    handlers.set(label, list)
    return () => {
      const now = handlers.get(label) ?? []
      const at = now.lastIndexOf(run)
      if (at !== -1) now.splice(at, 1)
      if (now.length === 0) handlers.delete(label)
    }
  }, [label, on])
}

export function devPress(label: string, nth = 0) {
  if (!__DEV__) return false
  const list = handlers.get(label) ?? []
  const run = list[list.length - 1 - nth]
  if (!run) {
    console.warn(`dev press: nothing on screen is "${label}" (${[...handlers.keys()].join(' | ')})`)
    return false
  }
  run()
  return true
}

export function devPresses(labels: string[], times = 1, every = 150): Promise<number> {
  if (!__DEV__ || labels.length === 0) return Promise.resolve(0)
  let landed = 0
  let step = 0
  const total = Math.max(1, times) * labels.length
  return new Promise((resolve) => {
    const next = () => {
      if (step >= total) return resolve(landed)
      const label = labels[step % labels.length]
      step++
      const list = handlers.get(label) ?? []
      const run = list[list.length - 1]
      if (run) {
        landed++
        run()
      }
      setTimeout(next, Math.max(0, every))
    }
    next()
  })
}
