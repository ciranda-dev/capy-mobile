import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Animated, Easing, Pressable } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { Icon } from '../../../ui'
import { EASE, SLOT } from '../lib/jump'

const ease = Easing.bezier(...EASE)

export function useLatestSlot(away: boolean, busy: boolean) {
  const slotOn = away || busy
  const slotFade = useRef(new Animated.Value(0)).current
  const spin = useRef(new Animated.Value(0)).current
  const [slotShown, setSlotShown] = useState(false)
  const slotShownRef = useRef(false)
  useEffect(() => {
    if (slotOn) {
      if (!slotShownRef.current) spin.setValue(busy ? 1 : 0)
      slotShownRef.current = true
      setSlotShown(true)
      Animated.timing(slotFade, {
        toValue: 1,
        duration: busy && !away ? SLOT.appear : SLOT.fade,
        easing: ease,
        useNativeDriver: true
      }).start()
      return
    }
    Animated.timing(slotFade, {
      toValue: 0,
      duration: SLOT.fade,
      easing: ease,
      useNativeDriver: true
    }).start(({ finished }) => {
      if (!finished) return
      slotShownRef.current = false
      setSlotShown(false)
    })
  }, [slotOn])
  useEffect(() => {
    if (!slotShownRef.current) return
    Animated.timing(spin, {
      toValue: busy ? 1 : 0,
      duration: SLOT.cross,
      easing: ease,
      useNativeDriver: true
    }).start()
  }, [busy])
  return { busy, slotOn, slotFade, spin, slotShown }
}

export function LatestButton({
  slot,
  onPress
}: {
  slot: ReturnType<typeof useLatestSlot>
  onPress: () => void
}) {
  const theme = useTheme()
  const { busy, slotOn, slotFade, spin, slotShown } = slot
  if (!slotShown) return null
  return (
    <Animated.View
      pointerEvents={slotOn && !busy ? 'auto' : 'none'}
      style={{
        position: 'absolute',
        end: 14,
        bottom: 12,
        width: 40,
        height: 40,
        opacity: slotFade
      }}
    >
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={busy ? t('Loading…') : t('Jump to latest')}
        accessibilityState={{ busy, disabled: busy }}
        disabled={busy}
        onPress={onPress}
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.surface2,
          borderWidth: 1,
          borderColor: theme.borderStrong
        }}
      >
        <Animated.View
          style={{
            position: 'absolute',
            opacity: spin.interpolate({ inputRange: [0, 1], outputRange: [1, 0] })
          }}
        >
          <Icon name='chev-d' size={20} color={theme.text} />
        </Animated.View>
        <Animated.View style={{ position: 'absolute', opacity: spin }}>
          <ActivityIndicator
            size='small'
            color={theme.accent}
            animating={busy}
            hidesWhenStopped={false}
          />
        </Animated.View>
      </Pressable>
    </Animated.View>
  )
}
