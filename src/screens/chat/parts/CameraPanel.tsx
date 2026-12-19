// The composer's camera (the desktop's recorder.js, 1.0.4): a panel with a Photo/Video switch, as it
// was last used on this phone. Video records a video message you check before it goes (Discard ·
// Record again · Send). Photo takes a still and shows it with Retake and Send, and it goes as a
// picked photo does. Switch camera flips front and back. Nothing reaches the room until Send. A hold
// on the composer's camera button is HoldRecorder's (0.0.3 item 5), which opens this on Video when
// the finger comes off before the camera woke, and in the review with what it recorded once it's
// let go (0.0.4 item 10). The camera itself is the media area's (parts/media.ts).
import { useEffect, useRef, useState } from 'react'
import { Image, Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { File } from 'expo-file-system'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import * as settings from '../../../store/settings'
import type { Room } from '../../../store/rooms'
import { Icon, T } from '../../../ui'
import { sendClip } from '../lib/clips'
import { sendFiles } from '../lib/files'
import { clock, sizeOf } from '../lib/words'
import { BYTES } from '../../../lib/limits'
import {
  getMedia,
  type CameraFacing,
  type CameraHandle,
  type Recorded,
  type VideoRecording
} from './media'
import { FitText } from './Fit'
import { tick } from './native'

const MAX_SECONDS = 120
// bytes: the most a video message holds (the worker's MAX_CLIP, BYTES.clip: 10 MB since 1.0.15),
// which at the phone's bitrates stops a recording before MAX_SECONDS: media stops taking frames in
// a little before it (full), and the panel then stops by itself into the review, as the desktop's
// recorder.js does
const MAX_BYTES = BYTES.clip
const bytesOf = (piece: string) => (piece.length * 3) / 4 // a base64 piece's bytes

type State = 'opening' | 'ready' | 'recording' | 'review' | 'sending'

export function CameraPanel({
  room,
  video = false,
  take: held,
  note = '',
  onClose
}: {
  room: Room
  video?: boolean // opens on Video (a hold let go before it recorded), else as last used
  take?: Recorded // a held recording, let go: the panel opens in its review
  note?: string // why that recording stopped, when it wasn't let go (a limit)
  onClose: () => void
}) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const media = getMedia()
  const camera = useRef<CameraHandle>(null)
  const [mode, setMode] = useState<'photo' | 'video'>(
    video || held ? 'video' : settings.get('cameraMode') === 'video' ? 'video' : 'photo'
  )
  const [facing, setFacing] = useState<CameraFacing>('front')
  const [state, setState] = useState<State>(held ? 'review' : 'opening')
  const [seconds, setSeconds] = useState(0)
  const [left, setLeft] = useState<number | null>(null) // ms until it stops by itself, once measured
  const [problem, setProblem] = useState(note)
  const [photo, setPhoto] = useState<{ uri: string; width: number; height: number } | null>(null)
  const [take, setTake] = useState<Recorded | null>(held ?? null)
  const [preview, setPreview] = useState<string[] | null>(null)
  const recording = useRef<VideoRecording | null>(null)
  const live = useRef(false) // the camera on screen gave its picture

  // a held recording plays here as the room would play it, before Send
  useEffect(() => {
    if (!held || !media?.localClip) return
    let alive = true
    media.localClip(held.pieces).then(
      (links) => alive && setPreview(links),
      () => alive && setPreview(null)
    )
    return () => {
      alive = false
    }
    // the take it opened with, once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const busy = state === 'recording' || state === 'review' || state === 'sending'
  // the camera's picture, unless the review shows the photo or the recording in its place (or a
  // held recording's, still being made ready: no camera opens for it)
  const cameraShown = !(
    state === 'review' &&
    ((mode === 'photo' && photo) || (mode === 'video' && (preview || held)))
  )
  useEffect(() => {
    if (!cameraShown) live.current = false
  }, [cameraShown])

  useEffect(() => {
    if (state !== 'recording') return
    const timer = setInterval(() => {
      const ms = recording.current?.elapsed() || 0
      const elapsed = Math.floor(ms / 1000)
      setSeconds(elapsed)
      // 1.0.15: the time left, at the rate its pieces really came (media's left), or the time's
      const byBytes = recording.current?.left?.() ?? null
      setLeft(byBytes === null ? null : Math.min(byBytes, MAX_SECONDS * 1000 - ms))
      if (elapsed >= MAX_SECONDS) stop()
      else if (recording.current?.full?.()) stop(true)
    }, 250)
    return () => clearInterval(timer)
  }, [state])

  const close = () => {
    recording.current?.cancel()
    recording.current = null
    onClose()
  }

  const record = async () => {
    if (!camera.current) return
    try {
      recording.current = await camera.current.startVideo()
      tick('medium')
      setSeconds(0)
      setLeft(null)
      setState('recording')
    } catch (err: any) {
      setProblem(err?.message || t('This camera gives no picture.'))
    }
  }

  // full: it reached the most a video message holds, so it stopped by itself (and says so)
  const stop = async (full = false) => {
    const current = recording.current
    recording.current = null
    if (!current) return
    const recorded = await current.stop()
    if (!recorded || recorded.pieces.length === 0) {
      setState('ready')
      return
    }
    // Never past MAX_BYTES, whatever the encoder made: the last pieces go (a WebM cut after a
    // piece still plays), as the desktop's recorder.js does
    let bytes = recorded.pieces.reduce((sum, piece) => sum + bytesOf(piece), 0)
    const over = bytes > MAX_BYTES
    while (bytes > MAX_BYTES && recorded.pieces.length > 1) {
      bytes -= bytesOf(recorded.pieces.pop() as string)
    }
    if (full || over) {
      setProblem(
        t('Video messages can be up to {size}, so it stopped there.', { size: sizeOf(MAX_BYTES) })
      )
    }
    setTake(recorded)
    setState('review')
    if (media?.localClip) media.localClip(recorded.pieces).then(setPreview, () => setPreview(null))
  }

  const shoot = async () => {
    if (!camera.current) return
    const shot = await camera.current.takePhoto().catch(() => null)
    if (!shot) {
      setProblem(t('This camera gives no picture.'))
      return
    }
    setPhoto(shot)
    setState('review')
  }

  const send = async (recorded = take) => {
    setState('sending')
    try {
      if (mode === 'photo' && photo) {
        const [day, time] = new Date().toISOString().slice(0, 19).replace(/:/g, '.').split('T')
        let size = 0
        try {
          size = new File(photo.uri).size || 0
        } catch {}
        sendFiles(room.id, [
          {
            uri: photo.uri,
            name: t('Photo {day} at {time}', { day, time }) + '.jpg',
            size,
            type: 'image/jpeg',
            width: photo.width,
            height: photo.height
          }
        ])
      } else if (recorded) {
        await sendClip(room.id, recorded)
      }
      onClose()
    } catch (err: any) {
      setState('review')
      setProblem(err?.message ? t(err.message) : t("Couldn't send your message. Try again."))
    }
  }

  // Record again (or Retake): the camera opens again (unless the review left it on screen), and
  // its button waits for its picture
  const again = () => {
    setTake(null)
    setPreview(null)
    setPhoto(null)
    setProblem('')
    setState(live.current ? 'ready' : 'opening')
  }

  const pickMode = (next: 'photo' | 'video') => {
    if (busy) return
    setMode(next)
    settings.set('cameraMode', next)
  }

  const nothing = room.name
    ? t('Nothing goes to {room} until you press Send.', { room: room.name })
    : t('Nothing goes to the room until you press Send.')
  const status = problem
    ? problem
    : !media
      ? t("Couldn't open the camera.")
      : state === 'opening'
        ? t('Opening the camera…')
        : state === 'recording'
          ? clock(seconds * 1000) +
            (left === null ? '' : ' · ' + t('{time} left', { time: clock(left) })) +
            ' · ' +
            t('Recording… nothing is sent yet')
          : state === 'sending'
            ? t('Sending…')
            : state === 'review'
              ? nothing
              : mode === 'photo'
                ? t('Take a photo and check it before it’s sent.')
                : t('Up to {size}. Nothing is sent until you press Send.', {
                    size: sizeOf(MAX_BYTES)
                  })

  return (
    <View
      accessibilityViewIsModal
      accessibilityLabel={mode === 'photo' ? t('Photo') : t('Record a video message')}
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        backgroundColor: '#05040a',
        paddingTop: insets.top,
        paddingBottom: insets.bottom + 8,
        zIndex: 20
      }}
    >
      <View
        style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, minHeight: 52 }}
      >
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={state === 'review' && mode === 'video' ? t('Discard') : t('Cancel')}
          onPress={close}
          disabled={state === 'sending'}
          style={dark}
        >
          <Icon name='x' color='#fff' />
        </Pressable>
        <T size={17} weight={700} color='#fff' align='center' style={{ flex: 1 }}>
          {mode === 'photo' ? t('Photo') : t('Video message')}
        </T>
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Switch camera')}
          onPress={() => setFacing((now) => (now === 'front' ? 'back' : 'front'))}
          disabled={busy}
          style={[dark, { opacity: busy ? 0.4 : 1 }]}
        >
          <Icon name='flip' color='#fff' />
        </Pressable>
      </View>
      <View
        style={{
          flex: 1,
          margin: 12,
          borderRadius: 22,
          overflow: 'hidden',
          backgroundColor: '#000'
        }}
      >
        {state === 'review' && mode === 'photo' && photo ? (
          <Image source={{ uri: photo.uri }} style={{ flex: 1 }} resizeMode='contain' />
        ) : state === 'review' && mode === 'video' && media && preview ? (
          <media.ClipVideo links={preview} done playing style={{ flex: 1 }} />
        ) : media && cameraShown ? (
          <media.Camera
            ref={camera}
            facing={facing}
            style={{ flex: 1 }}
            onReady={() => {
              live.current = true
              setState((now) => (now === 'opening' ? 'ready' : now))
            }}
            onError={(message) => setProblem(message)}
          />
        ) : null}
      </View>
      <T
        size={13}
        color='rgba(255,255,255,0.8)'
        align='center'
        style={{ paddingHorizontal: 20, minHeight: 36 }}
      >
        {status}
      </T>
      {state === 'review' || state === 'sending' ? (
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'center',
            gap: 10,
            paddingHorizontal: 16,
            paddingTop: 8
          }}
        >
          {mode === 'video' ? (
            <PanelButton label={t('Discard')} onPress={close} disabled={state === 'sending'} />
          ) : null}
          <PanelButton
            label={mode === 'photo' ? t('Retake') : t('Record again')}
            onPress={again}
            disabled={state === 'sending'}
          />
          <PanelButton
            label={t('Send')}
            primary
            onPress={() => send()}
            disabled={state === 'sending'}
          />
        </View>
      ) : (
        <View style={{ alignItems: 'center', gap: 14, paddingTop: 6 }}>
          <View
            accessibilityRole='tablist'
            style={{
              flexDirection: 'row',
              padding: 3,
              borderRadius: 999,
              backgroundColor: 'rgba(255,255,255,0.12)'
            }}
          >
            {(['photo', 'video'] as const).map((item) => (
              <Pressable
                key={item}
                accessibilityRole='tab'
                accessibilityState={{ selected: mode === item, disabled: busy }}
                onPress={() => pickMode(item)}
                style={{
                  minWidth: 84,
                  minHeight: 34,
                  paddingHorizontal: 14,
                  borderRadius: 999,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: mode === item ? '#fff' : 'transparent'
                }}
              >
                <T size={14} weight={600} color={mode === item ? '#05040a' : '#fff'}>
                  {item === 'photo' ? t('Photo') : t('Video')}
                </T>
              </Pressable>
            ))}
          </View>
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={
              mode === 'photo'
                ? t('Take photo')
                : state === 'recording'
                  ? t('Stop recording')
                  : t('Start recording')
            }
            disabled={state !== 'ready' && state !== 'recording'}
            onPress={() => (mode === 'photo' ? shoot() : state === 'recording' ? stop() : record())}
            style={{
              width: 74,
              height: 74,
              borderRadius: 37,
              borderWidth: 4,
              borderColor: '#fff',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: state === 'ready' || state === 'recording' ? 1 : 0.5
            }}
          >
            <View
              style={{
                width: state === 'recording' ? 28 : 58,
                height: state === 'recording' ? 28 : 58,
                borderRadius: state === 'recording' ? 6 : 29,
                backgroundColor: mode === 'photo' ? '#fff' : theme.dangerStrong
              }}
            />
          </Pressable>
        </View>
      )}
    </View>
  )
}

