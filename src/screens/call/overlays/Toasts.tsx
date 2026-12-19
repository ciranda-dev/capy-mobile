// The call's short notices (state/toast.ts), over whatever screen is up: a quiet card near the
// bottom (the platform's snackbar on Android, mobile.css .snack), read out politely
import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../../../theme/theme'
import { T } from '../../../ui'
import { signal, toasts } from '../state/toast'

export function Toasts() {
  signal.use()
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const items = toasts()
  if (items.length === 0) return null
  return (
    <View
      pointerEvents='none'
      style={{ position: 'absolute', left: 16, right: 16, bottom: insets.bottom + 96, gap: 8 }}
      accessibilityLiveRegion='polite'
    >
      {items.map((item) => (
        <View
          key={item.id}
          style={{
            paddingVertical: 12,
            paddingHorizontal: 16,
            borderRadius: theme.android ? 8 : 14,
            backgroundColor: theme.android ? '#ece9f7' : theme.surfaceRaised,
            borderWidth: theme.android ? 0 : 1,
            borderColor: theme.borderStrong,
            shadowColor: '#000',
            shadowOpacity: 0.35,
            shadowRadius: 18,
            shadowOffset: { width: 0, height: 8 },
            elevation: 8
          }}
        >
          <T size={14} color={theme.android ? '#1d1a2b' : theme.text}>
            {item.text}
          </T>
        </View>
      ))}
    </View>
  )
}
