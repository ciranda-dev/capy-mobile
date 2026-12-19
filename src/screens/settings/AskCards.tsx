// The cards that ask, at the top of Rooms (1.0.12; the desktop's
// views/chat/ask-cards.js): a device that used this phone's link waits to be added (16.1), or
// another device of yours asks to reset its PIN (16e). Each comes on an event the person caused on
// their other device and keeps its place until it's answered or dismissed, so the list under it
// doesn't move meanwhile; never over a call (it lives in the list). A device's request shows here
// only while Add a device is closed (it shows there otherwise, never twice). With Lock Capy on, the
// lock asks before Accept; a face here is never the proof for the other device, only this phone's
// own lock. Capy in the background posts a notification, "Capy" alone while the lock is on.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AccessibilityInfo, AppState, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import * as Notifications from 'expo-notifications'
import { useTheme } from '../../theme/theme'
import { Button, ButtonRow, Icon, SaysItIs, T } from '../../ui'
import { capital, t } from '../../i18n'
import * as bus from '../../worker/bus'
import { useMe } from '../../store/me'
import { askLock, lockOn, snapshot as lockSnapshot } from '../../lock/state'
import { gateWhy } from '../../lock/words'
import { clock } from '../../lock/time'
import { deviceIcon } from '../onboarding/linking'
import { ago } from './parts/ago'
import {
  answer,
  askerKindOf,
  askerOf,
  forgetEnded,
  phaseOf,
  startLink,
  useDeviceLink
} from './deviceLink'

const MAX_ASKS = 8 // PIN resets shown at once: more than anyone's devices

type Ask = { nonce: string; device: string; name: string; at: number; expires: number }
type Reset = { ask: Ask; state: 'asked' | 'busy' | 'approved' | 'failed'; text?: string }

// A notification for what waits here, while Capy isn't in front; "Capy" alone while locked
async function notify(line: string) {
  if (AppState.currentState === 'active') return
  try {
    const { granted } = await Notifications.getPermissionsAsync()
    if (!granted) return
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Capy',
        ...(lockOn() ? {} : { body: line }),
        data: { screen: 'tab/rooms' }
      },
      trigger: null
    })
  } catch {}
}

export function AskCards() {
  const { me } = useMe()
  if (!me) return null
  return (
    <View>
      <LinkCard />
      <ResetCards />
    </View>
  )
}

