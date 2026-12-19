/* global __DEV__ */
import { useEffect, useMemo, useRef } from 'react'
import { Animated, Dimensions, I18nManager, PanResponder, Platform, View } from 'react-native'
import { useTheme } from '../../../theme/theme'
import type { Room } from '../../../store/rooms'
import { Icon } from '../../../ui'
import { swiping } from '../lib/compose'
import { SWIPE, armedAt, followOf, horizontal, startsSwipe } from '../lib/swipe'
import { devRow } from '../lib/dev'
import { tick } from './native'

const ARROW = 32

export function useSwipeReply({
  room,
  message,
  inert,
  onReply
}: {
  room: Room
  message: any
  inert: boolean
  onReply: (message: any) => void
}) {
  const shift = useRef(new Animated.Value(0)).current
  const armed = useRef(false)
  const latest = useRef({ onReply, message, inert })
  latest.current = { onReply, message, inert }
  const replyable = () =>
    !latest.current.inert &&
    !room.banned &&
    !room.chatMuted &&
    !room.syncing &&
    !room.refused &&
    !room.waiting
  const gesture = useMemo(() => {
    const rtl = I18nManager.isRTL
    const settle = () => {
      armed.current = false
      swiping.set(false)
      Animated.spring(shift, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start()
    }
    return {
      grant() {
        armed.current = false
        swiping.set(true)
      },
      move(dx: number) {
        const follow = followOf(dx, rtl)
        shift.setValue(follow)
        const now = armedAt(follow)
        if (now && !armed.current) tick()
        armed.current = now
      },
      release() {
        const reply = armed.current
        settle()
        if (reply) latest.current.onReply(latest.current.message)
      },
      settle
    }
  }, [shift])
  const swipe = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          replyable() &&
          !horizontal.taken() &&
          startsSwipe({
            dx: g.dx,
            dy: g.dy,
            moveX: g.moveX,
            width: Dimensions.get('window').width,
            rtl: I18nManager.isRTL,
            android: Platform.OS === 'android'
          }),
        onPanResponderGrant: gesture.grant,
        onPanResponderMove: (_, g) => gesture.move(g.dx),
        onPanResponderRelease: gesture.release,
        onPanResponderTerminate: gesture.settle,
        onPanResponderTerminationRequest: () => false
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gesture, room]
  )
  useEffect(() => {
    if (!__DEV__ || inert) return
    return devRow(message.id, (dx, release) => {
      if (!replyable()) return
      gesture.grant()
      gesture.move(dx)
      if (release) gesture.release()
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message.id, inert, gesture])
  return { shift, swipe, replyable }
}

export function ReplyArrow({ shift }: { shift: Animated.Value }) {
  const theme = useTheme()
  const pull = useMemo(() => (I18nManager.isRTL ? Animated.multiply(shift, -1) : shift), [shift])
  return (
    <Animated.View
      pointerEvents='none'
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        start: -ARROW - 10,
        width: ARROW,
        justifyContent: 'center',
        opacity: pull.interpolate({
          inputRange: [0, SWIPE * 0.35, SWIPE],
          outputRange: [0, 0.15, 1],
          extrapolate: 'clamp'
        }),
        transform: [
          {
            scale: pull.interpolate({
              inputRange: [0, SWIPE],
              outputRange: [0.6, 1],
              extrapolate: 'clamp'
            })
          }
        ]
      }}
    >
      <View
        style={{
          width: ARROW,
          height: ARROW,
          borderRadius: ARROW / 2,
          backgroundColor: theme.surface2,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <Icon name='reply' size={17} color={theme.text2} />
        <Animated.View
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            start: 0,
            end: 0,
            borderRadius: ARROW / 2,
            backgroundColor: theme.accent,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pull.interpolate({
              inputRange: [SWIPE - 1, SWIPE],
              outputRange: [0, 1],
              extrapolate: 'clamp'
            })
          }}
        >
          <Icon name='reply' size={17} color={theme.onAccent} />
        </Animated.View>
      </View>
    </Animated.View>
  )
}
