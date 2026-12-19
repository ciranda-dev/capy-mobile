// Set a PIN, Change PIN, Remove PIN and 'check' (the current PIN, before Face ID takes its place:
// it resolves the PIN itself, for the remove that follows), as the desktop's settings/lock.js
// pinDialog, in a sheet with Capy's keypad. Each entry goes to the lock module at once and leaves
// this sheet: the module checks the current one, counts the tries and keeps the new one. Resolves
// through onDone: true (set, changed, removed), the PIN (check), or false / null (Cancel).
import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { useTheme } from '../theme/theme'
import { Button, Fit, Keypad, PinCells, Sheet, T, PIN_LENGTH } from '../ui'
import { t } from '../i18n'
import { pinChange, pinRemove, pinSet, pinStatus, pinVerify, type Answer } from './pin'
import { waitTime } from './time'

export type PinMode = 'set' | 'change' | 'remove' | 'check'
type Step = 'current' | 'new' | 'again' | 'done'

export function PinSheet({
  mode,
  onDone
}: {
  mode: PinMode | null
  onDone: (result: boolean | string | null) => void
}) {
  return (
    <Sheet visible={mode !== null} onClose={() => onDone(mode === 'check' ? null : false)}>
      {mode ? <Body mode={mode} onDone={onDone} /> : null}
    </Sheet>
  )
}

function Body({
  mode,
  onDone
}: {
  mode: PinMode
  onDone: (result: boolean | string | null) => void
}) {
  const theme = useTheme()
  const [step, setStep] = useState<Step>(mode === 'set' ? 'new' : 'current')
  const [digits, setDigits] = useState('')
  const [first, setFirst] = useState<string | null>(null)
  const [current, setCurrent] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [until, setUntil] = useState(0)
  const [now, setNow] = useState(Date.now())
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (step !== 'current') return
    pinStatus().then((status) => {
      if (status.waitMs > 0) setUntil(Date.now() + status.waitMs)
    })
  }, [step])
  useEffect(() => {
    if (until <= Date.now()) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [until])
  const waitLeft = Math.max(0, until - now)

  const say = (answer: Answer) => {
    if (answer.broken) {
      setProblem(t('The PIN can’t be checked on this phone. “Forgot your PIN?” gets you back in.'))
    } else if (answer.failed) {
      setProblem(t('Capy couldn’t check the PIN. Try again.'))
    } else if (answer.waitMs > 0) {
      setProblem(t('That’s not your current PIN.'))
      setUntil(Date.now() + answer.waitMs)
    } else {
      // the tries the lock module counts, as the lock screen says them
      setProblem(
        answer.left === 1
          ? t('That’s not the PIN. 1 try left.')
          : answer.left > 1
            ? t('That’s not the PIN. {count} tries left.', { count: answer.left })
            : t('That’s not your current PIN.')
      )
    }
  }

  const entered = async (value: string) => {
    setBusy(true)
    try {
      if (step === 'current') {
        const answer = mode === 'remove' ? await pinRemove(value) : await pinVerify(value)
        if (!answer.ok) return say(answer)
        if (mode === 'remove') return finish(true)
        if (mode === 'check') return onDone(value)
        setCurrent(value)
        setStep('new')
        return
      }
      if (step === 'new') {
        setFirst(value)
        setStep('again')
        return
      }
      if (value !== first) {
        setFirst(null)
        setStep('new')
        setProblem(t('The two PINs don’t match. Start again.'))
        return
      }
      const result: Answer =
        mode === 'change' && current
          ? await pinChange(current, value)
          : { waitMs: 0, left: 0, ...(await pinSet(value)) }
      setFirst(null)
      setCurrent(null)
      if (!result.ok) {
        if (result.waitMs > 0 || result.broken) {
          setStep('current')
          say(result)
          return
        }
        setStep('new')
        setProblem(t('Couldn’t save the PIN. Try again.'))
        return
      }
      setStep('done')
      setTimeout(() => finish(true), 1200)
    } finally {
      setDigits('')
      setBusy(false)
    }
  }

  const finish = (value: boolean) => onDone(value)

  const type = (digit: string) => {
    if (busy || waitLeft > 0 || step === 'done') return
    const next = (digits + digit).slice(0, PIN_LENGTH)
    setProblem(null)
    setDigits(next)
    if (next.length === PIN_LENGTH) entered(next)
  }

  const title = {
    set: t('Set a PIN'),
    change: t('Change PIN'),
    remove: t('Remove PIN'),
    check: t('Lock Capy')
  }[mode]
  const stepText =
    step === 'current'
      ? t('Enter your current PIN')
      : step === 'new'
        ? mode === 'change'
          ? t('Enter the new PIN')
          : t('Enter a PIN')
        : step === 'again'
          ? t('Enter it again')
          : t('Your PIN is set.')
  const line =
    waitLeft > 0
      ? t('Try again in {time}', { time: waitTime(waitLeft) })
      : (problem ??
        (mode === 'set' || mode === 'change'
          ? t(
              'Six digits, kept only on this phone. It locks Capy here; it isn’t the same as your recovery words.'
            )
          : ''))
  return (
    <View style={{ alignItems: 'center', gap: 10, paddingBottom: 8 }}>
      <T size={20} weight={700} accessibilityRole='header'>
        {title}
      </T>
      <Fit
        style={{ alignSelf: 'stretch' }}
        show={stepText}
        also={[
          t('Enter your current PIN'),
          t('Enter the new PIN'),
          t('Enter a PIN'),
          t('Enter it again'),
          t('Your PIN is set.')
        ]}
        render={(text) => (
          <T
            size={15}
            align='center'
            color={step === 'done' ? theme.success : theme.text2}
            accessibilityLiveRegion='polite'
          >
            {text}
          </T>
        )}
      />
      <PinCells
        count={step === 'done' ? PIN_LENGTH : digits.length}
        wrong={!!problem && digits.length === 0}
        off={waitLeft > 0}
      />
      <View style={{ minHeight: 36, alignSelf: 'stretch' }} accessibilityLiveRegion='polite'>
        <T size={12.5} align='center' color={problem ? theme.danger : theme.text3} lineHeight={17}>
          {line}
        </T>
      </View>
      <Keypad
        onDigit={type}
        onDelete={() => setDigits(digits.slice(0, -1))}
        off={busy || waitLeft > 0 || step === 'done'}
      />
      <Button
        kind='quiet'
        wide
        label={t('Cancel')}
        onPress={() => onDone(mode === 'check' ? null : step === 'done')}
        style={{ marginTop: 6 }}
      />
    </View>
  )
}
