// What the background effect is doing, over your self view (1.0.20, background-effects.md §8d): the
// lobby's preview and your own tile carry one pill at a time, as the tile's "Restarting the
// camera…" says it (a spinner and 13/600): getting the effect ready, checking this phone, and for
// 4 s after its check found this phone too slow, that verdict with the p95 it measured (never a
// number it didn't). While the engine draws rougher to keep up, a small chip (12, stage.sub) says
// so instead. Nothing here is a guess: each state is the engine's own (media/background.ts).
import { useEffect, useSyncExternalStore } from 'react'
import { AccessibilityInfo, ActivityIndicator, Platform, View, type ViewStyle } from 'react-native'
import { Icon, T } from '../../../ui'
import { t } from '../../../i18n'
import * as background from '../../../media/background'
import { createSignal } from '../state/store'
import { stage } from './colors'

const SLOW_MS = 4000

// The last "too slow" verdict while its 4 s last, kept here rather than in a pill, so it outlives a
// tile drawn again (grid to strip and back) and the lobby handing its camera to the call. Read
// after the call's own handler: this one only notes it, on the next turn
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
  // a new pick measures again: its own state comes before the last verdict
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
  // a status, read once as it changes (Android reads the live region by itself)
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
