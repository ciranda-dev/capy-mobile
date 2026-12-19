import { useEffect, useRef, useState } from 'react'
import { PanResponder, Pressable, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { Icon, T } from '../../../ui'
import { askClip, useClip } from '../lib/clips'
import { horizontal } from '../lib/swipe'
import { retryFiles, useFiles } from '../lib/files'
import { clock, incomingText } from '../lib/words'
import { getMedia, type AudioPlayer } from './media'
import { FitText } from './Fit'
import { DownloadCard } from './DownloadCard'
import * as ai from '../../../ai'
import { transcribeSamples } from '../../../ai/voice'

const BARS = 28
const SPEEDS = [1, 1.5, 2]
let playing: { stop: () => void } | null = null
const transcripts = new Map<string, string>()

export function VoicePlayer({
  roomId,
  message,
  mine,
  author,
  onLongPress
}: {
  roomId: string
  message: any
  mine: boolean
  author: string
  onLongPress: () => void
}) {
  const theme = useTheme()
  const clip = useClip(message.id)
  const files = useFiles(roomId, message.id)
  const player = useRef<AudioPlayer | null>(null)
  const [, redraw] = useState(0)
  const [rate, setRate] = useState(1)
  const [position, setPosition] = useState(0)
  const [problem, setProblem] = useState('')
  const [width, setWidth] = useState(0)
  const model = ai.useModel()
  const [words, setWords] = useState(transcripts.get(message.id) || '')
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    askClip(roomId, message.id)
  }, [roomId, message.id])
  useEffect(
    () => () => {
      player.current?.release()
      if (playing && player.current) playing = null
    },
    []
  )

  const media = getMedia()
  const status = files?.status ?? null
  const ready = !!clip?.done && (clip?.links.length ?? 0) > 0 && status?.state === 'done'
  const audio = player.current
  const isPlaying = !!audio?.playing()
  const length = (audio && audio.duration()) || clip?.meta?.duration || 0
  const at = isPlaying && audio ? audio.position() : position * length
  const fraction = length ? Math.min(1, at / length) : 0
  const waveform = clip?.meta?.waveform || message.meta?.waveform || []
  const plain = waveform.length === 0
  const bars = plain
    ? []
    : Array.from({ length: BARS }, (_, i) => {
        const height = waveform[Math.floor((i * waveform.length) / BARS)]
        return Math.max(4, Math.min(100, Number(height) || 0))
      })
  const line = incomingText(status, author)
  const ink = mine ? theme.onAccent : theme.text

  const stop = () => {
    const current = player.current
    if (!current) return
    const total = current.duration() || length
    setPosition(total ? current.position() / total : 0)
    current.pause()
    if (playing?.stop === stop) playing = null
    redraw((n) => n + 1)
  }

  const toggle = async () => {
    if (!media) {
      setProblem(t("Can't play"))
      return
    }
    if (!ready) return
    if (player.current?.playing()) {
      stop()
      return
    }
    if (playing) playing.stop()
    try {
      if (!player.current) {
        const made = media.audioPlayer()
        player.current = made
        made.onChange(() => {
          redraw((n) => n + 1)
          if (!made.playing() && made.duration() && made.position() >= made.duration() - 50) {
            setPosition(0)
            if (playing?.stop === stop) playing = null
          }
        })
        await made.load(clip!.links.filter((link): link is string => !!link))
      }
      const current = player.current
      if (position > 0 && current.duration()) current.seek(position * current.duration())
      current.setRate(rate)
      playing = { stop }
      await current.play()
      setProblem('')
    } catch {
      setProblem(t("Can't play"))
    }
    redraw((n) => n + 1)
  }

  const seekTo = (x: number) => {
    if (!width || !clip?.done) return
    const next = Math.max(0, Math.min(1, x / width))
    setPosition(next)
    const current = player.current
    if (current && current.duration()) current.seek(next * current.duration())
    redraw((n) => n + 1)
  }
  const seeking = useRef<(() => void) | null>(null)
  const letGo = () => {
    seeking.current?.()
    seeking.current = null
  }
  const seek = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 4 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderGrant: (event) => {
        letGo()
        seeking.current = horizontal.take()
        seekRef.current(event.nativeEvent.locationX)
      },
      onPanResponderMove: (event) => seekRef.current(event.nativeEvent.locationX),
      onPanResponderRelease: letGo,
      onPanResponderTerminate: letGo,
      onPanResponderTerminationRequest: () => true
    })
  ).current
  useEffect(() => letGo, [])
  const seekRef = useRef(seekTo)
  seekRef.current = seekTo

  useEffect(() => {
    if (!isPlaying) return
    const timer = setInterval(() => redraw((n) => n + 1), 250)
    return () => clearInterval(timer)
  }, [isPlaying])

  const canTranscribe =
    ready && !!media?.decodeClip && (model.state === 'here' || model.state === 'loaded')
  const transcribe = async () => {
    if (words) {
      setOpen((now) => !now)
      return
    }
    if (busy || !media?.decodeClip || !clip) return
    setBusy(true)
    setProblem('')
    try {
      const { samples, rate: sampleRate } = await media.decodeClip(
        clip.links.filter((link): link is string => !!link)
      )
      const text = (await transcribeSamples(samples, sampleRate)) || t('No words were heard.')
      transcripts.set(message.id, text)
      setWords(text)
      setOpen(true)
    } catch (err: any) {
      setProblem(
        err?.noModel
          ? t('Download a model in Settings → Notes & AI')
          : t("Couldn't transcribe it: {error}", { error: t(String(err?.message || '')) })
      )
    } finally {
      setBusy(false)
    }
  }

  if (status?.state === 'manual') {
    return (
      <DownloadCard
        roomId={roomId}
        messageId={message.id}
        mine={mine}
        icon='mic'
        what={t('Voice message')}
        length={clip?.meta?.duration ? clock(clip.meta.duration) : null}
        size={status.size || null}
      />
    )
  }

  const played = Math.round(fraction * BARS)
  const time = !clip?.known ? '…' : !clip.done ? t('Recording…') : clock(isPlaying ? at : length)
  return (
    <View style={{ minWidth: 230, gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={isPlaying ? t('Pause voice message') : t('Play voice message')}
          accessibilityState={{ disabled: !ready }}
          onPress={toggle}
          onLongPress={onLongPress}
          style={{
            width: 34,
            height: 34,
            borderRadius: 17,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor:
              ready || !clip?.known
                ? mine
                  ? theme.onAccent
                  : theme.accent
                : mine
                  ? 'rgba(255,255,255,0.4)'
                  : theme.btnPrimaryBgOff
          }}
        >
          <Icon
            name={isPlaying ? 'pause' : 'play'}
            size={18}
            fill
            color={mine ? theme.accentLight : theme.onAccent}
          />
        </Pressable>
        <View
          accessible
          accessibilityRole='adjustable'
          accessibilityLabel={t('Voice message position')}
          accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100) }}
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
          {...seek.panHandlers}
          style={{
            flex: 1,
            minWidth: 0,
            height: 26,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 2
          }}
        >
          {plain ? (
            <View
              style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: ink, opacity: 0.4 }}
            >
              <View
                style={{
                  width: `${Math.round(fraction * 100)}%`,
                  height: 3,
                  borderRadius: 2,
                  backgroundColor: ink
                }}
              />
            </View>
          ) : null}
          {bars.map((height, i) => (
            <View
              key={i}
              style={{
                flexBasis: 3,
                flexShrink: 1,
                minWidth: 1,
                borderRadius: 2,
                height: Math.max(4, (height / 100) * 26),
                backgroundColor: ink,
                opacity: i < played ? 1 : 0.55
              }}
            />
          ))}
        </View>
        <FitText
          size={12}
          mono
          color={ink}
          shown={time}
          variants={[time, t('Recording…'), '00:00']}
        />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingStart: 44 }}>
        {ready ? (
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('Playback speed')}
            accessibilityValue={{ text: rate + '×' }}
            hitSlop={10}
            onPress={() => {
              const next = SPEEDS[(SPEEDS.indexOf(rate) + 1) % SPEEDS.length]
              setRate(next)
              player.current?.setRate(next)
            }}
          >
            <FitText
              size={12}
              mono
              weight={600}
              color={ink}
              shown={rate + '×'}
              variants={['1.5×']}
              style={{ opacity: 0.8 }}
            />
          </Pressable>
        ) : null}
        {canTranscribe || busy ? (
          <Pressable
            accessibilityRole='button'
            accessibilityState={{ expanded: open, busy }}
            hitSlop={10}
            onPress={transcribe}
            disabled={busy}
          >
            <FitText
              size={12}
              weight={600}
              color={ink}
              style={{ opacity: 0.85 }}
              shown={
                busy
                  ? t('Transcribing on this phone…')
                  : words
                    ? open
                      ? t('Hide transcript')
                      : t('Show transcript')
                    : t('Transcribe')
              }
              variants={[t('Transcribe'), t('Show transcript'), t('Hide transcript')]}
            />
          </Pressable>
        ) : null}
        {problem || line ? (
          <T size={11.5} color={ink} style={{ flex: 1, opacity: 0.8 }} numberOfLines={2}>
            {problem || line}
          </T>
        ) : null}
        {status?.state === 'failed' ? (
          <Pressable
            accessibilityRole='button'
            hitSlop={8}
            onPress={() => retryFiles(roomId, message.id)}
          >
            <T size={12} weight={700} color={ink}>
              {t('Try again')}
            </T>
          </Pressable>
        ) : null}
      </View>
      {words && open ? (
        <T size={14} color={ink} style={{ paddingStart: 44, paddingTop: 2 }}>
          {words}
        </T>
      ) : null}
    </View>
  )
}
