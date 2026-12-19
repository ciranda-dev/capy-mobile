/* global __DEV__ */
// Dev builds only (registered when __DEV__): the hold-to-record overlay (parts/HoldRecord.tsx)
// over a stand-in of the room, with a stand-in for the camera's picture, for checking its look on
// a simulator with no camera and no finger:
//   capy://dev/chat.DevHold?ready=0|1&cancel=0|1&elapsed=<s>&max=<s>&theme=light|dark&run=1
// run=1 lets the time go on from `elapsed` at a second a second. Nothing of it records or sends.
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
  // the same screen opened again with other params starts over from them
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
      {/* the composer's place: the pill and the button stay under the finger */}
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
