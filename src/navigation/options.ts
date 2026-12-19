// What the stack (Navigator.tsx) gives each screen from its ScreenDef: how it comes in, and where
// its back swipe starts. Plain, so test/screen-options.test.ts runs it.
import type { ScreenDef } from './types'

export const PRESENTATION = {
  push: 'card',
  sheet: 'modal',
  fullScreen: 'fullScreenModal',
  transparent: 'transparentModal'
} as const

// From iOS 26 a pushed screen goes back with a swipe right that starts anywhere on it: UIKit's
// interactiveContentPopGestureRecognizer, which react-native-screens turns on there unless
// `fullScreenGestureEnabled` is false (native-stack's docs: "On iOS 26 and up: `true` by default").
// It is a native recognizer: it takes the touch from React Native as it begins (RNSScreenStack
// cancelTouchesInParent), before a row's PanResponder can claim it, and no JavaScript responder can
// refuse it. A screen whose content takes sideways drags (`backFromEdge`: the chat's swipe to reply,
// a voice message's waveform) keeps the back swipe at the screen's edge, as iOS 18 has it; the
// others keep the system's default. Android has no such gesture: the option is iOS only
export function screenOptions(screen: Pick<ScreenDef, 'presentation' | 'backFromEdge'>) {
  const presentation = PRESENTATION[screen.presentation ?? 'push']
  if (screen.backFromEdge) return { presentation, fullScreenGestureEnabled: false }
  return { presentation }
}
