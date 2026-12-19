// A voice message under review, in the composer's pill (1.0.12, 16q; the phone's M7·e; the desktop's
// voice.js review): nothing reaches the room until Send. The bin discards it, Play plays it from the
// pieces still on this phone, the waveform it carries seeks (an adjustable for VoiceOver and
// TalkBack), and the time is its measured length, or where it plays. Send is the composer's round
// button.
import { useEffect, useRef, useState } from 'react'
import { PanResponder, Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { Icon } from '../../../ui'
import { clock } from '../lib/words'
import { FitText } from './Fit'
import { getMedia, type AudioPlayer, type Recorded } from './media'
import { useDevPress } from '../../../dev/press'

const BARS = 30

export function VoiceReview({
  recorded,
  onDiscard
}: {
  recorded: Recorded
  onDiscard: () => void
}) {
  const theme = useTheme()
  const player = useRef<AudioPlayer | null>(null)
  const [, redraw] = useState(0)
  const [offset, setOffset] = useState(0) // 0–1, where playing starts
  const [width, setWidth] = useState(0)
  const [problem, setProblem] = useState(false)
  const length = recorded.duration
  const audio = player.current
  const isPlaying = !!audio?.playing()
  const at = isPlaying && audio ? audio.position() : offset * length
  const fraction = length ? Math.min(1, at / length) : 0
  const waveform = recorded.waveform || []
  const plain = waveform.length === 0

  useEffect(
    () => () => {
      player.current?.release()
      player.current = null
    },
    []
  )
  useEffect(() => {
    if (!isPlaying) return
    const timer = setInterval(() => redraw((n) => n + 1), 200)
    return () => clearInterval(timer)
  }, [isPlaying])

  const toggle = async () => {
    const media = getMedia()
    if (!media?.localClip) {
      setProblem(true)
      return
    }
    try {
      if (player.current?.playing()) {
        const current = player.current
        setOffset(length ? current.position() / length : 0)
        current.pause()
        redraw((n) => n + 1)
        return
      }
      if (!player.current) {
        const made = media.audioPlayer()
        player.current = made
        made.onChange(() => {
          redraw((n) => n + 1)
          if (!made.playing() && made.duration() && made.position() >= made.duration() - 50) {
            setOffset(0)
          }
        })
        await made.load(await media.localClip(recorded.pieces))
      }
      const current = player.current
      const total = current.duration() || length
      if (offset > 0 && offset < 0.99 && total) current.seek(offset * total)
      await current.play()
      setProblem(false)
    } catch {
      setProblem(true)
    }
    redraw((n) => n + 1)
  }

  const seekTo = (x: number) => {
    if (!width) return
    const next = Math.max(0, Math.min(1, x / width))
    setOffset(next)
    const current = player.current
    const total = current?.duration() || length
    if (current && total) current.seek(next * total)
    redraw((n) => n + 1)
  }
  const seekRef = useRef(seekTo)
  seekRef.current = seekTo
  const seek = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => seekRef.current(event.nativeEvent.locationX),
      onPanResponderMove: (event) => seekRef.current(event.nativeEvent.locationX),
      onPanResponderTerminationRequest: () => false
    })
  ).current
  const step = (by: number) => {
    const next = Math.max(0, Math.min(1, fraction + by))
    seekTo(next * width)
  }

  useDevPress(isPlaying ? t('Pause recording') : t('Play recording'), toggle)
  useDevPress(t('Delete recording'), onDiscard)

  const played = Math.round(fraction * BARS)
  const time = clock(isPlaying ? at : length)
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={t('Delete recording')}
        onPress={onDiscard}
        hitSlop={10}
      >
        <Icon name='trash' size={20} color={theme.text2} />
      </Pressable>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={isPlaying ? t('Pause recording') : t('Play recording')}
        onPress={toggle}
        hitSlop={10}
      >
        <Icon
          name={isPlaying ? 'pause' : 'play'}
          size={20}
          fill
          color={problem ? theme.text4 : theme.text}
        />
      </Pressable>
      <View
        accessible
        accessibilityRole='adjustable'
        accessibilityLabel={t('Recording position')}
        accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) =>
          step(event.nativeEvent.actionName === 'increment' ? 0.1 : -0.1)
        }
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        {...seek.panHandlers}
        style={{
          flex: 1,
          minWidth: 0,
          height: 30,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 2
        }}
      >
        {plain ? (
          // no waveform came with it: a plain seek bar, no made-up bars
          <View style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: theme.borderMuted }}>
            <View
              style={{
                width: `${Math.round(fraction * 100)}%`,
                height: 3,
                borderRadius: 2,
                backgroundColor: theme.accent
              }}
            />
          </View>
        ) : (
          Array.from({ length: BARS }, (_, i) => {
            const height = waveform[Math.floor((i * waveform.length) / BARS)]
            return (
              <View
                key={i}
                style={{
                  flexBasis: 4,
                  flexShrink: 1,
                  minWidth: 1,
                  borderRadius: 2,
                  height: Math.max(4, (Math.min(100, Number(height) || 0) / 100) * 26),
                  backgroundColor: i < played ? theme.accent : theme.borderMuted
                }}
              />
            )
          })
        )}
      </View>
      <FitText size={13} mono shown={time} variants={['00:00']} />
    </View>
  )
}
