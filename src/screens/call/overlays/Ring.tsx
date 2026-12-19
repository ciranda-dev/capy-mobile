// C1: someone started a call in one of your rooms (desktop call/ring.js): full screen while Capy is
// open (spec §6: no server wakes a phone): the room's face, its name, who is calling and how many
// are in it, "End-to-end encrypted, peer to peer", Decline and Join, and Join with camera. Join goes
// to the lobby, as the desktop's does. A full call's Join is off and says why (1.0.10). A secure
// room's ring names nobody and no room. It rings and vibrates from state/ring.ts, whatever is drawn.
// 0.0.5: two rings pulse out of the room's face while it rings (the desktop's call-ripple: 1.8 s,
// the second 0.9 s behind, its ease), one still ring with Reduce motion on.
// 15.16: your call on another device is a quiet card at the top instead (your face, "Your call is
// on another device", the room and how many are in it, you once; Not now and Join), no sound and
// no pulse.
import { useEffect, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  Animated,
  AppState,
  BackHandler,
  Easing,
  Pressable,
  View
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { StatusBar } from 'expo-status-bar'
import { useTheme } from '../../../theme/theme'
import { Avatar, Icon, T } from '../../../ui'
import { t } from '../../../i18n'
import { useMe } from '../../../store/me'
import { getRoom, roomLook } from '../../../store/rooms'
import * as ring from '../state/ring'
import { fullOf, nameOf, signal as callsSignal } from '../state/calls'
import { openCall } from '../state/session'
import { stage } from '../parts/colors'
import { useSharing } from '../../../store/sharing'

const { callerOf } = ring

export function Ring() {
  ring.signal.use()
  callsSignal.use()
  const { state } = useMe()
  const ringing = ring.ringingNow()
  // Back declines a ring (the quiet card leaves Back to the screen under it)
  useEffect(() => {
    if (!ringing || ringing.quiet) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      ring.stop()
      return true
    })
    return () => sub.remove()
  }, [ringing?.id])
  if (!ringing || state !== 'ready') return null
  if (ringing.quiet) return <ElsewhereCard roomId={ringing.roomId} />
  return <RingCard roomId={ringing.roomId} />
}

// 15.16: the quiet card, over the top of whatever screen is up; it lets the rest be touched
function ElsewhereCard({ roomId }: { roomId: string }) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const { me } = useMe()
  // 0.0.4 item 6: while you share your screen the card is on it too: no room is named
  const sharing = useSharing()
  const ringing = ring.ringingNow()
  if (!ringing || !me) return null
  const room = getRoom(roomId)
  const roomName = room?.secure
    ? t('A call in a secure room')
    : (!sharing && room?.name) || t('A room')
  const join = () => {
    ring.stop()
    openCall(roomId, {})
  }
  return (
    <View
      pointerEvents='box-none'
      style={{ position: 'absolute', top: insets.top + 8, start: 12, end: 12 }}
    >
      <View
        accessibilityLiveRegion='polite'
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          padding: 12,
          borderRadius: 18,
          backgroundColor: theme.panel,
          borderWidth: 1,
          borderColor: theme.borderStrong
        }}
      >
        <Avatar name={me.name || '?'} look={me.look ?? 0} photo={me.photo} size={40} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={15} weight={700} numberOfLines={2} accessibilityRole='header'>
            {t('Your call is on another device')}
          </T>
          <T size={13} muted numberOfLines={1}>
            {roomName + ' · ' + t('{count} in call', { count: ringing.others.length + 1 })}
          </T>
        </View>
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Not now')}
          onPress={ring.stop}
          hitSlop={6}
          style={({ pressed }) => ({
            width: 40,
            height: 40,
            borderRadius: 20,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? theme.rowPressed : theme.surface2
          })}
        >
          <Icon name='x' size={18} color={theme.text2} />
        </Pressable>
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={t('Join')}
          onPress={join}
          style={({ pressed }) => ({
            minHeight: 40,
            paddingHorizontal: 14,
            borderRadius: 20,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            backgroundColor: pressed ? theme.btnJoinBgActive : theme.btnJoinBg
          })}
        >
          <Icon name='phone' size={16} color={theme.btnJoinInk} />
          <T size={14} weight={700} color={theme.btnJoinInk}>
            {t('Join')}
          </T>
        </Pressable>
      </View>
    </View>
  )
}

