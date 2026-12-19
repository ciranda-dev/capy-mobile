import type { ScreenDef } from './types'

export const PRESENTATION = {
  push: 'card',
  sheet: 'modal',
  fullScreen: 'fullScreenModal',
  transparent: 'transparentModal'
} as const

// from iOS 26 a native back swipe from anywhere takes the touch before any PanResponder can claim it
export function screenOptions(screen: Pick<ScreenDef, 'presentation' | 'backFromEdge'>) {
  const presentation = PRESENTATION[screen.presentation ?? 'push']
  if (screen.backFromEdge) return { presentation, fullScreenGestureEnabled: false }
  return { presentation }
}
