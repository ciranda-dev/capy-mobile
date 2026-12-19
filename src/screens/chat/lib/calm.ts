// Reduce motion (iOS Settings → Accessibility → Motion, Android's Remove animations), read once and
// followed, for the chat's jumps and their glow (lib/jump.ts): one listener for every row, which
// asks it only when a glow starts
import { AccessibilityInfo } from 'react-native'

let calm = false
let started = false

export function followCalm() {
  if (started) return
  started = true
  AccessibilityInfo.isReduceMotionEnabled()
    .then((on) => {
      calm = on
    })
    .catch(() => {})
  AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => {
    calm = on
  })
}

export function isCalm() {
  followCalm()
  return calm
}
