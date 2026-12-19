// The keyboard on Android, for a screen or a sheet with a field at its bottom. Edge to edge (React
// Native 0.83, edgeToEdgeEnabled) the activity's window no longer resizes for the keyboard, and a
// Modal is a window of its own, so a field at the bottom stayed under the keyboard.
//
// A screen (the chat's and a thread's composer, the check-in, the meeting editor) asks Android
// itself to lift the app's content above the keyboard while it is on screen (useKeyboardLift,
// modules/capy-keyboard): the screen is laid out above the keyboard as the keyboard opens, on the
// UI thread. Before 0.0.3 the screen padded itself in JavaScript by the height React Native says
// in keyboardDidShow, and that left the field under the keyboard for as long as the JavaScript
// thread was busy (a phone catching up with its rooms: the 0.0.2 tester typed blind) and kept a
// height read once for as long as the keyboard stayed.
//
// A sheet (a Modal, a window of its own, which the lift doesn't reach) still pads itself
// (useKeyboardInset), as does a screen in a build without the module (a newer bundle on an older
// app): the keyboard's own height while it shows and 0 once it's gone. React Native says the
// keyboard's height above the navigation bar, and edge to edge the screen runs under that bar too,
// so its inset is added. iOS keeps KeyboardAvoidingView: 0 here.
import { useCallback, useEffect, useState } from 'react'
import { Keyboard, Platform } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { requireOptionalNativeModule } from 'expo-modules-core'

const native =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<{ lift(on: boolean): boolean }>('CapyKeyboard')
    : null

// Whether Android lifts the screens itself in this build
export const lifts = native !== null

// The screens that asked for the lift and are on screen now: a thread opened from the chat asks
// before or after the chat lets go, and the content stays lifted through it
let asking = 0
function ask(delta: number) {
  asking = Math.max(0, asking + delta)
  try {
    native?.lift(asking > 0)
  } catch {}
}

export function useKeyboardInset(on = true) {
  const [height, setHeight] = useState(0)
  const bottom = useSafeAreaInsets().bottom
  useEffect(() => {
    if (Platform.OS !== 'android' || !on) return
    const show = Keyboard.addListener('keyboardDidShow', (event) =>
      setHeight(Math.max(0, Number(event?.endCoordinates?.height) || 0))
    )
    const hide = Keyboard.addListener('keyboardDidHide', () => setHeight(0))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [on])
  return on && height > 0 ? height + bottom : 0
}

// A screen with a field at its bottom: Android lifts the app above the keyboard while the screen
// is on screen (focused), and the padding the screen still has to add itself is returned: none,
// or in a build without the module the keyboard's height as useKeyboardInset says it
export function useKeyboardLift() {
  const inset = useKeyboardInset(!lifts)
  useFocusEffect(
    useCallback(() => {
      if (!lifts) return
      ask(1)
      return () => ask(-1)
    }, [])
  )
  return lifts ? 0 : inset
}
