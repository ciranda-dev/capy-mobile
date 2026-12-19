// A button held for a moment (the desktop's .ob-reveal and .words__reveal: "Hold to reveal", and
// every other hold). While it is held a fill runs across it from the start, the same time the hold
// takes (650 ms, the desktop's), the button pressed a little; let go early and the fill drains
// back and nothing happens; held to the end, a haptic tick and the act. With "Reduce motion" on,
// nothing slides: the button only darkens while held and the fill shows whole at the end
import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, View } from 'react-native'
import * as Haptics from 'expo-haptics'
import { useTheme } from '../theme/theme'
import { rtl, t } from '../i18n'
import { T } from './Text'
import { Icon } from './Icon'
import { BUTTON_SIZES } from './Button'
import { useDevPress } from '../dev/press'

export const HOLD_MS = 650 // how long a hold has to be held (the desktop's)

export function HoldButton({
  label,
  icon,
  onHold,
  holdMs = HOLD_MS,
  disabled,
  accessibilityLabel,
  xl
}: {
  label: string
  icon?: string
  onHold: () => void
  holdMs?: number
  disabled?: boolean
  accessibilityLabel?: string
  xl?: boolean
}) {
  const theme = useTheme()
  const size = BUTTON_SIZES[xl ? 'xl' : 'md']
  const fill = useRef(new Animated.Value(0)).current
  const press = useRef(new Animated.Value(0)).current
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [holding, setHolding] = useState(false)
  const [calm, setCalm] = useState(false)
  const latest = useRef(onHold)
  latest.current = onHold
  // Dev builds: capy://dev/press?label=<label> does the hold (a script can't hold a finger down)
  useDevPress(accessibilityLabel ?? label, disabled ? null : onHold)

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(setCalm)
      .catch(() => {})
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setCalm)
    return () => {
      sub.remove()
      if (timer.current) clearTimeout(timer.current)
    }
  }, [])

  const start = () => {
    if (disabled || timer.current) return
    setHolding(true)
    fill.stopAnimation()
    if (calm) {
      fill.setValue(0)
    } else {
      Animated.timing(fill, {
        toValue: 1,
        duration: holdMs,
        easing: Easing.linear,
        useNativeDriver: true
      }).start()
      Animated.timing(press, { toValue: 1, duration: 120, useNativeDriver: true }).start()
    }
    timer.current = setTimeout(() => {
      timer.current = null
      setHolding(false)
      fill.setValue(1)
      press.setValue(0)
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      latest.current()
    }, holdMs)
  }
  // Let go early: the fill drains back and the hold is forgotten
  const stop = () => {
    if (!timer.current) return
    clearTimeout(timer.current)
    timer.current = null
    setHolding(false)
    fill.stopAnimation()
    Animated.timing(fill, {
      toValue: 0,
      duration: calm ? 0 : 160,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true
    }).start()
    Animated.timing(press, { toValue: 0, duration: 120, useNativeDriver: true }).start()
  }

  const ink = disabled ? theme.btnPrimaryInkOff : theme.onAccent
  return (
    <Animated.View
      style={{
        transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.97] }) }]
      }}
    >
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityHint={t('Hold for a moment')}
        accessibilityState={{ disabled: !!disabled }}
        disabled={disabled}
        onPressIn={start}
        onPressOut={stop}
        style={[
          styles.base,
          {
            minHeight: size.height,
            paddingHorizontal: size.padding,
            borderRadius: theme.android ? 999 : size.radius,
            backgroundColor: disabled
              ? theme.btnPrimaryBgOff
              : holding && calm
                ? theme.btnPrimaryBgActive
                : theme.accent
          }
        ]}
      >
        {/* the fill, from the start edge to the end */}
        <Animated.View
          pointerEvents='none'
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: theme.btnPrimaryBgActive,
              transform: [{ scaleX: fill }],
              transformOrigin: rtl ? 'right' : 'left'
            }
          ]}
        />
        <View style={[styles.group, { gap: size.gap }]}>
          {icon ? <Icon name={icon} size={size.icon} color={ink} /> : null}
          <T size={size.font} weight={600} color={ink} numberOfLines={1}>
            {label}
          </T>
        </View>
      </Pressable>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center'
  },
  group: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }
})
