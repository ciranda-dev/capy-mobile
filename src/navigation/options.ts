import type { ScreenDef } from './types'

export const PRESENTATION = {
  push: 'card',
  sheet: 'modal',
  fullScreen: 'fullScreenModal',
  transparent: 'transparentModal'
} as const

// from iOS 26 a native back swipe from anywhere takes the touch before any PanResponder can claim it
// thawed: a frozen screen whose store wakes it makes the stack re-render thousands of times a second
export function screenOptions(
  screen: Pick<ScreenDef, 'presentation' | 'backFromEdge'>,
  thawed = false
) {
  const options: {
    presentation: (typeof PRESENTATION)[keyof typeof PRESENTATION]
    fullScreenGestureEnabled?: boolean
    freezeOnBlur?: boolean
  } = { presentation: PRESENTATION[screen.presentation ?? 'push'] }
  if (screen.backFromEdge) options.fullScreenGestureEnabled = false
  if (thawed) options.freezeOnBlur = false
  return options
}
