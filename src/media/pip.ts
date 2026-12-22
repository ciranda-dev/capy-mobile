import { useSyncExternalStore } from 'react'
import { Platform } from 'react-native'
import { native } from './native'
import { setWant } from './wants'

export type PipShows = { stream: string | null; name: string; wide: boolean; recording: string }

const WANT = -1
const TALL = { width: 360, height: 640 }
const WIDE = { width: 640, height: 360 }

let inPip = false
let shown: PipShows | null = null
let wanted: { stream: string; wide: boolean } | null = null
let wired = false
const listeners = new Set<() => void>()

export function setPip(shows: PipShows | null) {
  if (!native?.setPip) return
  wire()
  shown = shows
  want()
  native.setPip(
    shows !== null,
    shows?.stream ?? null,
    shows?.name ?? '',
    shows?.wide === true,
    shows?.recording ?? ''
  )
}

export const pipShown = () => inPip

// iOS draws its small window natively, so no VideoView asks for that stream while it is up
function want() {
  const next =
    Platform.OS === 'ios' && inPip && shown?.stream
      ? { stream: shown.stream, wide: shown.wide }
      : null
  if (next?.stream === wanted?.stream && next?.wide === wanted?.wide) return
  if (wanted) setWant(wanted.stream, WANT, null)
  if (next) setWant(next.stream, WANT, next.wide ? WIDE : TALL)
  wanted = next
}

function wire() {
  if (wired || !native?.setPip) return
  wired = true
  native.addListener('onPip', ({ on }: { on: boolean }) => {
    inPip = on === true
    want()
    for (const fn of listeners) fn()
  })
}

function subscribe(fn: () => void) {
  wire()
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function usePip(): boolean {
  return useSyncExternalStore(subscribe, () => inPip)
}
