// A6 · Looking for your other devices (the desktop's onboarding/pairing.js): the words are right and
// this phone has nothing of the account, so it looks for your other devices; one that's open lets it
// in by itself. None is needed: after a few seconds it goes on here by itself, as "Continue without
// my other devices" does. 1.0.12 dropped the link code (a device is added by a link now: Link to my
// account). The phone's own truth: the search runs only while this screen is open (Capy in the
// background is suspended)
import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useMe } from '../../store/me'
import { useTheme } from '../../theme/theme'
import { Button, Eyebrow, Fit, T } from '../../ui'
import * as bus from '../../worker/bus'
import { t } from '../../i18n'
import { Frame, Quest } from './Frame'
import { flow, isRecovering } from './flow'

const GO_ON_AFTER = 10000 // ms this phone looks for your other devices before going on (the desktop's)
const GO_ON = 'Continue without my other devices'
const OPENING = 'Opening your account here…'

export function Devices() {
  const theme = useTheme()
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const navigation = useNavigation<any>()
  const { state } = useMe()
  // In: Recovery's last card says where the rooms come from (the first run holds for it)
  useEffect(() => {
    if (state === 'ready' && isRecovering()) navigation.replace('onboarding.RecoveryDone')
  }, [state, navigation])

  const continueHere = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    flow.fresh = true
    setBusy(true)
    bus.command({ type: 'start-fresh' }).catch((err) => {
      setBusy(false)
      setFeedback({ text: t(err.message || 'Something went wrong. Try again.'), error: true })
    })
  }
  useEffect(() => {
    timer.current = setTimeout(continueHere, GO_ON_AFTER)
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // "Use other words": the log out brings the words screen back
  const otherWords = () => {
    if (timer.current) clearTimeout(timer.current)
    flow.otherWords = true
    bus.send({ type: 'logout' })
  }

  return (
    <Frame say='Your words are right! I’m looking for your other devices, if you have any.'>
      <Quest
        eyebrow='Restore · Your other devices'
        steps={3}
        done={2}
        title='Looking for your other devices'
        text='If Capy is open on another device with these words, it lets this one in by itself and your rooms and messages come over; files come when you open them. You don’t need one: your 24 words are enough.'
        actions={
          <View style={{ gap: 2 }}>
            <Button
              kind='primary'
              wide
              label={busy ? t(OPENING) : t(GO_ON)}
              said={busy ? OPENING : GO_ON}
              also={[busy ? GO_ON : OPENING]}
              disabled={busy}
              onPress={continueHere}
            />
            <Button
              kind='quiet'
              wide
              label={t('Use other words')}
              said='Use other words'
              onPress={otherWords}
            />
          </View>
        }
      >
        <View style={{ alignItems: 'center', marginVertical: 20 }}>
          <ActivityIndicator
            size='large'
            color={theme.accent}
            accessibilityLabel={t('Looking for your other devices')}
          />
        </View>
        <Fit
          show='Your rooms and messages come over from your other devices. Open Capy on one of them, now or later: both need to be open at the same time.'
          render={(text) => (
            <T size={13} muted lineHeight={18}>
              {text}
            </T>
          )}
        />
        <Fit
          style={{ marginTop: 6 }}
          show='Keep this screen open: when Capy goes to the background the search pauses.'
          render={(text) => (
            <T size={13} muted lineHeight={18}>
              {text}
            </T>
          )}
        />
        <View style={{ marginTop: 16 }}>
          <Fit
            show='Only have this device?'
            render={(text) => <Eyebrow color={theme.text4}>{text}</Eyebrow>}
          />
        </View>
        <Fit
          style={{ marginTop: 4 }}
          show='In a few seconds Capy goes on here by itself, or continue now. Whatever this device already has stays.'
          render={(text) => (
            <T size={13} muted lineHeight={18}>
              {text}
            </T>
          )}
        />
        {feedback ? (
          <T
            size={13}
            color={feedback.error ? theme.danger : theme.text3}
            style={{ marginTop: 8 }}
            accessibilityLiveRegion='polite'
          >
            {feedback.text}
          </T>
        ) : null}
      </Quest>
    </Frame>
  )
}
