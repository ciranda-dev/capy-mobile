import { useEffect, useSyncExternalStore } from 'react'
import { AccessibilityInfo, ActivityIndicator, Platform, View, type ViewStyle } from 'react-native'
import { Icon, T } from '../../../ui'
import { t } from '../../../i18n'
import * as background from '../../../media/background'
import { createSignal } from '../state/store'
import { stage } from './colors'

const SLOW_MS = 4000

let slow: { ms: number | null } | null = null
let slowTimer: ReturnType<typeof setTimeout> | null = null
const slowSignal = createSignal()
background.onStopped((status) => {
  if (status.reason !== 'too-slow') return
  const ms = typeof status.p95Ms === 'number' ? Math.round(status.p95Ms) : null
  setTimeout(() => {
    slow = { ms }
    slowSignal.changed()
    if (slowTimer) clearTimeout(slowTimer)
    slowTimer = setTimeout(() => {
      slow = null
      slowTimer = null
      slowSignal.changed()
    }, SLOW_MS)
  }, 0)
})

export function EffectPill({ style }: { style?: ViewStyle }) {
  const status = background.useStatus()
  const verdict = useSyncExternalStore(slowSignal.subscribe, () => slow)
  const said =
    status.state === 'starting'
      ? { text: t('Getting the effect ready…'), spin: true }
      : status.state === 'checking'
        ? { text: t('Checking this phone…'), spin: true }
        : verdict
          ? {
              text:
                verdict.ms !== null
                  ? t('Too slow on this phone · {ms} ms a frame', { ms: verdict.ms })
                  : t('Too slow on this phone'),
              spin: false
            }
          : null
  const lower = !said && status.state === 'lower'
  const spoken = said?.text ?? (lower ? t('Blur at lower quality') : null)
  useEffect(() => {
    if (spoken && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(spoken)
  }, [spoken])
  if (lower) {
    return (
      <View
        accessible
        accessibilityLabel={t('Blur at lower quality')}
        accessibilityLiveRegion='polite'
        style={[
          {
            alignSelf: 'flex-start',
            paddingVertical: 3,
            paddingHorizontal: 8,
            borderRadius: 999,
            backgroundColor: stage.nameBg
          },
          style
        ]}
      >
        <T size={12} color={stage.sub} numberOfLines={1}>
          {t('Blur at lower quality')}
        </T>
      </View>
    )
  }
  if (!said) return null
  return (
    <View
      accessible
      accessibilityLabel={said.text}
      accessibilityLiveRegion='polite'
      style={[
        {
          alignSelf: 'flex-start',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingVertical: 5,
          paddingHorizontal: 11,
          borderRadius: 999,
          backgroundColor: stage.captionBg
        },
        style
      ]}
    >
      {said.spin ? (
        <ActivityIndicator size='small' color={stage.sub} />
      ) : (
        <Icon name='warn' size={14} color={stage.warn} />
      )}
      <T
        size={13}
        weight={600}
        color={said.spin ? stage.text : stage.warn}
        numberOfLines={1}
        style={{ flexShrink: 1 }}
      >
        {said.text}
      </T>
    </View>
  )
}
