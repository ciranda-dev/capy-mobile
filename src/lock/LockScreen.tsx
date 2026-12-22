import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { AccessibilityInfo, AppState, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '../theme/theme'
import { Button, CapyLogo, Fit, Icon, Keypad, PinCells, T } from '../ui'
import { PIN_LENGTH } from '../ui/Pin'
import { capital, t } from '../i18n'
import { useMe } from '../store/me'
import { waitTime } from './time'
import { isPin, onPinReset, pinSet, pinStatus, pinVerify, type Answer } from './pin'
import { askBiometric, doneChoosing, refresh, unlock, useLock } from './state'
import { openWithoutPin, stillDamaged } from './gate'
import { bioWords } from './words'
import { ResetSheet } from './ResetSheet'

export function LockScreen() {
  const lock = useLock()
  const { me } = useMe()
  const signedIn = me !== null
  if (!signedIn || !lock.known) return lock.away && lock.method !== 'off' ? <Cover /> : null
  if (lock.choosing) return <ChoosePin />
  if (lock.locked) return lock.pin?.damaged ? <Damaged /> : <Locked />
  if (lock.gate) return <Locked gate />
  if (lock.away) return <Cover />
  return null
}

function Cover() {
  const theme = useTheme()
  return (
    <View
      style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: theme.bg }]}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      <CapyLogo size={96} />
    </View>
  )
}

function Frame({
  title,
  sub,
  subAlso = [],
  way,
  line,
  lineBad,
  keypad,
  alt
}: {
  title: string
  sub: string
  subAlso?: string[]
  way: ReactNode
  line?: string
  lineBad?: boolean
  keypad?: ReactNode
  alt: ReactNode
}) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View
      accessibilityViewIsModal
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: theme.bg,
          alignItems: 'center',
          paddingTop: insets.top + 20,
          paddingBottom: insets.bottom + 18,
          paddingHorizontal: 24,
          gap: 10
        }
      ]}
    >
      <View style={{ marginTop: 6 }}>
        <CapyLogo size={56} />
      </View>
      <T size={24} weight={800} align='center' accessibilityRole='header'>
        {title}
      </T>
      <Fit
        style={{ alignSelf: 'stretch' }}
        show={sub}
        also={subAlso}
        render={(text) => (
          <T size={14} muted align='center' lineHeight={20}>
            {text}
          </T>
        )}
      />
      <View
        style={{
          height: 92,
          alignSelf: 'stretch',
          alignItems: 'center',
          justifyContent: 'center',
          marginTop: 6
        }}
      >
        {way}
      </View>
      <View style={{ minHeight: 20, alignSelf: 'stretch' }} accessibilityLiveRegion='polite'>
        {line ? (
          <T size={13} align='center' color={lineBad ? theme.danger : theme.text3} lineHeight={18}>
            {line}
          </T>
        ) : null}
      </View>
      {keypad}
      <View
        style={{
          marginTop: 'auto',
          alignSelf: 'stretch',
          minHeight: 96,
          justifyContent: 'flex-end'
        }}
      >
        {alt}
      </View>
    </View>
  )
}

function Bio({ glyph, line, bad }: { glyph: string; line: string; bad?: boolean }) {
  const theme = useTheme()
  return (
    <View style={{ alignItems: 'center', gap: 8 }} accessibilityRole='text'>
      <View
        style={{
          width: 56,
          height: 56,
          borderRadius: 16,
          backgroundColor: bad ? theme.dangerSoft : theme.accentSoft,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <Icon name={glyph} size={30} color={bad ? theme.danger : theme.accent} />
      </View>
      <T size={13} muted align='center'>
        {line}
      </T>
    </View>
  )
}

function lineOf(answer: Answer | null, waitLeft: number): { text: string; bad: boolean } | null {
  if (waitLeft > 0) {
    return { text: t('Try again in {time}', { time: waitTime(waitLeft) }), bad: false }
  }
  if (!answer) return null
  if (answer.broken) {
    return {
      text: t('The PIN can’t be checked on this phone. “Forgot your PIN?” gets you back in.'),
      bad: true
    }
  }
  if (answer.failed) return { text: t('Capy couldn’t check the PIN. Try again.'), bad: true }
  if (!answer.ok) {
    return {
      text:
        answer.left === 1
          ? t('That’s not the PIN. 1 try left.')
          : t('That’s not the PIN. {count} tries left.', { count: answer.left }),
      bad: true
    }
  }
  return null
}

function useWait(until: number) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (until <= Date.now()) return
    const timer = setInterval(() => {
      const at = Date.now()
      setNow(at)
      if (at >= until) clearInterval(timer)
    }, 1000)
    return () => clearInterval(timer)
  }, [until])
  return Math.max(0, until - now)
}

