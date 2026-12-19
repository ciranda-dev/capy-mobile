// The composer's camera button held down (0.0.3 item 5; the desktop's chat/hold.js): a video
// message from the front camera, recording as soon as the camera gives its picture, for as long as
// it's held, wherever the finger goes. Letting go stops it into the camera panel's review (0.0.4
// item 10, the desktop's 1.0.16: play it, then Send, Record again or Discard; it never goes by
// itself, as a held voice message doesn't); sliding toward the field's start first throws it away,
// as a voice message's hold does; Capy leaving the front, the screen going or the system taking the
// touch throws it away too, since nothing left the phone. At a limit (2:00, or 10 MB) it stops into
// the same review, saying why. Let go before it records (the camera still waking up) and the camera
// panel opens on Video, to record with its own button (hold.js). A slip of the finger keeps nothing.
// It records through the video message's own path (media's startVideo; the panel's Send is lib/clips
// sendClip: clip-start, the pieces, clip-end), so it plays as every video message does. Its rules
// are lib/hold.ts; what it shows is HoldRecord's, over the messages (ChatScreen puts it there).
import { useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { t } from '../../../i18n'
import { MAX_MS, atLimit, onLetGo, type HoldPhase } from '../lib/hold'
import { sizeOf } from '../lib/words'
import { BYTES } from '../../../lib/limits'
import { getMedia, type CameraHandle, type Recorded, type VideoRecording } from './media'
import { HoldRecord } from './HoldRecord'

export function HoldRecorder({
  released,
  cancel,
  onPanel,
  onReview,
  onClose,
  onToast
}: {
  released: boolean // the finger came off the button
  cancel: boolean // it slid away far enough to throw it away
  onPanel: () => void // let go before it recorded: the camera panel, on Video
  onReview: (recorded: Recorded, note: string) => void // stopped: the panel's review (note: why)
  onClose: () => void // thrown away, or nothing to keep: the overlay goes
  onToast: (text: string) => void
}) {
  const media = getMedia()
  const navigation = useNavigation()
  const camera = useRef<CameraHandle>(null)
  const recording = useRef<VideoRecording | null>(null)
  const over = useRef(false) // sent, thrown away or handed to the panel: nothing more happens
  const [phase, setPhase] = useState<HoldPhase>('opening')
  const [elapsed, setElapsed] = useState(0)
  const latest = useRef({ released })
  latest.current = { released }

  // Nothing of it left the phone: it goes, and so does the overlay
  const discard = () => {
    if (over.current) return
    over.current = true
    recording.current?.cancel()
    recording.current = null
    onClose()
  }

  // The camera or the microphone can't record: said, and nothing more happens
  const fail = (message: string) => {
    onToast(message)
    discard()
  }

  // Let go, or a limit reached (2:00, or 10 MB): it stops into the camera panel's review, where
  // nothing goes before Send. The overlay goes once the last piece is in
  const stop = async (limit: 'time' | 'size' | null) => {
    if (over.current) return
    over.current = true
    const current = recording.current
    recording.current = null
    setPhase('stopping')
    try {
      const recorded = current ? await current.stop() : null
      if (!recorded || recorded.pieces.length === 0) {
        onToast(t('Hold to record, let go to review'))
        onClose()
        return
      }
      onReview(
        recorded,
        limit === 'time'
          ? t('Video messages are up to 2 minutes, so it stopped there.')
          : limit === 'size'
            ? t('Video messages can be up to {size}, so it stopped there.', {
                size: sizeOf(BYTES.clip)
              })
            : ''
      )
    } catch (err: any) {
      onToast(err?.message ? t(err.message) : t('This camera gives no picture.'))
      onClose()
    }
  }

  // The camera's picture is here: it records now, unless the finger already came off
  const ready = async () => {
    if (over.current || latest.current.released || !camera.current) return
    try {
      const made = await camera.current.startVideo()
      if (over.current) {
        made.cancel()
        return
      }
      recording.current = made
      setPhase('recording')
    } catch (err: any) {
      fail(
        err?.name === 'NotAllowedError'
          ? t('Capy can’t use the microphone. Allow it in Settings.')
          : err?.message
            ? t(err.message)
            : t('This camera gives no picture.')
      )
    }
  }

  // Its time, and the limits
  useEffect(() => {
    if (phase !== 'recording') return
    const timer = setInterval(() => {
      const ms = recording.current?.elapsed() ?? 0
      setElapsed(ms)
      if (atLimit(ms)) stop('time')
      else if (recording.current?.full?.()) stop('size')
    }, 200)
    return () => clearInterval(timer)
  }, [phase])

  // The finger came off
  useEffect(() => {
    if (!released || over.current) return
    const what = onLetGo({ phase, cancel, elapsed: recording.current?.elapsed() ?? 0 })
    if (what === 'discard') discard()
    else if (what === 'short') {
      discard()
      onToast(t('Hold to record, let go to review'))
    } else if (what === 'panel') {
      over.current = true
      onPanel()
    } else if (what === 'review') stop(null)
  }, [released])

  // Capy leaves the front (another app, the lock, Control Center) or the room's screen goes: it is
  // thrown away, as the desktop's window losing the front does
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => state !== 'active' && discard())
    const off = navigation.addListener('blur', discard)
    return () => {
      sub.remove()
      off()
    }
  }, [navigation])

  // Gone from the screen any other way: what it recorded never leaves the phone
  useEffect(
    () => () => {
      if (over.current) return
      over.current = true
      recording.current?.cancel()
      recording.current = null
    },
    []
  )

  if (!media) return null
  return (
    <HoldRecord
      ready={phase !== 'opening'}
      elapsed={elapsed}
      max={MAX_MS}
      cancel={cancel}
      preview={
        <media.Camera
          ref={camera}
          facing='front'
          style={{ flex: 1 }}
          onReady={ready}
          onError={(message) => fail(t(message))}
        />
      }
    />
  )
}
