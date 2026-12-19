// The PIN's six cells and Capy's own keypad (so the system keyboard never
// covers the screen and nothing shifts). The digits live only in the screen that draws these, and
// only until they go to the lock module (src/lock/pin.ts); the cells show dots, never digits. Both
// stay left to right in Arabic (digits).
import { Pressable, View } from 'react-native'
import * as Haptics from 'expo-haptics'
import { useTheme } from '../theme/theme'
import { t } from '../i18n'
import { T } from './Text'
import { Icon } from './Icon'
import { useDevPress } from '../dev/press'

export const PIN_LENGTH = 6

// .pin: six cells 44 × 52, the next one lit; red when wrong, quiet while a wait runs
export function PinCells({ count, wrong, off }: { count: number; wrong?: boolean; off?: boolean }) {
  const theme = useTheme()
  return (
    <View
      accessible
      accessibilityLabel={t('PIN, {n} of 6 digits', { n: count })}
      style={{ flexDirection: 'row', gap: 10, direction: 'ltr' }}
    >
      {Array.from({ length: PIN_LENGTH }, (_, i) => {
        const next = i === count && !off && !wrong
        return (
          <View
            key={i}
            style={{
              width: 44,
              height: 52,
              borderRadius: 12,
              borderWidth: next ? 2 : 1,
              borderColor: wrong
                ? theme.dangerStrong
                : next
                  ? theme.accent
                  : off
                    ? theme.border
                    : theme.inputLine,
              backgroundColor: off ? theme.surface : theme.inputBg,
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            {i < count ? (
              <View
                style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: theme.text }}
              />
            ) : null}
          </View>
        )
      })}
    </View>
  )
}

const LETTERS = ['', 'ABC', 'DEF', 'GHI', 'JKL', 'MNO', 'PQRS', 'TUV', 'WXYZ']
const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] // a fixed list: the hooks' order

// .keypad: 3 × 4 keys of 68, the biometric key bottom-left (when there is one), delete
// bottom-right. off: a wait runs, nothing is taken
export function Keypad({
  onDigit,
  onDelete,
  bio,
  onBio,
  off
}: {
  onDigit: (digit: string) => void
  onDelete: () => void
  bio?: 'face' | 'finger' | null
  onBio?: () => void
  off?: boolean
}) {
  const theme = useTheme()
  const tap = () => Haptics.selectionAsync().catch(() => {})
  // Dev builds: capy://dev/keys?digits=… presses these (src/dev/press.ts)
  for (const digit of DIGITS) {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useDevPress('Keypad ' + digit, off ? null : () => onDigit(digit))
  }
  const key = (digit: string, letters: string) => (
    <Pressable
      key={digit}
      accessibilityRole='button'
      accessibilityLabel={digit}
      accessibilityState={{ disabled: !!off }}
      disabled={off}
      onPress={() => {
        tap()
        onDigit(digit)
      }}
      style={({ pressed }) => ({
        width: 68,
        height: 68,
        borderRadius: 34,
        backgroundColor: pressed && !off ? theme.btn2BgActive : theme.surface2,
        alignItems: 'center',
        justifyContent: 'center'
      })}
    >
      <T size={28} weight={500} color={off ? theme.text4 : theme.text} lineHeight={32}>
        {digit}
      </T>
      {letters ? (
        <T size={9} weight={600} color={theme.text4} lineHeight={11} style={{ letterSpacing: 1.2 }}>
          {letters}
        </T>
      ) : null}
    </Pressable>
  )
  const side = (name: string, label: string, onPress?: () => void, disabled?: boolean) => (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled || !onPress}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 68,
        height: 68,
        borderRadius: 34,
        backgroundColor: pressed && !disabled ? theme.btn2BgActive : 'transparent',
        alignItems: 'center',
        justifyContent: 'center'
      })}
    >
      <Icon name={name} size={26} color={disabled ? theme.text4 : theme.text2} />
    </Pressable>
  )
  const rows = [
    ['1', '2', '3'],
    ['4', '5', '6'],
    ['7', '8', '9']
  ]
  return (
    <View style={{ gap: 10, direction: 'ltr', marginTop: 4 }}>
      {rows.map((row) => (
        <View key={row[0]} style={{ flexDirection: 'row', gap: 22 }}>
          {row.map((digit) => key(digit, LETTERS[Number(digit) - 1]))}
        </View>
      ))}
      <View style={{ flexDirection: 'row', gap: 22 }}>
        {bio && onBio ? (
          side(bio, bio === 'face' ? t('Use Face ID') : t('Use fingerprint'), onBio)
        ) : (
          <View style={{ width: 68, height: 68 }} />
        )}
        {key('0', '')}
        {side('backspace', t('Delete'), onDelete, off)}
      </View>
    </View>
  )
}
