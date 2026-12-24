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
  forgetRestart,
  isWatch,
  phaseOf,
  restartWatchLink,
  useWatchLink,
  waitOf,
  type WatchLinkState
} from '../../watch/link'
import { useMe } from '../../store/me'
import { dateOf } from '../onboarding/linking'
import { labelWith, useDevices } from './deviceList'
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

function failureOf(state: WatchLinkState, failed: string) {
  if (failed) return t(failed)
  if (state.state === 'expired') return t('The code expired before the watch answered. Try again.')
  if (state.state === 'wrong' || state.state === 'nocode') {
    return t('The watch didn’t take the code. Try again.')
  }
  if (state.again && state.reason === 'account') {
    return t(
      'Your account didn’t take this watch back. If it was removed, add it with Link another watch.'
    )
  }
  if (state.again) return t('The link stopped before your watch took your new rooms. Try again.')
  return t('The link stopped before your watch was added. Try again.')
}

function waitingNote(note: string) {
  if (note === 'unsent') {
    return t('Your watch didn’t get the link. Open Capy on your watch and try again.')
  }
  if (note === 'unlinked') {
    return t('Your watch hasn’t answered. If Capy on it asks to be linked, link it as a new watch.')
  }
  if (note === 'again') {
    return t('Open Capy on your watch. It takes the rooms you joined since, by itself.')
  }
  if (note === 'linkedSlow') {
    return t(
      'Your watch hasn’t answered. A watch already linked doesn’t take a new link: to link another one, switch to it in the Watch app on this iPhone first.'
    )
  }
  if (note === 'linked') {
    return t(
      'Open Capy on the watch to link. A watch already linked doesn’t take a new link: to link another one, switch to it in the Watch app on this iPhone first.'
    )
  }
  if (note === 'slow') return t('Your watch hasn’t answered yet. Open Capy on it, or try again.')
  return t('Open Capy on your watch. It links by itself, with no code to type.')
}

export default function Watch() {
  const theme = useTheme()
  const status = useWatchStatus()
  const { me } = useMe()
  const devices = useDevices()
  const keeper = (devices || []).find((device) => device.words && !device.me) || null
  const watches = (devices || []).filter(isWatch)
  const { state, failed, sent } = useWatchLink()
  const [busy, setBusy] = useState(false)
  const [lockFailed, setLockFailed] = useState(false)
  const phase = failed ? 'failed' : phaseOf(state.state)

  useEffect(() => {
    askWatchLink()
    return forgetRestart
  }, [])

  async function run(link: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    try {
      await link()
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

  const canAdd = me?.words === true
  const wordsNote = keeper
    ? t(
        'A watch is added from a device that keeps your 24 words. Send the words to this iPhone from {name} (Settings → Recovery words → Send to another device), or add the watch there with the code the watch shows.',
        { name: keeper.name || t('Unnamed device') }
      )
    : t(
        'A watch is added from a device that keeps your 24 words. None of your devices keeps them now: they’re only on your paper.'
      )

  let body = null
  if (!status.supported || !status.paired) {
    body = <Note>{t('Pair an Apple Watch with this iPhone in the Watch app first.')}</Note>
  } else if (me && !me.words && watches.length === 0) {
    body = devices === null ? null : <Note>{wordsNote}</Note>
  } else if (!status.installed) {
    body = (
      <Note>
        {t(
          'Install Capy on your Apple Watch: in the Watch app on this iPhone, find Capy under Available Apps.'
        )}
      </Note>
    )
  } else if (phase === 'waiting') {
    const wait = waitOf(state, sent, watches.length > 0, canAdd)
    body = (
      <>
        <Note>{waitingNote(wait.note)}</Note>
        <ButtonRow>
          <Button kind='quiet' label={t('Cancel')} onPress={cancelWatchLink} />
          {wait.retry ? (
            <Button
              kind='primary'
              label={wait.retry === 'new' ? t('Link as a new watch') : t('Try again')}
              busy={busy}
              onPress={() => run(() => restartWatchLink(wait.retry === 'again'))}
            />
          ) : null}
        </ButtonRow>
      </>
    )
  } else if (phase === 'asked') {
    body = (
      <>
        <Group>
          <Cell
            icon='watch'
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
    body = (
      <>
        <Note>{t('Adding your rooms to the watch…')}</Note>
        <ButtonRow>
          {state.again || state.slow ? (
            <Button kind='quiet' label={t('Cancel')} onPress={cancelWatchLink} />
          ) : null}
          {state.again && state.slow ? (
            <Button
              kind='primary'
              label={t('Try again')}
              busy={busy}
              onPress={() => run(() => restartWatchLink(true))}
            />
          ) : null}
        </ButtonRow>
      </>
    )
  } else {
    body = (
      <>
        {phase === 'done' ? (
          <Note>
            {state.again
              ? t('Your watch is up to date. Rooms added: {count}', { count: state.added })
              : t('Your watch is linked. Rooms on it: {count}', { count: state.added })}
          </Note>
        ) : null}
        {phase === 'failed' ? <Note color={theme.danger}>{failureOf(state, failed)}</Note> : null}
        {devices === null ? null : watches.length > 0 ? (
          <>
            <Group>
              {watches.map((device) => (
                <Cell
                  key={device.key}
                  icon='watch'
                  title={
                    device.code
                      ? labelWith(device, device.nickname, t('Apple Watch'))
                      : device.nickname || t('Apple Watch')
                  }
                  subtitle={
                    device.at === null ? undefined : t('Added {date}', { date: dateOf(device.at) })
                  }
                />
              ))}
            </Group>
            <Note>
              {t(
                'Ready to use: open Capy on your watch. Rooms you join later reach it by themselves.'
              )}
            </Note>
            {canAdd || !me ? null : <Note>{wordsNote}</Note>}
            <ButtonRow>
              {canAdd ? (
                <Button
                  kind='quiet'
                  label={t('Link another watch')}
                  disabled={busy}
                  onPress={() => run(() => restartWatchLink(false))}
                />
              ) : null}
              <Button
                kind='primary'
                label={t('Link again')}
                busy={busy}
                onPress={() => run(() => restartWatchLink(true))}
              />
            </ButtonRow>
          </>
        ) : (
          <ButtonRow>
            <Button
              kind='primary'
              label={t('Link Apple Watch')}
              busy={busy}
              onPress={() => run(() => restartWatchLink(false))}
            />
          </ButtonRow>
        )}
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
