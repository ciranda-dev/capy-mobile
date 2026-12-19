import { useEffect, useRef, useState } from 'react'
import { Platform } from 'react-native'
import { move, settle, whenSettled } from './present'

// Android's Modal says nothing when it's gone: its window goes with the commit that hid it
const DISMISS_EVENT = Platform.OS === 'ios'
const UNMOUNTED_MS = 500

type Phase = 'closed' | 'waiting' | 'opening' | 'open' | 'closing'

export function usePresentation(visible: boolean, onClosed?: () => void) {
  const id = useRef(Symbol('sheet')).current
  const [shown, setShown] = useState(false)
  const phase = useRef<Phase>('closed')
  const want = useRef(visible)
  want.current = visible
  const closed = useRef(onClosed)
  closed.current = onClosed

  const stepRef = useRef(() => {})
  stepRef.current = () => {
    const now = phase.current
    if (want.current && now === 'closed') {
      phase.current = 'waiting'
      whenSettled().then(() => {
        if (phase.current !== 'waiting') return
        if (!want.current) {
          phase.current = 'closed'
          return
        }
        phase.current = 'opening'
        move(id, shownAnyway)
        setShown(true)
      })
    } else if (!want.current && now === 'waiting') {
      phase.current = 'closed'
    } else if (!want.current && now === 'open') {
      phase.current = 'closing'
      move(id, goneAnyway)
      setShown(false)
    }
  }
  const again = () => stepRef.current()

  function onShow() {
    if (phase.current !== 'opening') return
    phase.current = 'open'
    settle(id)
    again()
  }
  function onDismiss() {
    if (phase.current !== 'closing') return
    phase.current = 'closed'
    settle(id)
    closed.current?.()
    again()
  }
  function shownAnyway() {
    if (phase.current !== 'opening') return
    phase.current = 'open'
    again()
  }
  function goneAnyway() {
    if (phase.current !== 'closing') return
    phase.current = 'closed'
    closed.current?.()
    again()
  }

  useEffect(() => {
    again()
  }, [visible])
  useEffect(() => {
    if (!DISMISS_EVENT && !shown && phase.current === 'closing') onDismiss()
  }, [shown])
  useEffect(
    () => () => {
      const was = phase.current
      phase.current = 'closed'
      if (was === 'closed' || was === 'waiting') return settle(id)
      move(id, () => closed.current?.(), UNMOUNTED_MS)
    },
    []
  )
  return { visible: shown, onShow, onDismiss }
}
