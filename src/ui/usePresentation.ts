// A Modal's lifecycle through present.ts (0.0.2, items 11–13): told `visible` only when no other
// sheet moves and its own last move is done, with its onShow and onDismiss passed on
import { useEffect, useRef, useState } from 'react'
import { Platform } from 'react-native'
import { move, settle, whenSettled } from './present'

// Android's Modal says nothing when it's gone: its window goes with the commit that hid it
const DISMISS_EVENT = Platform.OS === 'ios'
const UNMOUNTED_MS = 500 // a sheet unmounted while shown slides away with nobody to say so

type Phase = 'closed' | 'waiting' | 'opening' | 'open' | 'closing'

// A Modal's `visible`, told to it only when nothing else moves and its own last move is done
// (Sheet, ActionsSheet): `visible` is what the screen wants, the answer what the Modal is told, with
// the Modal's onShow and onDismiss to pass on. onClosed runs once the sheet is gone from the
// screen, so what comes next (a picker, another sheet) opens over Capy itself
export function usePresentation(visible: boolean, onClosed?: () => void) {
  const id = useRef(Symbol('sheet')).current
  const [shown, setShown] = useState(false)
  const phase = useRef<Phase>('closed')
  const want = useRef(visible)
  want.current = visible
  const closed = useRef(onClosed)
  closed.current = onClosed

  // Acts only from a settled phase: a move under way ends by its callback, which steps again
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
  // iOS dropped the move all the same: go on as if it had happened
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
  // Android: the dialog went with the commit that hid it
  useEffect(() => {
    if (!DISMISS_EVENT && !shown && phase.current === 'closing') onDismiss()
  }, [shown])
  useEffect(
    () => () => {
      const was = phase.current
      phase.current = 'closed'
      if (was === 'closed' || was === 'waiting') return settle(id)
      // still on the screen: it slides away now, with nobody to say when it's gone
      move(id, () => closed.current?.(), UNMOUNTED_MS)
    },
    []
  )
  return { visible: shown, onShow, onDismiss }
}
