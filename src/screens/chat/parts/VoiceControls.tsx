import { Animated, I18nManager, Pressable, View } from 'react-native'
import { useTheme, type Theme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { Icon, T } from '../../../ui'
import { clock } from '../lib/words'
import { FitText } from './Fit'
import { VoiceReview } from './VoiceReview'
import { LIVE_BARS, type Voice } from './voice'

export const round = {
  width: 46,
  height: 46,
  borderRadius: 23,
  alignItems: 'center' as const,
  justifyContent: 'center' as const
}

function LiveBars({ levels }: { levels: number[] }) {
  const theme = useTheme()
  return (
    <View
      style={{
        flex: 1,
        height: 26,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 2,
        overflow: 'hidden'
      }}
    >
      {Array.from({ length: LIVE_BARS }, (_, i) => {
        const level = levels[i - (LIVE_BARS - levels.length)] ?? 0
        return (
          <View
            key={i}
            style={{
              width: 3,
              borderRadius: 2,
              height: Math.max(3, Math.min(1, level * 1.6) * 26),
              backgroundColor: theme.text3
            }}
          />
        )
      })}
    </View>
  )
}

export const voicePill = (theme: Theme, { recording, review }: Voice) => ({
  accessibilityLiveRegion: 'polite' as const,
  accessibilityLabel: review
    ? t('Recorded {time}', { time: clock(review.recorded.duration) })
    : t('Recording a voice message'),
  style: {
    flex: 1,
    minHeight: 46,
    borderRadius: 23,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    paddingHorizontal: 14,
    backgroundColor: recording?.cancel ? theme.dangerSoft : theme.surface,
    borderWidth: 1,
    borderColor: recording?.cancel ? theme.dangerBorder : theme.accentBorder
  }
})

export function VoicePill({ voice }: { voice: Voice }) {
  const theme = useTheme()
  const { recording, review } = voice
  return (
    <>
      {review ? (
        <VoiceReview recorded={review.recorded} onDiscard={voice.discardVoice} />
      ) : (
        <>
          {recording?.locked ? (
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={t('Delete recording')}
              onPress={voice.discardVoice}
              hitSlop={10}
            >
              <Icon name='trash' size={20} color={theme.text2} />
            </Pressable>
          ) : null}
          <View
            style={{
              width: 9,
              height: 9,
              borderRadius: 5,
              backgroundColor: theme.dangerStrong,
              opacity: recording?.opening ? 0.35 : 1
            }}
          />
          <FitText size={13} mono shown={clock(voice.elapsed)} variants={['00:00']} />
          {recording?.locked ? (
            <LiveBars levels={voice.levels} />
          ) : (
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              {recording?.cancel ? null : (
                <Icon
                  name={I18nManager.isRTL ? 'chev-r' : 'chev-l'}
                  size={14}
                  color={theme.text3}
                />
              )}
              <T
                size={13}
                color={recording?.cancel ? theme.danger : theme.text3}
                numberOfLines={1}
                style={{ flex: 1 }}
              >
                {recording?.cancel ? t('Let go to throw it away') : t('Slide away to cancel')}
              </T>
            </View>
          )}
        </>
      )}
    </>
  )
}

export function MicButton({ voice, blocked }: { voice: Voice; blocked: boolean }) {
  const theme = useTheme()
  const { recording } = voice
  return (
    <View>
      {recording && !recording.cancel ? (
        <View
          pointerEvents='none'
          style={{
            position: 'absolute',
            bottom: 62,
            alignSelf: 'center',
            width: 40,
            paddingVertical: 10,
            borderRadius: 20,
            alignItems: 'center',
            gap: 4,
            backgroundColor: theme.surface2,
            borderWidth: 1,
            borderColor: theme.borderStrong
          }}
        >
          <Icon name='lock' size={18} color={theme.text2} />
          <View style={{ transform: [{ rotate: '180deg' }] }}>
            <Icon name='chev-d' size={16} color={theme.text3} />
          </View>
        </View>
      ) : null}
      <Animated.View
        {...(blocked ? {} : voice.holdMic.panHandlers)}
        accessible
        accessibilityRole='button'
        accessibilityLabel={t('Record voice message')}
        accessibilityHint={t('Hold to record, let go to review')}
        accessibilityState={{ disabled: blocked }}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={() => {
          if (!blocked) voice.startHandsFree()
        }}
        onAccessibilityTap={() => {
          if (!blocked) voice.startHandsFree()
        }}
        style={[
          round,
          {
            backgroundColor: blocked
              ? theme.btnPrimaryBgOff
              : recording
                ? theme.dangerStrong
                : theme.accent,
            transform: [{ scale: voice.grow }]
          }
        ]}
      >
        <Icon
          name='mic'
          color={blocked ? theme.btnPrimaryInkOff : recording ? '#fff' : theme.onAccent}
        />
      </Animated.View>
    </View>
  )
}
