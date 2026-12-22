import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ScrollView, Share, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Clipboard from 'expo-clipboard'
import { useTheme } from '../../theme/theme'
import {
  Button,
  ButtonRow,
  Cell,
  Group,
  SaysItIs,
  Screen,
  Sheet,
  StageTile,
  Strip,
  Switch,
  T,
  TopBar
} from '../../ui'
import { QrCode } from '../../ui/QrCode'
import { t } from '../../i18n'
import { useBrightScreen } from '../rooms/parts/bright'
import { cancelLock } from '../../lock/state'
import { clock } from '../../lock/time'
import { deviceIcon } from '../onboarding/linking'
import { useMe } from '../../store/me'
import { askWordsGate } from '../../lock/gate'
import { forgetSend, isLive, sendViewOf, useWordsSend } from './wordsSend'
import { WordsSendStatus } from './parts/WordsSend'
import {
  acceptAfter,
  answer,
  askerKindOf,
  askerOf,
  askLinkState,
  cancelLink,
  phaseOf,
  setScreenOpen,
  startLink,
  useDeviceLink
} from './deviceLink'

const CLOSES_AFTER = 3000
const WORDS_START_WITHIN = 20000
const QR_SIZE = 248

export default function AddDevice() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<any>()
  const link = useDeviceLink()
  const { made, state, failed } = link
  const [now, setNow] = useState(Date.now())
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no')
  const [showing, setShowing] = useState(false)
  const [accepting, setAccepting] = useState(false)
  const { me } = useMe()
  const [withWords, setWithWords] = useState(false)
  const [wordsAsked, setWordsAsked] = useState(false)
  const [wordsLate, setWordsLate] = useState(false)
  const [wordsStarted, setWordsStarted] = useState(false)
  const [lockFailed, setLockFailed] = useState(false)
  const wordsSend = useWordsSend()
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const phase = failed ? 'failed' : phaseOf(state.state)
  const unused = useRef(false)
  unused.current = phase === 'live' && state.state !== 'taken'

  useEffect(() => {
    setScreenOpen(true)
    startLink()
    askLinkState()
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => {
      setScreenOpen(false)
      clearInterval(timer)
      if (copiedTimer.current) clearTimeout(copiedTimer.current)
      if (unused.current) cancelLink()
      cancelLock()
    }
  }, [])
  const addedCode = state.state === 'added' ? state.code : ''
  const wordsSeen =
    wordsAsked && state.state === 'added' && sendViewOf(wordsSend, addedCode).phase !== 'idle'
  const waitsForWords = wordsAsked && (!wordsLate || wordsStarted)
  const late = wordsLate && !wordsStarted
  const sendLive = isLive(sendViewOf(wordsSend).phase)
  useEffect(() => {
    if (state.state !== 'added' || waitsForWords) return
    const timer = setTimeout(() => navigation.canGoBack() && navigation.goBack(), CLOSES_AFTER)
    return () => clearTimeout(timer)
  }, [state.state, waitsForWords, navigation])
  useEffect(() => {
    if (wordsSeen) setWordsStarted(true)
  }, [wordsSeen])
  useEffect(() => {
    if (state.state !== 'added' || !wordsAsked || wordsStarted) return
    const timer = setTimeout(() => setWordsLate(true), WORDS_START_WITHIN)
    return () => clearTimeout(timer)
  }, [state.state, wordsAsked, wordsStarted])
  useEffect(() => {
    if (phase !== 'asked') setWithWords(false)
  }, [phase])

  const live = (phase === 'live' || phase === 'none') && state.state !== 'taken'
  const bright = useBrightScreen(live && !!made)
  const expires = state.expires || made?.expires || 0
  const left = clock(Math.max(0, expires - now))
  const name = askerOf(state)

  const copy = async () => {
    if (!made) return
    let ok = true
    try {
      await Clipboard.setStringAsync(made.link)
    } catch {
      ok = false
    }
    setCopied(ok ? 'yes' : 'failed')
    if (copiedTimer.current) clearTimeout(copiedTimer.current)
    copiedTimer.current = setTimeout(() => setCopied('no'), 1600)
  }
  const share = () => {
    if (made) Share.share({ message: made.link }).catch(() => {})
  }
  const accept = async () => {
    if (accepting) return
    const words = withWords && !sendLive
    setAccepting(true)
    setLockFailed(false)
    try {
      const gate = words
        ? () =>
            askWordsGate('send', 'send your 24 words', {
              title: t('Add {name} and send it your 24 words?', { name })
            })
        : () =>
            askWordsGate('accept', 'add a device', {
              title: t('Add {name} to your account?', { name })
            })
      if ((await acceptAfter(gate, words)) && words) {
        forgetSend()
        setWordsLate(false)
        setWordsStarted(false)
        setWordsAsked(true)
      }
    } catch {
      setLockFailed(true)
    } finally {
      setAccepting(false)
    }
  }
  const again = () => {
    setWithWords(false)
    setWordsAsked(false)
    setWordsLate(false)
    setWordsStarted(false)
    startLink({ fresh: true })
  }

  let stage: ReactNode
  let foot = ''
  let footTone = theme.text3
  let actions: ReactNode
  if (phase === 'failed') {
    stage = (
      <StageTile
        tall
        kind='bad'
        glyph='alert'
        line={t(failed || 'Something went wrong. Try again.')}
      />
    )
    foot = t('Neither device was added.')
    actions = (
      <>
        <Button kind='quiet' label={t('Dismiss')} onPress={() => navigation.goBack()} />
        <Button kind='primary' icon='qr' label={t('Make a new link')} onPress={again} />
      </>
    )
  } else if (phase === 'asked' || phase === 'busy') {
    const busy = phase === 'busy'
    stage = (
      <>
        <StageTile tall kind='rings' glyph='smartphone'>
          <View style={{ alignSelf: 'stretch', padding: 14, gap: 10, flex: 1 }}>
            <T size={18} weight={700} accessibilityRole='header'>
              {t('Add this device?')}
            </T>
            <T size={12.5} muted lineHeight={17}>
              {t(
                'A device used your link and asks to be added. Accept only if it is yours, asking right now: it then gets your rooms and messages.'
              )}
            </T>
            <SaysItIs
              label={t('Says it is')}
              icon={deviceIcon(state.platform)}
              name={name}
              platform={askerKindOf(state)}
            />
            <T size={12.5} muted lineHeight={17}>
              {t('This is what the device says it is. Not yours? Decline.')}
            </T>
          </View>
        </StageTile>
        {me?.words && !sendLive ? (
          <Group style={{ marginHorizontal: 0, marginTop: 0, marginBottom: 12 }}>
            <Cell
              title={t('Also send the 24 words to this device')}
              subtitle={t(
                'Then it can add devices and recover the account too. It asks there before they go over.'
              )}
              right={
                <Switch
                  value={withWords}
                  onValueChange={setWithWords}
                  label={t('Also send the 24 words to this device')}
                  disabled={busy || accepting}
                />
              }
            />
          </Group>
        ) : null}
      </>
    )
    foot = lockFailed
      ? t('Couldn’t ask the lock. Try again.')
      : t('{time} left to answer.', { time: left })
    if (lockFailed) footTone = theme.danger
    actions = (
      <>
        <Button
          kind='quiet'
          label={t('Decline')}
          disabled={busy || accepting}
          onPress={() => answer(false)}
        />
        <Button
          kind='primary'
          icon='check'
          label={busy ? t('Adding…') : t('Accept')}
          said={busy ? 'Adding…' : 'Accept'}
          also={[busy ? 'Accept' : 'Adding…']}
          busy={busy || accepting}
          onPress={accept}
        />
      </>
    )
  } else if (state.state === 'added') {
    stage = (
      <>
        <StageTile
          tall={!wordsAsked || late}
          kind='ok'
          glyph='check'
          line={t('{name} is added.', { name })}
          sub={t(
            'Your rooms and messages are going over to it. Keep Capy open here a while; both need to be open at the same time.'
          )}
        />
        {wordsAsked && !late ? (
          <WordsSendStatus to={name} code={addedCode} pending={!wordsStarted} />
        ) : null}
      </>
    )
    foot = late
      ? t(
          'The words didn’t start going over. Send them from Settings → Recovery words → Send to another device.'
        ) +
        ' ' +
        t('Done. This closes by itself.')
      : waitsForWords
        ? ''
        : t('Done. This closes by itself.')
    footTone = late ? theme.warning : theme.success
    actions = <Button kind='quiet' label={t('Close')} onPress={() => navigation.goBack()} />
  } else if (['declined', 'expired', 'two'].includes(state.state)) {
    const ended =
      state.state === 'two'
        ? {
            line: t('Two devices tried to use this link. Make a new one.'),
            sub: t('Send the new one only to your own device.'),
            foot: t('Neither device was added.')
          }
        : state.state === 'declined'
          ? {
              line: t('Nothing of your account went to that device.'),
              sub: '',
              foot: t('Declined. The link doesn’t work any more.')
            }
          : {
              line: t('Nobody used it in 10 minutes.'),
              sub: '',
              foot: t('Expired. This link doesn’t work any more.')
            }
    stage = (
      <StageTile
        tall
        kind='bad'
        glyph={state.state === 'expired' ? 'clock' : 'x'}
        line={ended.line}
        sub={ended.sub}
      />
    )
    foot = ended.foot
    actions = (
      <>
        <Button kind='quiet' label={t('Dismiss')} onPress={() => navigation.goBack()} />
        <Button kind='primary' icon='qr' label={t('Make a new link')} onPress={again} />
      </>
    )
  } else if (state.state === 'taken') {
    stage = (
      <StageTile
        tall
        kind='rings'
        glyph='smartphone'
        line={t('A device took the link and is connecting…')}
        sub={t('Waiting for the new device · {time} left.', { time: left })}
      />
    )
    foot = t('Waiting for the new device · {time} left.', { time: left })
    actions = (
      <>
        <Button icon='copy' label={t('Copy link')} disabled />
        <Button icon='share' label={t('Share')} disabled />
      </>
    )
  } else {
    stage = (
      <View
        style={{
          alignSelf: 'center',
          width: QR_SIZE,
          height: QR_SIZE,
          borderRadius: 14,
          backgroundColor: '#ffffff',
          padding: 12,
          alignItems: 'center',
          justifyContent: 'center',
          marginTop: 6,
          marginBottom: 12
        }}
      >
        {made ? (
          <QrCode qr={made} size={QR_SIZE - 24} label={t('QR code of the device link')} />
        ) : (
          <T size={13} color='#57516e'>
            {t('Drawing the code…')}
          </T>
        )}
      </View>
    )
    foot = made
      ? t('Works once, for {time} more.', { time: left }) +
        ' ' +
        t('Whoever uses it asks to be added as you: send it only to your own device.') +
        ' ' +
        t('Back ends it while nobody has used it.')
      : ''
    actions = (
      <>
        <Button
          icon='copy'
          label={
            copied === 'yes'
              ? t('Copied')
              : copied === 'failed'
                ? t('Couldn’t copy')
                : t('Copy link')
          }
          said={copied === 'yes' ? 'Copied' : copied === 'failed' ? 'Couldn’t copy' : 'Copy link'}
          also={['Copy link', 'Copied', 'Couldn’t copy']}
          disabled={!made}
          onPress={copy}
        />
        <Button icon='share' label={t('Share')} disabled={!made} onPress={share} />
      </>
    )
  }
  const head = made?.link.slice(0, 'capy://device/'.length + 4) ?? 'capy://device/'
  const tail = made ? '…' + made.link.slice(-4) : ''

  return (
    <Screen>
      <TopBar title={t('Add a device')} back={t('Devices')} />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}>
        <View style={{ marginHorizontal: 16, gap: 4 }}>
          <T size={14} color={theme.text2} lineHeight={20}>
            <T size={14} weight={700}>
              {'1. '}
            </T>
            {t('On the new device, open Capy and choose {first} → {second}.', {
              first: t('I already use Capy'),
              second: t('Link to my account')
            })}
          </T>
          <T size={14} color={theme.text2} lineHeight={20}>
            <T size={14} weight={700}>
              {'2. '}
            </T>
            {t('Scan this code with it, or send it this link.')}
          </T>
        </View>
        <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>{stage}</View>
        <View
          style={{ marginHorizontal: 16, opacity: live && made ? 1 : 0.4 }}
          pointerEvents={live && made ? 'auto' : 'none'}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              minHeight: 44,
              paddingStart: 14,
              paddingEnd: 6,
              borderRadius: 12,
              backgroundColor: theme.surface2,
              borderWidth: 1,
              borderColor: theme.borderStrong,
              direction: 'ltr'
            }}
          >
            <T size={13} mono color={theme.text2} numberOfLines={1}>
              {head}
            </T>
            <T
              size={13}
              mono
              color={theme.text4}
              style={{ flex: 1, textAlign: 'center', letterSpacing: 2.6 }}
            >
              ···
            </T>
            <T size={13} mono color={theme.text2}>
              {tail}
            </T>
            <Button small kind='quiet' label={t('Show')} onPress={() => setShowing(true)} />
          </View>
        </View>
        <View
          style={{ marginHorizontal: 16, marginTop: 10, minHeight: 51 }}
          accessibilityLiveRegion='none'
        >
          <T size={12} color={footTone} lineHeight={17}>
            {foot}
          </T>
        </View>
        <View style={{ marginTop: 10, minHeight: 40, opacity: bright ? 1 : 0 }}>
          <Strip icon='eye' style={{ marginHorizontal: 16 }}>
            {t('Brightness is up while this is open')}
          </Strip>
        </View>
        <ButtonRow style={{ paddingHorizontal: 16, marginTop: 4 }}>{actions}</ButtonRow>
      </ScrollView>
      <Sheet visible={showing} onClose={() => setShowing(false)}>
        <View style={{ gap: 12, paddingHorizontal: 4, paddingBottom: 6 }}>
          <T size={20} weight={700} accessibilityRole='header'>
            {t('Device link')}
          </T>
          <T
            size={13}
            mono
            selectable
            color={theme.text}
            style={{ direction: 'ltr', textAlign: 'left' }}
          >
            {made?.link ?? ''}
          </T>
          <T size={12.5} muted>
            {t('Whoever uses it asks to be added as you: send it only to your own device.')}
          </T>
          <ButtonRow gap={10}>
            <Button kind='quiet' label={t('Close')} onPress={() => setShowing(false)} />
            <Button
              kind='primary'
              icon='copy'
              label={copied === 'yes' ? t('Copied') : t('Copy link')}
              said={copied === 'yes' ? 'Copied' : 'Copy link'}
              also={['Copy link', 'Copied']}
              onPress={copy}
            />
          </ButtonRow>
        </View>
      </Sheet>
    </Screen>
  )
}
