// A short line at the bottom of the screen (mobile.css .snack: a Material snackbar on Android, a
// quiet card on iOS), with one action at most: what the desktop says in a toast ("You're already in
// this room", "You're in Design · Open", "Invite copied"). Mounted once over every screen as one of
// the rooms area's overlays; snack() from anywhere shows one, the newest replacing the one before.
import { useEffect, useState } from 'react'
import { AccessibilityInfo, Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { T } from '../../../ui'
import { useTheme } from '../../../theme/theme'

type Snack = { text: string; action?: { label: string; run: () => void }; duration?: number }

let show: ((snack: Snack | null) => void) | null = null
let pending: Snack | null = null

export function snack(text: string, options: Omit<Snack, 'text'> = {}) {
  const next = { text, ...options }
  AccessibilityInfo.announceForAccessibility(text)
  if (show) show(next)
  else pending = next
}

export function SnackOverlay() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const [current, setCurrent] = useState<Snack | null>(null)
  useEffect(() => {
    show = setCurrent
    if (pending) {
      setCurrent(pending)
      pending = null
    }
    return () => {
      show = null
    }
  }, [])
  useEffect(() => {
    if (!current) return
    const timer = setTimeout(() => setCurrent(null), current.duration ?? 4000)
    return () => clearTimeout(timer)
  }, [current])
  if (!current) return null
  const android = theme.android
  return (
    <View
      pointerEvents='box-none'
      style={{
        position: 'absolute',
        left: 16,
        right: 16,
        bottom: insets.bottom + (android ? 90 : 100)
      }}
    >
      <View
        accessibilityLiveRegion='polite'
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingVertical: 12,
          paddingHorizontal: 16,
          borderRadius: android ? 8 : 14,
          backgroundColor: android ? '#ece9f7' : theme.surfaceRaised,
          borderWidth: android ? 0 : 1,
          borderColor: theme.borderStrong,
          shadowColor: '#000',
          shadowOpacity: 0.35,
          shadowRadius: 24,
          shadowOffset: { width: 0, height: 12 },
          elevation: 8
        }}
      >
        <T size={14} color={android ? '#1d1a2b' : theme.text} style={{ flex: 1 }}>
          {current.text}
        </T>
        {current.action ? (
          <Pressable
            accessibilityRole='button'
            hitSlop={10}
            onPress={() => {
              const run = current.action!.run
              setCurrent(null)
              run()
            }}
          >
            <T size={14} weight={700} color={android ? '#6c3fd0' : theme.accent}>
              {current.action.label}
            </T>
          </Pressable>
        ) : null}
      </View>
    </View>
  )
}
