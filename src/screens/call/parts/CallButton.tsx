import { Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { Icon } from '../../../ui'
import { stage } from './colors'
import { useDevPress } from '../../../dev/press'

export function CallButton({
  icon,
  label,
  onPress,
  onLongPress,
  onPressOut,
  hint,
  kind,
  caret,
  onCaret,
  caretLabel,
  size = 54,
  selected
}: {
  icon: string
  label: string
  onPress: () => void
  onLongPress?: () => void
  onPressOut?: () => void
  hint?: string
  kind?: 'off' | 'on' | 'leave'
  caret?: string
  onCaret?: () => void
  caretLabel?: string
  size?: number
  selected?: boolean
}) {
  const theme = useTheme()
  useDevPress(label, onPress)
  const bg =
    kind === 'off'
      ? stage.off
      : kind === 'on'
        ? theme.accent
        : kind === 'leave'
          ? stage.leave
          : stage.button
  const pressedOf = (fill: string) =>
    kind === 'on'
      ? theme.btnPrimaryBgActive
      : kind === 'leave'
        ? theme.btnHangupBgActive
        : kind === 'off'
          ? stage.offPressed
          : fill === stage.button
            ? stage.buttonPressed
            : fill
  const fg =
    kind === 'off'
      ? stage.offText
      : kind === 'on'
        ? theme.onAccent
        : kind === 'leave'
          ? '#ffffff'
          : stage.buttonText
  return (
    <View>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={label}
        accessibilityHint={hint}
        accessibilityState={selected === undefined ? undefined : { selected }}
        onPress={onPress}
        onLongPress={onLongPress}
        onPressOut={onPressOut}
        delayLongPress={400}
        style={({ pressed }) => ({
          width: kind === 'leave' ? Math.round(size * 1.19) : size,
          height: size,
          borderRadius: kind === 'leave' ? Math.round(size / 2) : size / 2,
          backgroundColor: pressed ? pressedOf(bg) : bg,
          alignItems: 'center',
          justifyContent: 'center'
        })}
      >
        <Icon name={icon} color={fg} />
      </Pressable>
      {caret ? (
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={caretLabel || label}
          onPress={onCaret || onPress}
          hitSlop={8}
          style={{
            position: 'absolute',
            end: -2,
            bottom: -2,
            width: 18,
            height: 18,
            borderRadius: 9,
            backgroundColor: stage.caret,
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <Icon name={caret} size={10} color={stage.buttonText} />
        </Pressable>
      ) : null}
    </View>
  )
}
