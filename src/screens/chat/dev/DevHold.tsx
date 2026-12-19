/* global __DEV__ */
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { LinearGradient } from 'expo-linear-gradient'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as settings from '../../../store/settings'
import { useTheme } from '../../../theme/theme'
import { T } from '../../../ui'
import { HoldRecord } from '../parts/HoldRecord'

type Params = {
  ready?: string
  cancel?: string
  elapsed?: string
  max?: string
  theme?: string
  run?: string
}

export function DevHold({ route }: { route: { params?: Params } }) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const params = route.params || {}
  const ready = params.ready !== '0'
  const cancel = params.cancel === '1'
  const max = (Number(params.max) || 120) * 1000
  const [elapsed, setElapsed] = useState((Number(params.elapsed) || 0) * 1000)
  useEffect(() => {
    setElapsed((Number(params.elapsed) || 0) * 1000)
  }, [params.elapsed, params.ready, params.cancel])
  useEffect(() => {
    if (params.theme) settings.set('theme', params.theme)
  }, [params.theme])
  useEffect(() => {
    if (params.run !== '1' || !ready) return
    const timer = setInterval(() => setElapsed((now) => Math.min(max, now + 250)), 250)
    return () => clearInterval(timer)
  }, [params.run, ready, max])
  if (!__DEV__) return null
  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <View style={{ flex: 1, paddingTop: insets.top + 60, paddingHorizontal: 16, gap: 10 }}>
        {['Boss', 'Ta lento', 'The messages of the room, under the hold'].map((text, i) => (
          <View
            key={i}
            style={{
              alignSelf: i % 2 ? 'flex-end' : 'flex-start',
              paddingVertical: 9,
              paddingHorizontal: 13,
              borderRadius: 18,
              backgroundColor: i % 2 ? theme.accent : theme.surface
            }}
          >
            <T color={i % 2 ? theme.onAccent : theme.text}>{text}</T>
          </View>
        ))}
        <HoldRecord
          preview={
            ready ? (
              <LinearGradient
                colors={['#6b5bd6', '#2b2440', '#e7a3c4']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={{ flex: 1 }}
              />
            ) : null
          }
          ready={ready}
          elapsed={elapsed}
          max={max}
          cancel={cancel}
        />
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: 12,
          paddingTop: 8,
          paddingBottom: insets.bottom + 6
        }}
      >
        <View
          style={{
            flex: 1,
            height: 46,
            borderRadius: 23,
            backgroundColor: theme.surface,
            borderWidth: 1,
            borderColor: theme.accentBorder
          }}
        />
        <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: theme.accent }} />
      </View>
    </View>
  )
}
