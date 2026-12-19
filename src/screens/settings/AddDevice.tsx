// M2·c–h · Add a device (1.0.12, 16.1; the desktop's settings/device-link.js), on the phone that
// keeps the 24 words: a full screen, not a sheet (a sheet swiped away by accident while the other
// device reads the code; the screen gives the QR its 248 px), the same slots in every state: the two
// steps · the stage (the code on white, or the stage tile) · the link's two ends with Show · a
// foot (the countdown and the caution) · the brightness strip · the actions: Copy link and Share,
// side by side, the same weight (0.0.2 item 4). With Lock Capy on, the lock asks first (M2·d:
// adding a device is as strong as showing the words) and again before Accept. When a device uses
// the link, "Add this device?" with the name and platform it gave of itself, Decline first; Accept
// sends it the account. Back ends a link nobody used yet, so an unused link never stays open (the
// foot says so); once a device took it, Back only leaves, and its request shows as the card at the
// top of Rooms. While it's open and Capy is in front: full brightness and the screen kept on
// (rooms' bright.ts), said in the strip only while it's really so.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ScrollView, Share, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Clipboard from 'expo-clipboard'
import { useTheme } from '../../theme/theme'
import { Button, ButtonRow, SaysItIs, Screen, Sheet, StageTile, Strip, T, TopBar } from '../../ui'
import { QrCode } from '../../ui/QrCode'
import { capital, t } from '../../i18n'
import { useBrightScreen } from '../rooms/parts/bright'
import { askLock, cancelLock, snapshot as lockSnapshot } from '../../lock/state'
import { gateWhy } from '../../lock/words'
import { clock } from '../../lock/time'
import { deviceIcon } from '../onboarding/linking'
import {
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

const CLOSES_AFTER = 3000 // ms "added" shows before the screen goes by itself
const QR_SIZE = 248
const NO_STATE = { state: 'none', expires: 0, name: '', platform: '', code: '' }

export default function AddDevice() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<any>()
  const link = useDeviceLink()
  const [gated, setGated] = useState(false)
  // Nothing of a link shows before the lock let this screen through: an earlier link's end (its
  // "added", which closes the screen by itself) must not act while the lock still asks
  const made = gated ? link.made : null
  const state = gated ? link.state : NO_STATE
  const failed = gated ? link.failed : ''
  const [now, setNow] = useState(Date.now())
  const [copied, setCopied] = useState<'no' | 'yes' | 'failed'>('no')
  const [showing, setShowing] = useState(false)
  const [accepting, setAccepting] = useState(false)
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // The lock first (M2·d), then the link: the one that lives, or a new one
  useEffect(() => {
    let gone = false
    askLock(gateWhy(lockSnapshot().bio, 'add'), capital(t('add a device')))
      .then((ok) => {
        if (gone) return
        if (!ok) {
          navigation.goBack()
          return
        }
        setGated(true)
        startLink()
        askLinkState()
      })
      .catch(() => navigation.goBack())
    return () => {
      gone = true
      cancelLock() // left before the lock answered: its question goes too
    }
  }, [navigation])

  const phase = failed ? 'failed' : phaseOf(state.state)
  // What Back leaves behind: a link nobody used yet is ended with the screen (an unused link never
  // stays open); one a device took, asked with or was added by is left to run its course
  const unused = useRef(false)
  unused.current = gated && phase === 'live' && state.state !== 'taken'

  // A request that comes while this screen is open shows here, not as the Rooms card
  useEffect(() => {
    setScreenOpen(true)
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => {
      setScreenOpen(false)
      clearInterval(timer)
      if (copiedTimer.current) clearTimeout(copiedTimer.current)
      if (unused.current) cancelLink()
    }
  }, [])
  // Added: the screen says so and goes by itself
  useEffect(() => {
    if (state.state !== 'added') return
    const timer = setTimeout(() => navigation.canGoBack() && navigation.goBack(), CLOSES_AFTER)
    return () => clearTimeout(timer)
  }, [state.state, navigation])

  const live = gated && (phase === 'live' || phase === 'none') && state.state !== 'taken'
  // (the worker says nothing of a new link's 'open' until asked: 'none' with a link is live too)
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
    setAccepting(true)
    try {
      // With Lock Capy on, the lock asks again before the account goes to another device
      const ok = await askLock(gateWhy(lockSnapshot().bio, 'accept'), capital(t('add a device')))
      if (ok) answer(true)
    } finally {
      setAccepting(false)
    }
  }
  const again = () => startLink({ fresh: true })

  // The stage, the foot and the actions of each state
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
    )
    foot = t('{time} left to answer.', { time: left })
    actions = (
      <>
        <Button kind='quiet' label={t('Decline')} disabled={busy} onPress={() => answer(false)} />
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
      <StageTile
        tall
        kind='ok'
        glyph='check'
        line={t('{name} is added.', { name })}
        sub={t(
          'Your rooms and messages are going over to it. Keep Capy open here a while; both need to be open at the same time.'
        )}
      />
    )
    foot = t('Done. This closes by itself.')
    footTone = theme.success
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
    // The link (or the moment before it comes): the code, its two ends, the countdown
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
            {gated ? t('Drawing the code…') : ''}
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
        {/* the link's two ends with Show, there in every state (off when no link lives) */}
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
        {/* the countdown and the caution: three lines kept (10.8); read once, the minutes not announced */}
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
