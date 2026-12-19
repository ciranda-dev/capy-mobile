// Reset your PIN (16e), a sheet over the lock: proof only, never an erase.
// Approve on another device: the worker writes the ask in the account ('pin-reset-ask'), your other
// devices show "Reset the PIN on …?" and one Accept there is enough. Type your 24 words: checked by
// the worker against this account's identity and never kept ('pin-reset-words'), the boxes emptied
// as soon as they go, and out of screenshots, recordings and the app switcher while they show.
// Either way the worker's 'pin-reset' (src/lock/pin.ts) makes the lock module forget the PIN, and
// the lock screen goes on to "Choose a new PIN". The wait survives Capy in the background and says
// the time left when it's back (the ask's end is absolute).
import { useEffect, useRef, useState } from 'react'
import { AppState, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import * as ScreenCapture from 'expo-screen-capture'
import { useTheme } from '../theme/theme'
import { Button, ChoiceRow, Icon, Sheet, StageTile, T } from '../ui'
import { t } from '../i18n'
import * as bus from '../worker/bus'
import { splitWords } from '../screens/onboarding/wordlist'
import { WordsGrid, WORDS, type WordsGridHandle } from '../screens/onboarding/WordsGrid'
import { clock } from './time'
import { onPinReset } from './pin'

type Stage = 'pick' | 'approve' | 'words'

const HONEST =
  'The PIN only locks Capy on this phone; what Capy keeps here is protected by your phone’s own lock. To reset it, prove it’s you:'
const WRONG = 'Those words don’t open this account. Check the order and the spelling.'

export function ResetSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [stage, setStage] = useState<Stage>('pick')
  useEffect(() => {
    if (!visible) setStage('pick')
  }, [visible])
  // Back to the pick (or out) stops an ask that waits
  const back = () => {
    bus.send({ type: 'pin-reset-stop' })
    if (stage === 'pick') onClose()
    else setStage('pick')
  }
  useEffect(() => onPinReset((why) => why === 'proof' && onClose()), [onClose])
  return (
    <Sheet visible={visible} onClose={back} scroll>
      <View style={{ gap: 10, paddingHorizontal: 4, paddingBottom: 6 }}>
        {stage === 'pick' ? (
          <Pick
            onApprove={() => setStage('approve')}
            onWords={() => setStage('words')}
            onBack={back}
          />
        ) : stage === 'approve' ? (
          <Approve onBack={back} />
        ) : (
          <Words onBack={back} />
        )}
      </View>
    </Sheet>
  )
}

function Title({ children }: { children: string }) {
  return (
    <T size={20} weight={700} lineHeight={26} accessibilityRole='header'>
      {children}
    </T>
  )
}

function Lead({ children }: { children: string }) {
  const theme = useTheme()
  return (
    <T size={14.5} color={theme.text2} lineHeight={20}>
      {children}
    </T>
  )
}

function Pick({
  onApprove,
  onWords,
  onBack
}: {
  onApprove: () => void
  onWords: () => void
  onBack: () => void
}) {
  const theme = useTheme()
  return (
    <>
      <Title>{t('Reset your PIN')}</Title>
      <Lead>{t(HONEST)}</Lead>
      <View style={{ marginTop: 4 }}>
        <ChoiceRow
          icon='devices'
          title={t('Approve on another device')}
          line={t('Capy on any of your devices asks to reset the PIN here. You accept there.')}
          lit
          onPress={onApprove}
        />
        <ChoiceRow
          icon='key'
          title={t('Type your 24 words')}
          line={t('Checked here, never kept. On a linked device too.')}
          onPress={onWords}
        />
      </View>
      <View
        style={{
          flexDirection: 'row',
          gap: 10,
          alignItems: 'center',
          padding: 12,
          borderRadius: 12,
          backgroundColor: theme.surface2,
          borderWidth: 1,
          borderColor: theme.border
        }}
      >
        <Icon name='lock' size={18} color={theme.text3} />
        <T size={13} color={theme.text2} style={{ flex: 1 }} lineHeight={18}>
          {t(
            'Without another of your devices or your 24 words, this PIN can’t be reset here. No erase is offered from the lock screen.'
          )}
        </T>
      </View>
      <View style={{ marginTop: 8 }}>
        <Button kind='quiet' wide label={t('Back')} onPress={onBack} />
      </View>
    </>
  )
}

