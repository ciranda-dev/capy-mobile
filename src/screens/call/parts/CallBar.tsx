import { memo } from 'react'
import { View, useWindowDimensions } from 'react-native'
import { t } from '../../../i18n'
import * as perf from '../../../lib/perf'
import { CallButton } from './CallButton'

export const Bar = memo(function Bar({
  muted,
  camera,
  hand,
  onMic,
  onCamera,
  onFlip,
  onRoute,
  onReact,
  onMore,
  onLeave
}: {
  muted: boolean
  camera: boolean
  hand: boolean
  onMic: () => void
  onCamera: () => void
  onFlip: () => void
  onRoute: () => void
  onReact: () => void
  onMore: () => void
  onLeave: () => void
}) {
  perf.count('render', 'Bar', 0)
  const { width } = useWindowDimensions()
  const size = Math.max(40, Math.min(56, Math.floor((width - 24 - 5 * 8) / 6.19)))
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'center',
        gap: 8,
        paddingTop: 10,
        paddingHorizontal: 12,
        paddingBottom: 8
      }}
    >
      <CallButton
        size={size}
        icon={muted ? 'mic-off' : 'mic'}
        kind={muted ? 'off' : undefined}
        label={muted ? t('Unmute') : t('Mute')}
        onPress={onMic}
      />
      <CallButton
        size={size}
        icon={camera ? 'video' : 'video-off'}
        kind={camera ? undefined : 'off'}
        label={camera ? t('Turn off camera') : t('Turn on camera')}
        onPress={onCamera}
        caret={camera ? 'flip' : undefined}
        onCaret={onFlip}
        caretLabel={t('Switch camera')}
      />
      <CallButton size={size} icon='speaker' label={t('Sound')} onPress={onRoute} />
      <CallButton
        size={size}
        icon={hand ? 'hand' : 'smile'}
        kind={hand ? 'on' : undefined}
        label={hand ? t('Reactions (your hand is up)') : t('Reactions and raise hand')}
        onPress={onReact}
      />
      <CallButton size={size} icon='more' label={t('More in the call')} onPress={onMore} />
      <CallButton
        size={size}
        icon='hangup'
        kind='leave'
        label={t('Leave call')}
        onPress={onLeave}
      />
    </View>
  )
})
