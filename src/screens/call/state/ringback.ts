import { AccessibilityInfo } from 'react-native'
import * as calls from './calls'
import { media } from '../media'

const RINGBACK_FOR = 45000

const present = new Set<string>()
const recorders = new Set<string>()
let stopRingback: (() => void) | null = null
let ringbackTimer: ReturnType<typeof setTimeout> | null = null

export function startRingback(gaveUp: () => void) {
  stopRingback = media.tones.ringback()
  ringbackTimer = setTimeout(() => {
    endRingback()
    gaveUp()
  }, RINGBACK_FOR)
}

export function endRingback() {
  if (ringbackTimer) clearTimeout(ringbackTimer)
  ringbackTimer = null
  stopRingback?.()
  stopRingback = null
}

export function setPresent(list: calls.InCall[]) {
  recorders.clear()
  present.clear()
  for (const person of list) present.add(person.key)
}

export function chimeFor(keys: Set<string>) {
  for (const key of keys) if (!present.has(key)) media.tones.chime('join')
  for (const key of present) if (!keys.has(key)) media.tones.chime('leave')
  present.clear()
  for (const key of keys) present.add(key)
}

// someone who starts recording, or telling voices apart, is heard and announced, as on a computer
export function noticeFor(list: calls.InCall[], note: string) {
  const keys = list.flatMap((person) =>
    (['recording', 'studio', 'voices'] as const)
      .filter((kind) => person[kind])
      .map((kind) => person.key + ':' + kind)
  )
  const started = keys.some((key) => !recorders.has(key))
  recorders.clear()
  for (const key of keys) recorders.add(key)
  if (!started || !note) return
  media.tones.chime('record')
  AccessibilityInfo.announceForAccessibility(note)
}