function Locked({ gate = false }: { gate?: boolean }) {
  const lock = useLock()
  const bio = lock.bio ? bioWords(lock.bio) : null
  const withPin = lock.method === 'pin'
  const [way, setWay] = useState<'bio' | 'pin'>(bio ? 'bio' : 'pin')
  const [bioState, setBioState] = useState<'asking' | 'failed'>('asking')
  const [digits, setDigits] = useState('')
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [until, setUntil] = useState(0)
  const [checking, setChecking] = useState(false)
  const [resetting, setResetting] = useState(false)
  const waitLeft = useWait(until)
  const done = useRef(false)

  const finish = useCallback(
    (ok: boolean) => {
      if (done.current) return
      done.current = true
      if (gate) lock.gate?.resolve(ok)
      else if (ok) unlock()
    },
    [gate, lock.gate]
  )

  const askBio = useCallback(async () => {
    if (!bio) return
    setWay('bio')
    setBioState('asking')
    const result = await askBiometric(gate ? lock.gate?.reason || '' : capital(t('unlock Capy')), {
      forPin: withPin
    })
    if (result === 'ok') return finish(true)
    if (result === 'fallback' && withPin) {
      setWay('pin')
      return
    }
    setBioState('failed')
    AccessibilityInfo.announceForAccessibility(bio.failed)
  }, [bio, finish, gate, withPin])

  const wayNow = useRef(way)
  wayNow.current = way
  useEffect(() => {
    if (bio) askBio()
    let away = false
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'background') away = true
      if (next !== 'active') return
      const back = away
      away = false
      if (back && bio && wayNow.current === 'bio' && !done.current) askBio()
    })
    return () => sub.remove()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // a gate gives way so its retry takes the phone's lock; the lock screen reads again and swaps to Damaged
  const damagedNow = async () => {
    if (gate) {
      refresh().catch(() => {})
      return finish(false)
    }
    if (!(await stillDamaged())) setAnswer(null)
  }

  useEffect(() => {
    if (way !== 'pin' || !withPin) return
    pinStatus().then((status) => {
      if (status.damaged) damagedNow()
      else if (status.broken) setAnswer({ ok: false, waitMs: 0, left: 0, broken: true })
      else if (status.waitMs > 0) setUntil(Date.now() + status.waitMs)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [way, withPin])

  useEffect(
    () =>
      onPinReset((why) => {
        if (why === 'proof') setResetting(false)
      }),
    []
  )

  const type = (digit: string) => {
    if (checking || waitLeft > 0 || answer?.broken) return
    const next = (digits + digit).slice(0, PIN_LENGTH)
    setAnswer(null)
    setDigits(next)
    if (next.length === PIN_LENGTH) check(next)
  }

  const check = async (pin: string) => {
    setChecking(true)
    const result = await pinVerify(pin)
    setChecking(false)
    setDigits('')
    if (result.ok) return finish(true)
    setAnswer(result)
    if (result.damaged) return damagedNow()
    if (result.waitMs > 0) setUntil(Date.now() + result.waitMs)
  }

  const words = bio ?? bioWords(null)
  const line = way === 'pin' ? lineOf(answer, waitLeft) : null
  const offPad = waitLeft > 0 || !!answer?.broken || checking
  const title = gate ? t('Lock Capy') : t('Capy is locked')
  const sub = gate
    ? (way === 'pin' ? lock.gate?.why.pin : lock.gate?.why.bio) || ''
    : way === 'pin'
      ? t('Enter your PIN')
      : bioState === 'failed'
        ? words.failed
        : words.toOpen
  const alt =
    way === 'bio' ? (
      <View style={{ gap: 2 }}>
        {bioState === 'failed' ? (
          <Button wide icon={words.glyph} label={words.again} onPress={askBio} />
        ) : (
          <View style={{ height: 48 }} />
        )}
        {withPin ? (
          <Button kind='quiet' wide label={t('Use PIN instead')} onPress={() => setWay('pin')} />
        ) : (
          <View style={{ height: 48 }} />
        )}
        {gate ? (
          <Button kind='quiet' wide label={t('Cancel')} onPress={() => finish(false)} />
        ) : withPin ? (
          <Button
            kind='quiet'
            wide
            label={t('Forgot your PIN?')}
            onPress={() => setResetting(true)}
          />
        ) : null}
      </View>
    ) : (
      <View style={{ gap: 2 }}>
        {gate ? (
          <Button kind='quiet' wide label={t('Cancel')} onPress={() => finish(false)} />
        ) : (
          <Button
            kind='quiet'
            wide
            label={t('Forgot your PIN?')}
            onPress={() => setResetting(true)}
          />
        )}
      </View>
    )
  return (
    <>
      <Frame
        title={title}
        sub={sub}
        subAlso={
          gate
            ? [lock.gate?.why.pin || '', lock.gate?.why.bio || '']
            : [t('Enter your PIN'), words.failed, words.toOpen]
        }
        way={
          way === 'pin' ? (
            <PinCells
              count={digits.length}
              wrong={!!line?.bad && digits.length === 0}
              off={offPad}
            />
          ) : (
            <Bio
              glyph={words.glyph}
              line={
                bioState === 'failed'
                  ? t('Cancelled or not recognised. The PIN’s tries aren’t touched.')
                  : words.asking
              }
              bad={bioState === 'failed'}
            />
          )
        }
        line={line?.text}
        lineBad={line?.bad}
        keypad={
          way === 'pin' ? (
            <Keypad
              onDigit={type}
              onDelete={() => setDigits(digits.slice(0, -1))}
              bio={bio ? (bio.glyph === 'face' ? 'face' : 'finger') : null}
              onBio={bio ? askBio : undefined}
              off={offPad}
            />
          ) : null
        }
        alt={alt}
      />
      {!gate ? <ResetSheet visible={resetting} onClose={() => setResetting(false)} /> : null}
    </>
  )
}

function Damaged() {
  const [busy, setBusy] = useState(false)
  const [line, setLine] = useState<string | undefined>()
  const [resetting, setResetting] = useState(false)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') refresh().catch(() => {})
    })
    const off = onPinReset((why) => {
      if (why === 'proof') setResetting(false)
    })
    return () => {
      sub.remove()
      off()
    }
  }, [])
  const open = async () => {
    if (busy) return
    setBusy(true)
    setLine(undefined)
    try {
      if (!(await openWithoutPin())) setLine(t('Cancelled or not recognised.'))
    } catch {
      setLine(t('Couldn’t ask the lock. Try again.'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <Frame
        title={t('Capy is locked')}
        sub={t('Capy couldn’t read your PIN')}
        way={null}
        line={line}
        lineBad
        alt={
          <View style={{ gap: 2 }}>
            <Button kind='primary' wide label={t('Open Capy')} busy={busy} onPress={open} />
            <Button
              kind='quiet'
              wide
              label={t('Forgot your PIN?')}
              onPress={() => setResetting(true)}
            />
          </View>
        }
      />
      <ResetSheet visible={resetting} onClose={() => setResetting(false)} />
    </>
  )
}

function ChoosePin() {
  const damaged = useLock().pin?.damaged === true
  const [first, setFirst] = useState<string | null>(null)
  const [digits, setDigits] = useState('')
  const [ready, setReady] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const type = (digit: string) => {
    if (ready || saving) return
    const next = (digits + digit).slice(0, PIN_LENGTH)
    setProblem(null)
    setDigits(next)
    if (next.length < PIN_LENGTH) return
    if (first === null) {
      setFirst(next)
      setDigits('')
      return
    }
    if (next !== first) {
      setFirst(null)
      setDigits('')
      setProblem(t('The two PINs don’t match. Start again.'))
      return
    }
    setReady(next)
  }
  const save = async () => {
    if (!ready || !isPin(ready)) return
    setSaving(true)
    const result = await pinSet(ready)
    setSaving(false)
    if (!result.ok) {
      setReady(null)
      setFirst(null)
      setDigits('')
      setProblem(t('Couldn’t save the PIN. Try again.'))
      return
    }
    await refresh()
    doneChoosing()
  }
  return (
    <Frame
      title={t('Choose a new PIN')}
      sub={first === null ? t('Enter a PIN') : t('Enter it again')}
      subAlso={[t('Enter a PIN'), t('Enter it again')]}
      way={<PinCells count={ready ? PIN_LENGTH : digits.length} wrong={!!problem} />}
      line={
        problem ??
        (damaged
          ? t(
              'Capy couldn’t read your PIN. Six new digits lock Capy on this phone again, or Skip for now.'
            )
          : t(
              'The old PIN is gone and Capy is open. Six digits lock Capy on this phone again; Skip leaves it unlocked (Settings → Privacy & security sets one later).'
            ))
      }
      lineBad={!!problem}
      keypad={
        <Keypad
          onDigit={type}
          onDelete={() => (ready ? null : setDigits(digits.slice(0, -1)))}
          off={!!ready || saving}
        />
      }
      alt={
        <View style={{ gap: 2 }}>
          <Button
            kind='primary'
            wide
            label={t('Set PIN')}
            disabled={!ready}
            busy={saving}
            onPress={save}
          />
          <Button kind='quiet' wide label={t('Skip')} onPress={() => doneChoosing()} />
        </View>
      }
    />
  )
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' }
})
