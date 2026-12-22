import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { Button, ButtonRow, Cell, Group, GroupHeader } from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import { askWordsGate } from '../../lock/gate'
import { native, NO_WATCH, type WatchStatus } from '../../watch/native'
import {
  acceptAfter,
  answerWatchLink,
  askWatchLink,
  cancelWatchLink,
  phaseOf,
  startWatchLink,
  useWatchLink
} from '../../watch/link'
import { useMe } from '../../store/me'
import { useDevices } from './deviceList'
import { Note, Page } from './parts/Page'

function useWatchStatus() {
  const [status, setStatus] = useState<WatchStatus>(NO_WATCH)
  useEffect(() => {
    if (!native) return
    let gone = false
    native.status().then(
      (now) => !gone && setStatus(now),
      () => {}
    )
    const listener = native.addListener('status', setStatus)
    return () => {
      gone = true
      listener.remove()
    }
  }, [])
  return status
}

function failureOf(state: string, failed: string) {
  if (failed) return t(failed)
  if (state === 'expired') return t('The code expired before the watch answered. Try again.')
  if (state === 'wrong' || state === 'nocode') {
    return t('The watch didn’t take the code. Try again.')
  }
  return t('The link stopped before your watch was added. Try again.')
}

export default function Watch() {
  const theme = useTheme()
  const status = useWatchStatus()
  const { me } = useMe()
  const devices = useDevices()
  const keeper = (devices || []).find((device) => device.words && !device.me) || null
  const { state, failed, sent } = useWatchLink()
  const [busy, setBusy] = useState(false)
  const [lockFailed, setLockFailed] = useState(false)
  const phase = failed ? 'failed' : phaseOf(state.state)

  useEffect(() => {
    askWatchLink()
  }, [])

  async function start() {
    if (busy) return
    setBusy(true)
    try {
      await startWatchLink()
    } finally {
      setBusy(false)
    }
  }

  async function accept() {
    if (busy) return
    setBusy(true)
    setLockFailed(false)
    try {
      await acceptAfter(() =>
        askWordsGate('accept', 'add a device', { title: t('Link this Apple Watch?') })
      )
    } catch {
      setLockFailed(true)
    } finally {
      setBusy(false)
    }
  }

  let body = null
  if (!status.supported || !status.paired) {
    body = <Note>{t('Pair an Apple Watch with this iPhone in the Watch app first.')}</Note>
  } else if (me && !me.words) {
    body =
      devices === null ? null : (
        <Note>
          {keeper
            ? t(
                'A watch is added from a device that keeps your 24 words. Send the words to this iPhone from {name} (Settings → Recovery words → Send to another device), or add the watch there with the code the watch shows.',
                { name: keeper.name || t('Unnamed device') }
              )
            : t(
                'A watch is added from a device that keeps your 24 words. None of your devices keeps them now: they’re only on your paper.'
              )}
        </Note>
      )
  } else if (!status.installed) {
    body = (
      <Note>
        {t(
          'Install Capy on your Apple Watch: in the Watch app on this iPhone, find Capy under Available Apps.'
        )}
      </Note>
    )
  } else if (phase === 'waiting') {
    body = (
      <>
        <Note>
          {sent
            ? t('Open Capy on your watch. It links by itself, with no code to type.')
            : t('Your watch didn’t get the link. Open Capy on your watch and try again.')}
        </Note>
        <ButtonRow>
          <Button kind='quiet' label={t('Cancel')} onPress={cancelWatchLink} />
        </ButtonRow>
      </>
    )
  } else if (phase === 'asked') {
    body = (
      <>
        <Group>
          <Cell
            icon='smartphone'
            title={state.name || t('Apple Watch')}
            subtitle={t('Asks to join your account')}
          />
        </Group>
        <Note>
          {t('Add it only if it is your own watch: it reads and writes in your rooms as you.')}
        </Note>
        {lockFailed ? (
          <Note color={theme.danger}>{t('Couldn’t ask the lock. Try again.')}</Note>
        ) : null}
        <ButtonRow>
          <Button
            kind='quiet'
            label={t('Decline')}
            disabled={busy}
            onPress={() => answerWatchLink(false)}
          />
          <Button kind='primary' label={t('Add watch')} busy={busy} onPress={accept} />
        </ButtonRow>
      </>
    )
  } else if (phase === 'busy') {
    body = <Note>{t('Adding your rooms to the watch…')}</Note>
  } else if (phase === 'done') {
    body = <Note>{t('Your watch is linked. Rooms on it: {count}', { count: state.added })}</Note>
  } else {
    body = (
      <>
        {phase === 'failed' ? (
          <Note color={theme.danger}>{failureOf(state.state, failed)}</Note>
        ) : null}
        <ButtonRow>
          <Button kind='primary' label={t('Link Apple Watch')} busy={busy} onPress={start} />
        </ButtonRow>
      </>
    )
  }

  return (
    <Page title={t('Apple Watch')}>
      <Note style={{ marginTop: 8 }}>
        {t(
          'Read and answer your rooms on your wrist. Your watch gets your rooms and, for each organization, the gateway it names.'
        )}
      </Note>
      <GroupHeader>{t('Link')}</GroupHeader>
      <View style={{ gap: 8 }}>{body}</View>
    </Page>
  )
}
