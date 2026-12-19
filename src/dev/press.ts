/* global __DEV__ */
// Dev builds only: a press with no tap. A simulator can't be tapped from a script on this Mac (no
// accessibility access for one), so the kit's controls a check needs (Button, IconButton,
// ChoiceRow, the keypad, a Settings row) put their press under what VoiceOver says of them while
// they're on screen, and the dev link capy://dev/press?label=<that>&nth=<n> presses the last one
// (or the nth from the last) that is mounted and on (src/navigation/Navigator.tsx useDevLinks).
// Release builds register nothing, and dev links don't run there.
import { useEffect, useRef } from 'react'

const handlers = new Map<string, (() => void)[]>()

// Registers onPress under label while the component is mounted; a control that is off (no
// onPress, disabled) registers nothing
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

// Presses the nth (0: the last mounted) control under label; false when there is none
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

// A finger faster than any script's taps (0.0.2: the "+" menu opened again while it slid away):
// presses each of labels in turn, `every` ms apart, `times` rounds; a label not on screen at its
// turn is skipped. Resolves with how many presses landed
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