function PanelButton({
  label,
  primary,
  disabled,
  onPress
}: {
  label: string
  primary?: boolean
  disabled?: boolean
  onPress: () => void
}) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole='button'
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => ({
        flex: 1,
        maxWidth: 180,
        minHeight: 48,
        borderRadius: theme.android ? 24 : 14,
        alignItems: 'center',
        justifyContent: 'center',
        // over the camera: pressed a fill, off recoloured (M6), never a fade
        backgroundColor: primary
          ? disabled
            ? theme.btnPrimaryBgOff
            : pressed
              ? theme.btnPrimaryBgActive
              : theme.accent
          : disabled
            ? 'rgba(255,255,255,0.06)'
            : pressed
              ? 'rgba(255,255,255,0.24)'
              : 'rgba(255,255,255,0.14)'
      })}
    >
      <FitText
        size={16}
        weight={600}
        color={
          primary
            ? disabled
              ? theme.btnPrimaryInkOff
              : theme.onAccent
            : disabled
              ? 'rgba(255,255,255,0.4)'
              : '#fff'
        }
        shown={label}
        variants={[label]}
        align='center'
      />
    </Pressable>
  )
}

const dark = {
  width: 44,
  height: 44,
  borderRadius: 22,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  backgroundColor: 'rgba(255,255,255,0.12)'
}
