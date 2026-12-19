// Holding the composer's camera button records a video message at once (0.0.3 item 5; the
// desktop's hold.js): this is what the hold shows, over the room's messages and above the
// composer, while the finger stays down. The front camera's picture in a frame the size of a hand,
// a red dot and the time in its corner, the clip's limit as a thin bar filling along its foot, and
// under it what the finger does next: "Let go to check it" (0.0.4 item 10: letting go stops it into
// the review, nothing goes by itself) with "Slide away to cancel", or, slid away, the frame tinted
// red and "Let go to throw it away". Nothing here records, sends or hears the finger: the
// composer's camera button (the calls work of 0.0.3) opens the camera, starts and stops the
// recording and reads the slide, and draws this with what it knows. The look of it is this file's;
// its haptics too: a medium tick when the picture comes (the recording starts) and a light one
// each time the slide crosses the cancel line.
//
//   <HoldRecord preview={<media.Camera … />} ready={state === 'recording'} elapsed={ms}
//     max={MAX_SECONDS * 1000} cancel={slidAway} />
//
// It fills whatever it's put in (position absolute, every edge 0): put it over the message list,
// not over the composer, so the pill and the button stay where the finger is.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  AccessibilityInfo,
  Animated,
  Easing,
  I18nManager,
  View,
  useWindowDimensions
} from 'react-native'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { Icon, T } from '../../../ui'
import { clock } from '../lib/words'
import { FitText } from './Fit'
import { tick } from './native'

const NEAR_MS = 15 * 1000 // the line says how much is left from here

export type HoldRecordProps = {
  preview: ReactNode // the front camera's picture (the media area's Camera), or nothing yet
  ready: boolean // the camera gives a picture and the recording runs: the dot and the time go
  elapsed: number // ms recorded so far
  max: number // ms a video message may hold (the camera panel's limit): the bar along the foot
  cancel: boolean // the finger slid away: letting go throws it away
}

export function HoldRecord({ preview, ready, elapsed, max, cancel }: HoldRecordProps) {
  const theme = useTheme()
  const { width } = useWindowDimensions()
  const [calm, setCalm] = useState(false) // Reduce motion: nothing pulses, nothing slides
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => setCalm(!!on))
      .catch(() => {})
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setCalm)
    return () => sub.remove()
  }, [])

  // The frame rises from the composer's edge as the hold starts, and settles
  const rise = useRef(new Animated.Value(calm ? 1 : 0)).current
  useEffect(() => {
    if (calm) {
      rise.setValue(1)
      return
    }
    Animated.spring(rise, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 4 }).start()
  }, [calm, rise])

  // The dot breathes while the recording runs (a 1.2 s pulse); still with Reduce motion
  const pulse = useRef(new Animated.Value(1)).current
  useEffect(() => {
    if (!ready || calm) {
      pulse.setValue(1)
      return
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.35,
          duration: 600,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 600,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true
        })
      ])
    )
    loop.start()
    return () => loop.stop()
  }, [ready, calm, pulse])

  // The feel: a medium tick as the recording starts, a light one each time the slide crosses the
  // cancel line
  const was = useRef({ ready: false, cancel: false })
  useEffect(() => {
    if (ready && !was.current.ready) tick('medium')
    if (cancel !== was.current.cancel && ready) tick()
    was.current = { ready, cancel }
  }, [ready, cancel])

  const left = Math.max(0, max - elapsed)
  const fill = max > 0 ? Math.min(1, elapsed / max) : 0
  // the frame: 3:4, as wide as the screen leaves (a phone's 48 dp margins), never over 300
  const frameWidth = Math.min(300, width - 48)
  const frameHeight = Math.round((frameWidth * 4) / 3)
  const danger = theme.dangerStrong
  const line = cancel
    ? t('Let go to throw it away')
    : !ready
      ? t('Opening the camera…')
      : left <= NEAR_MS
        ? t('{time} left', { time: clock(left) })
        : t('Let go to check it')

  return (
    <View
      pointerEvents='none'
      accessibilityViewIsModal
      accessibilityLiveRegion='polite'
      accessibilityLabel={
        cancel
          ? t('Let go to throw it away')
          : ready
            ? t('Recording a video message') + ', ' + clock(elapsed)
            : t('Opening the camera…')
      }
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        justifyContent: 'flex-end',
        alignItems: 'center',
        backgroundColor: 'rgba(5,4,12,0.58)'
      }}
    >
      <Animated.View
        style={{
          alignItems: 'center',
          gap: 14,
          paddingBottom: 18,
          opacity: rise,
          transform: [
            {
              translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [24, 0] })
            },
            { scale: rise.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }
          ]
        }}
      >
        <View
          style={{
            width: frameWidth,
            height: frameHeight,
            borderRadius: 24,
            overflow: 'hidden',
            backgroundColor: '#05040a',
            borderWidth: 2,
            borderColor: cancel ? danger : 'rgba(255,255,255,0.22)'
          }}
        >
          <View style={{ flex: 1 }}>{preview}</View>
          {/* a red wash when the finger slid away: what the let-go throws away */}
          {cancel ? (
            <View
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: 0,
                right: 0,
                backgroundColor: 'rgba(229,72,77,0.28)'
              }}
            />
          ) : null}
          {/* the dot and the time, in the frame's start corner */}
          <View
            style={{
              position: 'absolute',
              top: 12,
              start: 12,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 7,
              paddingStart: 10,
              paddingEnd: 11,
              height: 30,
              borderRadius: 15,
              backgroundColor: 'rgba(5,4,12,0.62)'
            }}
          >
            <Animated.View
              style={{
                width: 9,
                height: 9,
                borderRadius: 5,
                backgroundColor: ready ? danger : 'rgba(255,255,255,0.45)',
                opacity: ready ? pulse : 1
              }}
            />
            <FitText
              size={13}
              mono
              weight={600}
              color='#fff'
              shown={clock(elapsed)}
              variants={['00:00']}
            />
          </View>
          {/* the clip's limit: a thin bar along the foot, inside the frame, that fills as the
              time goes (amber near the end, red when the let-go throws it away) */}
          <View
            style={{
              position: 'absolute',
              bottom: 12,
              left: 14,
              right: 14,
              height: 3,
              borderRadius: 2,
              overflow: 'hidden',
              backgroundColor: 'rgba(255,255,255,0.28)'
            }}
          >
            <View
              style={{
                width: `${Math.round(fill * 100)}%`,
                height: 3,
                borderRadius: 2,
                backgroundColor: cancel ? danger : left <= NEAR_MS ? theme.warning : '#fff',
                alignSelf: I18nManager.isRTL ? 'flex-end' : 'flex-start'
              }}
            />
          </View>
        </View>
        {/* the two lines keep their room in every state, so the frame never moves (10.8) */}
        <View style={{ alignItems: 'center', gap: 4, paddingHorizontal: 24, minHeight: 44 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {cancel ? (
              <Icon name='trash' size={16} color={theme.danger} />
            ) : ready && left > NEAR_MS ? (
              <Icon name='check' size={16} color='#fff' />
            ) : null}
            <T size={15} weight={600} color={cancel ? theme.danger : '#fff'} numberOfLines={1}>
              {line}
            </T>
          </View>
          {cancel ? null : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Icon
                name={I18nManager.isRTL ? 'chev-r' : 'chev-l'}
                size={13}
                color='rgba(255,255,255,0.7)'
              />
              <T size={13} color='rgba(255,255,255,0.7)' numberOfLines={1}>
                {t('Slide away to cancel')}
              </T>
            </View>
          )}
        </View>
      </Animated.View>
    </View>
  )
}
