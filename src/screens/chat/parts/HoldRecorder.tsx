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
  released: boolean
  cancel: boolean
  onPanel: () => void
  onReview: (recorded: Recorded, note: string) => void
  onClose: () => void
  onToast: (text: string) => void
}) {
  const media = getMedia()
  const navigation = useNavigation()
  const camera = useRef<CameraHandle>(null)
  const recording = useRef<VideoRecording | null>(null)
  const over = useRef(false)
  const [phase, setPhase] = useState<HoldPhase>('opening')
  const [elapsed, setElapsed] = useState(0)
  const latest = useRef({ released })
  latest.current = { released }

  const discard = () => {
    if (over.current) return
    over.current = true
    recording.current?.cancel()
    recording.current = null
    onClose()
  }

  const fail = (message: string) => {
    onToast(message)
    discard()
  }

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

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => state !== 'active' && discard())
    const off = navigation.addListener('blur', discard)
    return () => {
      sub.remove()
      off()
    }
  }, [navigation])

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
