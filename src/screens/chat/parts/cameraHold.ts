import { useEffect, useMemo, useRef } from 'react'
import { I18nManager, PanResponder } from 'react-native'
import { HOLD_MS, slidAway } from '../lib/hold'

export type CameraHandlers = {
  onCamera?: (hold: boolean) => void
  onCameraRelease?: () => void
  onCameraSlide?: (cancel: boolean) => void
  onCameraCancel?: () => void
}

export function useCameraHold(handlers: CameraHandlers) {
  const camHold = useRef({
    timer: null as ReturnType<typeof setTimeout> | null,
    held: false,
    cancel: false
  })
  const camLatest = useRef(handlers)
  camLatest.current = handlers
  const holdCamera = useMemo(() => {
    const clear = () => {
      const state = camHold.current
      if (state.timer) clearTimeout(state.timer)
      state.timer = null
    }
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        const state = camHold.current
        clear()
        state.held = false
        state.cancel = false
        state.timer = setTimeout(() => {
          state.timer = null
          state.held = true
          camLatest.current.onCamera?.(true)
        }, HOLD_MS)
      },
      onPanResponderMove: (_, g) => {
        const state = camHold.current
        if (!state.held) return
        const cancel = slidAway(g.dx, I18nManager.isRTL)
        if (cancel === state.cancel) return
        state.cancel = cancel
        camLatest.current.onCameraSlide?.(cancel)
      },
      onPanResponderRelease: () => {
        const state = camHold.current
        const tapped = state.timer !== null
        clear()
        if (tapped) camLatest.current.onCamera?.(false)
        else if (state.held) camLatest.current.onCameraRelease?.()
        state.held = false
      },
      onPanResponderTerminate: () => {
        const state = camHold.current
        clear()
        if (state.held) camLatest.current.onCameraCancel?.()
        state.held = false
      },
      onPanResponderTerminationRequest: () => !camHold.current.held
    })
  }, [])
  useEffect(
    () => () => {
      if (camHold.current.timer) clearTimeout(camHold.current.timer)
    },
    []
  )
  return holdCamera
}
