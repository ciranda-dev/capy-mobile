// edge to edge, Android's window doesn't resize for the keyboard and a Modal is a window of its own
import { useCallback, useEffect, useState } from 'react'
import { Keyboard, Platform } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { requireOptionalNativeModule } from 'expo-modules-core'

const native =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<{ lift(on: boolean): boolean }>('CapyKeyboard')
    : null

export const lifts = native !== null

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
