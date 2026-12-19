// A sheet belongs to its page: when the page leaves the front (a pushed page, a tab, a link), its
// open sheets close, so a Modal never stays over another page
import { useCallback } from 'react'
import { useFocusEffect } from '@react-navigation/native'

export function useCloseOnBlur(...closers: (() => void)[]) {
  useFocusEffect(
    useCallback(
      () => () => {
        for (const close of closers) close()
      },
      // the closers are state setters, stable for the page's life
      // eslint-disable-next-line react-hooks/exhaustive-deps
      []
    )
  )
}
