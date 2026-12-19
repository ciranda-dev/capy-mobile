import { useCallback, useRef, useState } from 'react'
import { View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import { T } from '../../../ui'

export function useToast() {
  const [text, setText] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const show = useCallback((words: string, ms = 2600) => {
    if (timer.current) clearTimeout(timer.current)
    setText(words)
    timer.current = setTimeout(() => setText(''), ms)
  }, [])
  return { text, show }
}

export function Toast({ text }: { text: string }) {
  const theme = useTheme()
  if (!text) return null
  return (
    <View
      pointerEvents='none'
      accessibilityLiveRegion='polite'
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 12,
        alignItems: 'center',
        zIndex: 10
      }}
    >
      <View
        style={{
          maxWidth: '86%',
          paddingVertical: 9,
          paddingHorizontal: 14,
          borderRadius: 14,
          backgroundColor: theme.surface2,
          borderWidth: 1,
          borderColor: theme.borderStrong
        }}
      >
        <T size={14} weight={600} color={theme.text} align='center'>
          {text}
        </T>
      </View>
    </View>
  )
}
