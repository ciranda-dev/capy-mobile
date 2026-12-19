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