// The device link's card (M2·i)
function LinkCard() {
  const navigation = useNavigation<any>()
  const { state, open } = useDeviceLink()
  const [now, setNow] = useState(Date.now())
  const [busy, setBusy] = useState(false)
  // The link (by its end) this card asked about: its end shows here too, until dismissed
  const shownFor = useRef<number | null>(null)
  const notified = useRef<number | null>(null)
  const phase = phaseOf(state.state)
  const asked = (phase === 'asked' || phase === 'busy') && !open
  if (asked) shownFor.current = state.expires
  useEffect(() => {
    if (!asked) return
    if (notified.current !== state.expires) {
      notified.current = state.expires
      AccessibilityInfo.announceForAccessibility(t('A device is waiting to be added'))
      notify(t('A device is waiting to be added'))
    }
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [asked, state.expires])
  const ended = ['added', 'declined', 'expired', 'two', 'failed'].includes(state.state)
  if (open || (!asked && !(ended && shownFor.current === state.expires))) return null
  const name = askerOf(state)
  const dismiss = () => {
    shownFor.current = null
    forgetEnded()
  }
  const again = () => {
    dismiss()
    startLink({ fresh: true })
    navigation.navigate('settings.AddDevice')
  }
  if (state.state === 'added') {
    return (
      <Card
        tile='check'
        tone='ok'
        title={t('{name} is added.', { name })}
        sub={t('Just now')}
        line={t('Your rooms and messages are going over to it. Keep Capy open here a while.')}
        actions={<Button kind='quiet' label={t('Dismiss')} onPress={dismiss} />}
      />
    )
  }
  if (ended) {
    const title =
      state.state === 'two'
        ? t('Two devices tried to use this link.')
        : state.state === 'declined'
          ? t('Declined. The link doesn’t work any more.')
          : state.state === 'expired'
            ? t('Expired. This link doesn’t work any more.')
            : t('Something went wrong. Try again.')
    const line =
      state.state === 'declined'
        ? t('Nothing of your account went to that device. If it was yours, make a new link.')
        : t('Make a new one and send it only to your own device.')
    return (
      <Card
        tile='alert'
        tone='bad'
        title={title}
        sub={state.state === 'declined' ? t('Just now') : t('Neither device was added.')}
        line={line}
        actions={
          <>
            <Button kind='quiet' label={t('Dismiss')} onPress={dismiss} />
            <Button kind='primary' label={t('Make a new link')} onPress={again} />
          </>
        }
      />
    )
  }
  const accept = async () => {
    if (busy) return
    setBusy(true)
    try {
      const ok = await askLock(gateWhy(lockSnapshot().bio, 'accept'), capital(t('add a device')))
      if (ok) answer(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card
      tile={deviceIcon(state.platform)}
      title={t('Add this device?')}
      sub={t('Used your link · {time} left', { time: clock(Math.max(0, state.expires - now)) })}
      from={
        <SaysItIs
          label={t('Says it is')}
          icon={deviceIcon(state.platform)}
          name={name}
          platform={askerKindOf(state)}
        />
      }
      line={t(
        'Accept only if this is your device, asking right now. It then gets your rooms and messages.'
      )}
      actions={
        <>
          <Button
            kind='quiet'
            label={t('Decline')}
            disabled={phase === 'busy'}
            onPress={() => answer(false)}
          />
          <Button
            kind='primary'
            label={phase === 'busy' ? t('Adding…') : t('Accept')}
            said={phase === 'busy' ? 'Adding…' : 'Accept'}
            also={[phase === 'busy' ? 'Accept' : 'Adding…']}
            busy={phase === 'busy' || busy}
            onPress={accept}
          />
        </>
      }
    />
  )
}

// Your other devices' PIN resets (M5·k): one card each, answered here
function ResetCards() {
  const [resets, setResets] = useState<Map<string, Reset>>(new Map())
  const [now, setNow] = useState(Date.now())
  const dismissed = useRef(new Set<string>()) // nonces declined or dismissed here
  const notified = useRef(new Set<string>())

  const take = (raw: unknown) => {
    const asks: Ask[] = (Array.isArray(raw) ? raw : [])
      .slice(0, MAX_ASKS)
      .filter(
        (one: any) => one && typeof one.nonce === 'string' && /^[0-9a-f]{64}$/.test(one.nonce)
      )
      .map((one: any) => ({
        nonce: one.nonce,
        device: typeof one.device === 'string' ? one.device : '',
        name:
          typeof one.name === 'string' && one.name ? one.name.slice(0, 100) : t('Unnamed device'),
        at: Number(one.at) || Date.now(),
        expires: Number(one.expires) || Date.now()
      }))
    setResets((before) => {
      const next = new Map<string, Reset>()
      // the ones answered here keep their card until dismissed
      for (const [nonce, entry] of before) {
        if (entry.state === 'approved' || entry.state === 'failed') next.set(nonce, entry)
      }
      for (const ask of asks) {
        if (dismissed.current.has(ask.nonce)) continue
        const was = before.get(ask.nonce)
        next.set(ask.nonce, was && was.state !== 'asked' ? was : { ask, state: 'asked' })
        if (!notified.current.has(ask.nonce)) {
          notified.current.add(ask.nonce)
          AccessibilityInfo.announceForAccessibility(t('A device asks to reset its PIN'))
          notify(t('A device asks to reset its PIN'))
        }
      }
      return next
    })
  }

  bus.useWorker('pin-resets', (message) => take(message.asks))
  bus.useWorker('pin-reset-approved', (message) => {
    setResets((before) => {
      const entry = before.get(message.nonce)
      if (!entry) return before
      return new Map(before).set(message.nonce, { ...entry, state: 'approved' })
    })
  })
  bus.useWorker('error', (message) => {
    if (message.request !== 'pin-reset-approve') return
    setResets((before) => {
      const next = new Map(before)
      for (const [nonce, entry] of before) {
        if (entry.state === 'busy') {
          next.set(nonce, {
            ...entry,
            state: 'failed',
            text: t(String(message.message || 'Something went wrong. Try again.'))
          })
        }
      }
      return next
    })
  })
  useEffect(() => {
    bus.send({ type: 'get-pin-resets' })
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  const forget = (nonce: string) => {
    dismissed.current.add(nonce)
    setResets((before) => {
      const next = new Map(before)
      next.delete(nonce)
      return next
    })
  }
  const approve = async (entry: Reset) => {
    const nonce = entry.ask.nonce
    const ok = await askLock(
      gateWhy(lockSnapshot().bio, 'accept'),
      capital(t('approve a PIN reset'))
    )
    if (!ok) return
    setResets((before) => new Map(before).set(nonce, { ...entry, state: 'busy' }))
    bus.send({ type: 'pin-reset-approve', nonce })
  }

  return (
    <>
      {[...resets.values()].map((entry) => {
        const { ask } = entry
        if (entry.state === 'approved') {
          return (
            <Card
              key={ask.nonce}
              tile='check'
              tone='ok'
              title={t('{name} can choose a new PIN.', { name: ask.name })}
              sub={t('Just now')}
              line={t('Its PIN is gone. Capy opens there and offers a new one.')}
              actions={
                <Button kind='quiet' label={t('Dismiss')} onPress={() => forget(ask.nonce)} />
              }
            />
          )
        }
        if (entry.state === 'failed') {
          return (
            <Card
              key={ask.nonce}
              tile='alert'
              tone='bad'
              title={t('Reset the PIN on {name}?', { name: ask.name })}
              sub={t('Just now')}
              line={entry.text || t('Something went wrong. Try again.')}
              actions={
                <Button kind='quiet' label={t('Dismiss')} onPress={() => forget(ask.nonce)} />
              }
            />
          )
        }
        if (ask.expires <= now) return null
        const busy = entry.state === 'busy'
        return (
          <Card
            key={ask.nonce}
            tile='lock'
            title={t('Reset the PIN on {name}?', { name: ask.name })}
            sub={t('Asked {ago} · {time} left', {
              ago: ago(ask.at),
              time: clock(ask.expires - now)
            })}
            line={t('Someone at {name} forgot its PIN. Accept only if that someone is you.', {
              name: ask.name
            })}
            actions={
              <>
                <Button
                  kind='quiet'
                  label={t('Decline')}
                  disabled={busy}
                  onPress={() => forget(ask.nonce)}
                />
                <Button
                  kind='primary'
                  label={t('Accept')}
                  busy={busy}
                  onPress={() => approve(entry)}
                />
              </>
            }
          />
        )
      })}
    </>
  )
}

// .ask: a tile, a title and a sub line, what asks (the "Says it is" box), a two-line line, the
// actions (the way out first)
function Card({
  tile,
  tone,
  title,
  sub,
  from,
  line,
  actions
}: {
  tile: string
  tone?: 'ok' | 'bad'
  title: string
  sub: string
  from?: ReactNode
  line: string
  actions: ReactNode
}) {
  const theme = useTheme()
  const tint =
    tone === 'ok'
      ? { bg: theme.successSoft, fg: theme.success }
      : tone === 'bad'
        ? { bg: theme.dangerSoft, fg: theme.danger }
        : { bg: theme.accentSoft, fg: theme.accent }
  return (
    <View
      accessibilityRole={tone ? 'summary' : undefined}
      accessibilityLabel={tone ? undefined : title}
      style={{
        marginTop: 8,
        marginHorizontal: 16,
        padding: 14,
        borderRadius: 16,
        backgroundColor: theme.surfaceRaised,
        borderWidth: 1,
        borderColor: theme.accentBorder,
        gap: 8
      }}
    >
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: theme.android ? 18 : 10,
            backgroundColor: tint.bg,
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <Icon name={tile} size={20} color={tint.fg} />
        </View>
        <View style={{ flex: 1 }}>
          <T size={16} weight={700} accessibilityRole='header'>
            {title}
          </T>
          <T size={12.5} muted>
            {sub}
          </T>
        </View>
      </View>
      {from}
      <T size={13} color={theme.text2} lineHeight={18} style={{ minHeight: 36 }}>
        {line}
      </T>
      <ButtonRow gap={10} style={{ marginTop: 2 }}>
        {actions}
      </ButtonRow>
    </View>
  )
}
