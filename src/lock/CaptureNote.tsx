// The line a words screen shows in the place of its Reveal (src/lock/capture.ts): while the screen
// is recorded or shared, or after a screenshot taken while the words showed. An opaque box, so it
// reads over the hidden grid, inside the overlay that is already there, so nothing moves.
import { View } from 'react-native'
import { T } from '../ui'
import { useTheme } from '../theme/theme'

export function CaptureNote({ text, warn = false }: { text: string; warn?: boolean }) {
  const theme = useTheme()
  return (
    <View
      accessibilityLiveRegion='polite'
      style={{
        marginHorizontal: 16,
        marginBottom: 10,
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderRadius: 12,
        backgroundColor: warn ? theme.warningSoft : theme.surface,
        borderWidth: 1,
        borderColor: warn ? theme.warning : theme.border
      }}
    >
      <T size={13.5} align='center' lineHeight={19} color={warn ? theme.warning : theme.text2}>
        {text}
      </T>
    </View>
  )
}