// Approve on another device: the ask goes out, and the sheet waits for an Accept there
function Approve({ onBack }: { onBack: () => void }) {
  const [asked, setAsked] = useState<{ expires: number; devices: string[]; name: string } | null>(
    null
  )
  const [failed, setFailed] = useState(false)
  const [now, setNow] = useState(Date.now())
  const ask = () => {
    setFailed(false)
    setAsked(null)
    bus
      .request({ type: 'pin-reset-ask' }, 'pin-reset-asked', { timeout: 20000 })
      .then((reply) => {
        const devices = Array.isArray(reply.devices)
          ? reply.devices.filter((name: unknown) => typeof name === 'string').slice(0, 8)
          : []
        setAsked({
          expires: Math.min(Number(reply.expires) || Date.now(), Date.now() + 15 * 60 * 1000),
          devices,
          name: typeof reply.name === 'string' ? reply.name.slice(0, 100) : ''
        })
      })
      .catch(() => setFailed(true))
  }
  useEffect(() => {
    ask()
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const left = asked ? Math.max(0, asked.expires - now) : 0
  const over = asked !== null && left <= 0
  const line = failed
    ? t('Capy couldn’t ask your other devices. Try again in a moment.')
    : over
      ? t('Nobody approved it in 10 minutes. Ask again, or use your 24 words.')
      : asked && asked.devices.length === 0
        ? t('None of your other devices can answer yet: each needs Capy 1.0.12 or later.')
        : t('Waiting for one of your devices. Accept there.')
  const sub =
    asked && !over && asked.devices.length > 0
      ? t('Capy on {names} shows “Reset the PIN on {name}?” · {time} left', {
          names: asked.devices.slice(0, 3).join(', '),
          name: asked.name,
          time: clock(left)
        })
      : ''
  return (
    <>
      <Title>{t('Reset your PIN')}</Title>
      <Lead>
        {t(
          'Only another of your devices can answer, and only from Capy 1.0.12 or later. Nothing else about this phone is sent.'
        )}
      </Lead>
      <StageTile
        kind={failed || over ? 'warn' : 'rings'}
        glyph={failed || over ? 'clock' : 'devices'}
        line={line}
        sub={sub}
      />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button kind='quiet' label={t('Back')} onPress={onBack} style={{ flex: 1 }} />
        <Button
          label={t('Ask again')}
          disabled={!(failed || over)}
          onPress={ask}
          style={{ flex: 1 }}
        />
      </View>
    </>
  )
}

// Type your 24 words: checked in the worker, never kept here
function Words({ onBack }: { onBack: () => void }) {
  const theme = useTheme()
  const [typed, setTyped] = useState<string[]>(Array(WORDS).fill(''))
  const [busy, setBusy] = useState(false)
  const [wrong, setWrong] = useState(false)
  const grid = useRef<WordsGridHandle>(null)
  ScreenCapture.usePreventScreenCapture('pin-reset-words')
  useEffect(() => {
    ScreenCapture.enableAppSwitcherProtectionAsync(0.9).catch(() => {})
    // Gone from the boxes as soon as Capy leaves the front
    const sub = AppState.addEventListener('change', (next) => {
      if (next !== 'active') setTyped(Array(WORDS).fill(''))
    })
    return () => {
      sub.remove()
      ScreenCapture.disableAppSwitcherProtectionAsync().catch(() => {})
    }
  }, [])
  const filled = typed.filter((word) => word.length > 0).length
  const paste = async () => {
    try {
      const words = splitWords(await Clipboard.getStringAsync())
      if (words.length > 0) grid.current?.fill(words)
    } catch {}
  }
  const check = async () => {
    if (busy || filled < WORDS) return
    const words = typed.slice()
    setTyped(Array(WORDS).fill('')) // gone from the screen as soon as they are sent
    setBusy(true)
    setWrong(false)
    try {
      // Right: the worker says the PIN may go ('pin-reset', then 'pin-reset-status'), and the lock
      // screen goes on. Wrong: its error, which this says as one sentence, whatever was wrong
      await bus.request({ type: 'pin-reset-words', words }, 'pin-reset-status', { timeout: 15000 })
    } catch {
      setWrong(true)
    }
    words.fill('')
    setBusy(false)
  }
  return (
    <>
      <Title>{t('Type your 24 words')}</Title>
      <Lead>{t('Checked here, never kept. On a linked device too.')}</Lead>
      <WordsGrid
        ref={grid}
        typed={typed}
        onChange={setTyped}
        onSubmit={check}
        small
        disabled={busy}
      />
      <View style={{ minHeight: 36 }} accessibilityLiveRegion='polite'>
        <T size={12.5} color={wrong ? theme.danger : theme.text3} lineHeight={17}>
          {wrong ? t(WRONG) : t('Checked against this account; never kept on this device.')}
        </T>
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind='quiet' label={t('Back')} onPress={onBack} style={{ flex: 1 }} />
        <Button label={t('Paste 24 words')} onPress={paste} style={{ flex: 1.4 }} />
        <Button
          kind='primary'
          label={busy ? t('Checking…') : t('Check')}
          said={busy ? 'Checking…' : 'Check'}
          also={[busy ? 'Check' : 'Checking…']}
          disabled={filled < WORDS}
          busy={busy}
          onPress={check}
          style={{ flex: 1 }}
        />
      </View>
    </>
  )
}
