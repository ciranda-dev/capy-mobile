// C7: the call goes on while you read (the desktop's call in the sidebar, call.js renderDock): a
// green "Back to call · Sprint review 12:08" strip under the status bar, which pushes the screens
// down (a `banner`), and a draggable tile of whoever talks (an `overlay`). Either one goes back to
// the call. While you share your screen (0.0.4 item 6) the strip says so under it, with Stop. The call keeps running across apps and the lock button (the media area's audio mode /
// foreground service, Settings' keepCallInBackground).
import { useMemo, useRef, useState } from 'react'
import { Animated, PanResponder, Pressable, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../../../theme/theme'
import { Icon, T } from '../../../ui'
import { t } from '../../../i18n'
import { useRoom } from '../../../store/rooms'
import * as session from '../state/session'
import { signal as callsSignal } from '../state/calls'
import { callPeople } from '../parts/people'
import { Tile } from '../parts/Tile'
import { CallClock } from '../Call'

const { state } = session

function useMinimized() {
  session.useSession()
  callsSignal.use()
  return !!state.roomId && !state.shown && !state.lobby
}

export function CallBanner() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const minimized = useMinimized()
  const room = useRoom(state.roomId)
  if (!minimized) return null
  const name = room?.name || t('Room')
  const sharing = session.mediaState.sharing === 'on'
  return (
    <View
      style={{
        backgroundColor: theme.successSoft,
        paddingTop: insets.top,
        paddingBottom: 6,
        paddingHorizontal: 12
      }}
    >
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={
          t('Back to the call in {room}', { room: name }) +
          (sharing ? ', ' + t('Sharing your screen') : '')
        }
        onPress={session.showCall}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingVertical: sharing ? 8 : 10,
          paddingHorizontal: 12,
          borderRadius: 14,
          backgroundColor: pressed ? theme.rowPressed : theme.successSoft,
          borderWidth: 1,
          borderColor: theme.successBorder
        })}
      >
        <Icon name='phone' size={18} color={theme.success} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={14} weight={600} color={theme.success} numberOfLines={1}>
            {t('Back to call') + ' · ' + name}
          </T>
          {sharing ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Icon name='monitor' size={14} color={theme.warning} />
              <T size={12.5} weight={600} color={theme.warning} numberOfLines={1}>
                {t('Sharing your screen')}
              </T>
            </View>
          ) : null}
        </View>
        <CallClock size={13} color={theme.success} />
        {sharing ? (
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('Stop sharing your screen')}
            onPress={session.stopShare}
            hitSlop={7}
            style={({ pressed }) => ({
              height: 30,
              paddingHorizontal: 12,
              borderRadius: 999,
              justifyContent: 'center',
              borderWidth: 1,
              borderColor: theme.warning,
              backgroundColor: pressed ? theme.warning : theme.warningSoft
            })}
          >
            {({ pressed }) => (
              <T size={12.5} weight={700} color={pressed ? theme.warningSoft : theme.warning}>
                {t('Stop')}
              </T>
            )}
          </Pressable>
        ) : null}
      </Pressable>
    </View>
  )
}

// The tile, wherever you drag it, against the nearest side
export function CallPip() {
  const minimized = useMinimized()
  if (!minimized) return null
  return <Pip />
}

const W = 110
const H = 150

function Pip() {
  const insets = useSafeAreaInsets()
  const { width, height } = useWindowDimensions()
  const [side, setSide] = useState<'end' | 'start'>('end')
  const top = useRef(insets.top + 150)
  const drag = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dx) + Math.abs(gesture.dy) > 6,
        onPanResponderMove: Animated.event([null, { dx: drag.x, dy: drag.y }], {
          useNativeDriver: false
        }),
        onPanResponderRelease: (_, gesture) => {
          const left = side === 'end' ? width - 12 - W : 12
          const x = left + gesture.dx + W / 2
          top.current = Math.min(
            height - insets.bottom - H - 90,
            Math.max(insets.top + 60, top.current + gesture.dy)
          )
          setSide(x > width / 2 ? 'end' : 'start')
          drag.setValue({ x: 0, y: 0 })
        }
      }),
    [side, width, height, insets.top, insets.bottom, drag]
  )
  const people = callPeople(state.roomId)
  // someone else talking, else someone else, else your other device (15.16), else you
  const shown =
    people.find((person) => !person.me && !person.device && person.speaking) ||
    people.find((person) => !person.me && !person.device) ||
    people.find((person) => person.device) ||
    people.find((person) => person.me)
  if (!shown) return null
  return (
    <View
      pointerEvents='box-none'
      style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }}
    >
      <Animated.View
        {...pan.panHandlers}
        style={{
          position: 'absolute',
          top: top.current,
          left: side === 'end' ? width - 12 - W : 12,
          width: W,
          height: H,
          transform: drag.getTranslateTransform(),
          shadowColor: '#000',
          shadowOpacity: 0.5,
          shadowRadius: 24,
          shadowOffset: { width: 0, height: 18 },
          elevation: 12
        }}
      >
        <Tile person={shown} size='pip' style={{ flex: 1 }} onPress={session.showCall} />
      </Animated.View>
    </View>
  )
}
