import { useCallback } from 'react'
import { useFocusEffect } from '@react-navigation/native'

export function useCloseOnBlur(...closers: (() => void)[]) {
  useFocusEffect(
    useCallback(
      () => () => {
        for (const close of closers) close()
      },
      // eslint-disable-next-line react-hooks/exhaustive-deps
      []
    )
  )
}
