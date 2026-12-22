import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { Button, ButtonRow, StageTile, T } from '../../../ui'
import { useTheme } from '../../../theme/theme'
import { t } from '../../../i18n'
import { clock } from '../../../lock/time'
import { cancelSend, forgetSend, receiverOf, sendViewOf, useWordsSend } from '../wordsSend'

export function WordsSendStatus({
  to,
  code = '',
  pending = false,
  onAgain
}: {
  to?: string
  code?: string
  pending?: boolean
  onAgain?: () => void
}) {
  const theme = useTheme()
  const { phase, state, note } = sendViewOf(useWordsSend(), code)
  const counting = phase === 'waiting' || phase === 'asked'
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!counting) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [counting])
  const name = state.name || state.code || !to ? receiverOf(state) : to
  const left = t('{time} left to answer.', { time: clock(Math.max(0, state.expires - now)) })
  const didnt =
    t('The words didn’t go over.') +
    (onAgain
      ? ''
      : ' ' + t('Send them again from Settings → Recovery words → Send to another device.'))

  let tile = null
  if (phase === 'failed') {
    tile = <StageTile kind='bad' glyph='alert' line={t(note)} sub={didnt} />
  } else if (phase === 'waiting') {
    tile = (
      <StageTile
        kind='rings'
        glyph='key'
        line={t('Waiting for {name} to answer.', { name })}
        sub={
          state.slow
            ? t('Open Capy on {name}: it asks there before the words go over.', { name }) +
              ' ' +
              left
            : left
        }
      />
    )
  } else if (phase === 'asked') {
    tile = (
      <StageTile
        kind='rings'
        glyph='key'
        line={t('{name} shows the offer now.', { name })}
        sub={t('Accept it there. The words go over only then.') + ' ' + left}
      />
    )
  } else if (phase === 'busy') {
    tile = (
      <StageTile kind='rings' glyph='key' line={t('Sending your 24 words to {name}…', { name })} />
    )
  } else if (phase === 'done') {
    tile = (
      <StageTile
        kind='ok'
        glyph='check'
        line={t('{name} keeps your 24 words now.', { name })}
        sub={t('It can add devices and recover the account too.')}
      />
    )
  } else if (phase === 'ended') {
    const line =
      state.state === 'declined'
        ? t('{name} declined.', { name })
        : state.state === 'expired'
          ? t('Nobody answered on {name} in 10 minutes.', { name })
          : state.state === 'cancelled'
            ? t('Stopped.')
            : t(state.why || 'Something went wrong. Try again.')
    tile = (
      <StageTile
        kind='bad'
        glyph={state.state === 'expired' ? 'clock' : 'x'}
        line={line}
        sub={didnt}
      />
    )
  } else if (pending) {
    tile = (
      <StageTile
        kind='rings'
        glyph='key'
        line={t('Your 24 words go to {name} next.', { name })}
        sub={t('It asks there before they go over.')}
      />
    )
  }
  if (!tile) return null

  return (
    <View>
      {tile}
      {counting && note ? (
        <T
          size={12.5}
          color={theme.danger}
          style={{ marginBottom: 8 }}
          accessibilityLiveRegion='polite'
        >
          {t(note)}
        </T>
      ) : null}
      {counting ? (
        <ButtonRow>
          <Button kind='quiet' label={t('Cancel')} onPress={cancelSend} />
        </ButtonRow>
      ) : phase === 'done' || phase === 'ended' || phase === 'failed' ? (
        <ButtonRow gap={10}>
          <Button kind='quiet' label={t('Dismiss')} onPress={forgetSend} />
          {onAgain && phase !== 'done' ? (
            <Button kind='primary' icon='send' label={t('Send again')} onPress={onAgain} />
          ) : null}
        </ButtonRow>
      ) : null}
    </View>
  )
}