function RingCard({ roomId }: { roomId: string }) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  // 0.0.4 item 6: while you share your screen the card is on it too: nobody and no room named
  const sharing = useSharing()
  const ringing = ring.ringingNow()
  if (!ringing) return null
  const room = getRoom(roomId)
  const secret = !!room?.secure
  const caller = callerOf(ringing.others)
  const callerName = nameOf(roomId, caller.key)
  const count = ringing.others.length
  const full = fullOf(roomId, ringing.others)
  const roomName = secret ? t('A call in a secure room') : (!sharing && room?.name) || t('A room')
  // whoever has been in the call longest is in it, which is all this phone knows (P43)
  const [before, after] = t('{names} is in the call.').split('{names}')
  const join = (camera: boolean) => {
    if (fullOf(roomId)) return
    ring.stop()
    openCall(roomId, { camera })
  }
  return (
    <View
      accessibilityViewIsModal
      accessibilityLiveRegion='assertive'
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        start: 0,
        end: 0,
        backgroundColor: stage.bg,
        paddingTop: insets.top + 18,
        paddingBottom: insets.bottom + 12,
        paddingHorizontal: 24,
        alignItems: 'center'
      }}
    >
      <StatusBar style='light' />
      <View
        style={{
          width: 156,
          height: 156,
          borderRadius: 78,
          backgroundColor: 'rgba(95,212,160,0.08)',
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <View
          style={{
            width: 136,
            height: 136,
            borderRadius: 68,
            backgroundColor: 'rgba(95,212,160,0.18)',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <Pulse />
          <Avatar
            name={(!sharing && room?.name) || '?'}
            look={room ? roomLook(room) : 0}
            photo={sharing ? undefined : room?.photo}
            size={120}
          />
        </View>
      </View>
      <T
        size={26}
        weight={800}
        color='#ffffff'
        align='center'
        style={{ marginTop: 18, letterSpacing: -0.26 }}
        accessibilityRole='header'
      >
        {roomName}
      </T>
      <T size={16} color={stage.sub} align='center' style={{ marginTop: 10 }}>
        {secret || sharing ? (
          t('Incoming call')
        ) : (
          <>
            {before}
            <T size={16} weight={700} color='#f2eef8'>
              {callerName}
            </T>
            {after}
            {' · ' +
              (full
                ? t('This call is full · {count} of {limit}', full)
                : t('{count} in the call', { count }))}
          </>
        )}
      </T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
        <Icon name='lock' size={16} color={stage.sub} />
        <T size={13} color={stage.sub}>
          {t('End-to-end encrypted')}
        </T>
      </View>
      <View style={{ flex: 1 }} />
      <View style={{ flexDirection: 'row', gap: 56, paddingBottom: 36 }}>
        <RoundAction
          icon='hangup'
          color={theme.btnHangupBg}
          pressedColor={theme.btnHangupBgActive}
          ink={theme.btnHangupInk}
          label={t('Decline')}
          onPress={ring.stop}
        />
        <RoundAction
          icon='phone'
          color={theme.btnJoinBg}
          pressedColor={theme.btnJoinBgActive}
          ink={theme.btnJoinInk}
          label={t('Join')}
          disabled={!!full}
          hint={full ? t('This call is full · {count} of {limit}', full) : undefined}
          onPress={() => join(false)}
        />
      </View>
      <Pressable
        accessibilityRole='button'
        accessibilityState={{ disabled: !!full }}
        disabled={!!full}
        onPress={() => join(true)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          minHeight: 36,
          paddingHorizontal: 12,
          borderRadius: theme.android ? 999 : 10,
          borderWidth: 1,
          borderColor: full ? theme.btn2LineOff : theme.accentBorder,
          backgroundColor: pressed ? theme.accentSoft : 'transparent',
          marginBottom: 12
        })}
      >
        <Icon name='video' size={18} color={full ? theme.btn2InkOff : theme.accent} />
        <T size={14} weight={600} color={full ? theme.btn2InkOff : theme.accent}>
          {t('Join with camera')}
        </T>
      </Pressable>
    </View>
  )
}

