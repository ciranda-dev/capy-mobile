import { useEffect, useMemo, useRef, useState } from 'react'
import { Animated, I18nManager, PanResponder } from 'react-native'
import { t } from '../../../i18n'
import { sendClip } from '../lib/clips'
import { clearReply } from '../lib/compose'
import { slidAway } from '../lib/hold'
import { clock } from '../lib/words'
import { getMedia, type Recorded, type VoiceRecording } from './media'
import { tick } from './native'

const MIN_VOICE_MS = 600
const TAP_MS = 350
const WARM_MS = 1500
const MAX_VOICE_MS = 5 * 60 * 1000
const NEAR_VOICE_MS = 30 * 1000
const LOCK = 70
export const LIVE_BARS = 34

export type Recording = {
  locked: boolean
  cancel: boolean
  opening: boolean
}
export type Review = { recorded: Recorded; reached: boolean }

export function useVoice({
  roomId,
  thread,
  secure,
  showTip,
  onToast
}: {
  roomId: string
  thread: string | null
  secure: boolean
  showTip: (words: string) => void
  onToast: (text: string) => void
}) {
  const [recording, setRecording] = useState<Recording | null>(null)
  const [review, setReview] = useState<Review | null>(null)
  const rec = useRef<VoiceRecording | null>(null)
  const recState = useRef({
    turn: 0,
    active: false,
    locked: false,
    cancel: false,
    opened: false,
    pressedAt: 0
  })
  const [levels, setLevels] = useState<number[]>([])
  const [elapsed, setElapsed] = useState(0)
  const grow = useRef(new Animated.Value(1)).current
  const toastRef = useRef(onToast)
  toastRef.current = onToast

  useEffect(() => {
    if (!recording) return
    const timer = setInterval(() => {
      const current = rec.current
      if (!current) return
      setElapsed(current.elapsed())
      setLevels((list) => [...list.slice(-(LIVE_BARS - 1)), current.level()])
      if (current.elapsed() >= MAX_VOICE_MS) stopVoice({ reached: true })
    }, 50)
    return () => clearInterval(timer)
  }, [recording])

  useEffect(() => {
    if (secure || thread) return
    const timer = setTimeout(() => getMedia()?.warm?.(), WARM_MS)
    return () => clearTimeout(timer)
  }, [secure, thread])

  const lockVoice = () => {
    const state = recState.current
    if (!state.active || state.locked) return
    state.locked = true
    Animated.spring(grow, { toValue: 1, useNativeDriver: true }).start()
    setRecording((now) => now && { ...now, locked: true, cancel: false })
  }

  const startVoice = async (handsFree = false) => {
    const media = getMedia()
    const turn = recState.current.turn + 1
    recState.current = {
      turn,
      active: true,
      locked: handsFree,
      cancel: false,
      opened: false,
      pressedAt: performance.now()
    }
    if (!media) {
      recState.current.active = false
      showTip(t("Couldn't open the microphone."))
      return
    }
    setElapsed(0)
    setLevels([])
    setRecording({ locked: handsFree, cancel: false, opening: true })
    if (!handsFree) Animated.spring(grow, { toValue: 1.25, useNativeDriver: true }).start()
    try {
      const made = await media.startVoice()
      const state = recState.current
      if (state.turn !== turn || !state.active) {
        made.cancel()
        return
      }
      rec.current = made
      state.opened = true
      tick()
      setRecording((now) => now && { ...now, opening: false })
    } catch (err: any) {
      if (recState.current.turn !== turn) return
      recState.current.active = false
      setRecording(null)
      Animated.spring(grow, { toValue: 1, useNativeDriver: true }).start()
      showTip(
        err?.name === 'NotAllowedError'
          ? t('Capy can’t use the microphone. Allow it in Settings.')
          : t("Couldn't open the microphone.")
      )
    }
  }

  const discardVoice = () => {
    const current = rec.current
    rec.current = null
    recState.current.active = false
    setRecording(null)
    setReview(null)
    Animated.spring(grow, { toValue: 1, useNativeDriver: true }).start()
    current?.cancel()
  }

  const stopVoice = async ({ reached = false }: { reached?: boolean } = {}) => {
    const current = rec.current
    if (!current) {
      if (recState.current.active) discardVoice()
      return
    }
    rec.current = null
    recState.current.active = false
    setRecording(null)
    Animated.spring(grow, { toValue: 1, useNativeDriver: true }).start()
    if (current.elapsed() < MIN_VOICE_MS) {
      current.cancel()
      showTip(t('Hold to record, let go to review'))
      return
    }
    try {
      const recorded = await current.stop()
      if (!recorded || recorded.pieces.length === 0) return
      tick()
      setReview({ recorded, reached })
    } catch (err: any) {
      toastRef.current(err?.message ? t(err.message) : t("Couldn't open the microphone."))
    }
  }

  const sendReview = async () => {
    const shown = review
    setReview(null)
    if (!shown) return
    try {
      await sendClip(roomId, shown.recorded, 'voice')
      clearReply(roomId, thread)
    } catch (err: any) {
      onToast(err?.message ? t(err.message) : t("Couldn't send your message. Try again."))
    }
  }

  const startHandsFree = () => {
    if (!recState.current.active) startVoice(true)
  }

  const holdMic = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !recState.current.active,
        onPanResponderGrant: () => {
          startVoice()
        },
        onPanResponderMove: (_, g) => {
          const state = recState.current
          if (!state.active || state.locked) return
          if (g.dy < -LOCK && !state.cancel) {
            tick('medium')
            lockVoice()
          } else {
            const cancel = slidAway(g.dx, I18nManager.isRTL)
            if (cancel !== state.cancel) {
              state.cancel = cancel
              if (cancel) tick()
              setRecording((now) => now && { ...now, cancel })
            }
          }
        },
        onPanResponderRelease: () => {
          const state = recState.current
          if (!state.active || state.locked) return
          if (state.cancel) discardVoice()
          else if (!state.opened || performance.now() - state.pressedAt < TAP_MS) lockVoice()
          else stopVoice()
        },
        onPanResponderTerminate: () => {
          const state = recState.current
          if (state.active && !state.locked) discardVoice()
        },
        onPanResponderTerminationRequest: () => false
      }),
    [roomId, thread]
  )

  const left = MAX_VOICE_MS - elapsed
  const note = recording
    ? left <= NEAR_VOICE_MS
      ? t('{time} left', { time: clock(Math.max(0, left)) })
      : recording.locked || recording.cancel
        ? ''
        : t('Slide up to keep recording hands-free')
    : review?.reached
      ? t('Voice messages are up to 5 minutes')
      : ''

  return {
    recording,
    review,
    levels,
    elapsed,
    grow,
    holdMic,
    note,
    startVoice,
    startHandsFree,
    stopVoice,
    discardVoice,
    sendReview
  }
}

export type Voice = ReturnType<typeof useVoice>