// The pulse (the desktop's .ring__face::before/::after, call-ripple): two 2 pt rings the size of the
// face grow to 1.5× (the desktop's 1.8 would reach the room's name) and fade from 0.6, over 1.8 s
// on its ease, the second 0.9 s behind; above the halos, under the face. Reduce motion: one still
// ring at 1.15×, 0.5. It stops with the ring (this unmounts), and while Capy is in the background.
// Screen readers hear nothing of it
const PULSE = { size: 120, stroke: 2, from: 1, to: 1.5, opacity: 0.6, ms: 1800, stagger: 900 }

function Pulse() {
  const [calm, setCalm] = useState(false)
  const [front, setFront] = useState(AppState.currentState !== 'background')
  const first = useRef(new Animated.Value(0)).current
  const second = useRef(new Animated.Value(0)).current
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(setCalm)
      .catch(() => {})
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setCalm)
    const app = AppState.addEventListener('change', (next) => setFront(next !== 'background'))
    return () => {
      motion.remove()
      app.remove()
    }
  }, [])
  useEffect(() => {
    if (calm || !front) return
    const grow = (value: Animated.Value) =>
      Animated.loop(
        Animated.timing(value, {
          toValue: 1,
          duration: PULSE.ms,
          easing: Easing.bezier(0.2, 0.7, 0.2, 1),
          useNativeDriver: true
        })
      )
    first.setValue(0)
    second.setValue(0)
    const motion = Animated.parallel([
      grow(first),
      Animated.sequence([Animated.delay(PULSE.stagger), grow(second)])
    ])
    motion.start()
    return () => motion.stop()
  }, [calm, front, first, second])
  const circle = {
    position: 'absolute' as const,
    width: PULSE.size,
    height: PULSE.size,
    borderRadius: PULSE.size / 2,
    borderWidth: PULSE.stroke,
    borderColor: stage.pulse
  }
  const ring = (value: Animated.Value) => ({
    ...circle,
    opacity: value.interpolate({ inputRange: [0, 1], outputRange: [PULSE.opacity, 0] }),
    transform: [
      { scale: value.interpolate({ inputRange: [0, 1], outputRange: [PULSE.from, PULSE.to] }) }
    ]
  })
  return (
    <View
      pointerEvents='none'
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
      style={{
        position: 'absolute',
        width: PULSE.size,
        height: PULSE.size,
        alignItems: 'center',
        justifyContent: 'center'
      }}
    >
      {calm ? (
        <View style={{ ...circle, opacity: 0.5, transform: [{ scale: 1.15 }] }} />
      ) : (
        <>
          <Animated.View style={ring(first)} />
          <Animated.View style={ring(second)} />
        </>
      )}
    </View>
  )
}

function RoundAction({
  icon,
  color,
  pressedColor,
  ink,
  label,
  onPress,
  disabled,
  hint
}: {
  icon: string
  color: string
  pressedColor?: string
  ink: string
  label: string
  onPress: () => void
  disabled?: boolean
  hint?: string
}) {
  return (
    <View style={{ alignItems: 'center', gap: 8 }}>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={hint || label}
        accessibilityState={{ disabled: !!disabled }}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => ({
          width: 72,
          height: 72,
          borderRadius: 36,
          // the controls' standard: off is the off fill, pressed a darker fill (M6), never a fade
          backgroundColor: disabled ? '#3a3550' : pressed ? (pressedColor ?? color) : color,
          alignItems: 'center',
          justifyContent: 'center'
        })}
      >
        <Icon name={icon} size={30} color={disabled ? '#8e88a8' : ink} />
      </Pressable>
      <T size={14} color='#f2eef8'>
        {label}
      </T>
    </View>
  )
}
