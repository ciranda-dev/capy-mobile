import { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Button, SaysItIs } from '../../ui'
import { t } from '../../i18n'
import { useMe } from '../../store/me'
import { askWordsGate } from '../../lock/gate'
import { clock } from '../../lock/time'
import { deviceIcon, platformName } from '../onboarding/linking'
import { Card, notify } from './AskCards'
import { receiverOf } from './wordsSend'
import {
  acceptAfter,
  askOffer,
  declineOffer,
  forgetOffer,
  offerPhaseOf,
  useWordsOffer
} from './wordsOffer'

// not a Modal: the PIN gate of the app lock must draw over it
export function WordsPrompt() {
  const insets = useSafeAreaInsets()
  const { me } = useMe()
  const { offer, failed } = useWordsOffer()
  const [busy, setBusy] = useState(false)
  const [lockFailed, setLockFailed] = useState(false)
  const [now, setNow] = useState(Date.now())
  const notified = useRef<string | null>(null)
  const live = offer.state === 'offered' || offer.state === 'taking'
  const phase = failed && !live ? 'failed' : offerPhaseOf(offer.state)
  const asked = phase === 'asked' || phase === 'busy'
  const signedIn = me !== null

  useEffect(() => {
    if (signedIn) askOffer()
  }, [signedIn])
  useEffect(() => {
    if (!asked) return
    if (notified.current !== offer.id) {
      notified.current = offer.id
      AccessibilityInfo.announceForAccessibility(t('A device wants to send you your 24 words'))
      notify(t('A device wants to send you your 24 words'))
    }
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [asked, offer.id])

  if (!signedIn || phase === 'none') return null
  const name = receiverOf(offer.from)
  const kind = platformName(offer.from.platform)
  const accept = async () => {
    if (busy) return
    setBusy(true)
    setLockFailed(false)
    try {
      await acceptAfter(() =>
        askWordsGate('accept', 'accept your 24 words', {
          title: t('Take the 24 words from {name}?', { name })
        })
      )
    } catch {
      setLockFailed(true)
    } finally {
      setBusy(false)
    }
  }
  const dismiss = <Button kind='quiet' label={t('Dismiss')} onPress={forgetOffer} />

  let card
  if (phase === 'done') {
    card = (
      <Card
        tile='check'
        tone='ok'
        title={t('This device keeps your 24 words now.')}
        sub={t('From {name}', { name })}
        line={t(
          'It can add devices and recover the account. Settings → Recovery words shows them.'
        )}
        actions={dismiss}
      />
    )
  } else if (phase === 'ended' || phase === 'failed') {
    const title =
      phase === 'failed'
        ? t(failed)
        : offer.state === 'declined'
          ? t('You declined the words from {name}.', { name })
          : offer.state === 'expired'
            ? t('The offer from {name} expired.', { name })
            : offer.state === 'cancelled'
              ? t('{name} stopped sending the words.', { name })
              : t('Something went wrong. Try again.')
    card = (
      <Card
        tile='alert'
        tone='bad'
        title={title}
        sub={t('Just now')}
        line={
          phase === 'failed' || offer.state === 'failed'
            ? t('Ask {name} to send them again.', { name })
            : t('The words didn’t come to this device.')
        }
        actions={dismiss}
      />
    )
  } else {
    const taking = phase === 'busy'
    card = (
      <Card
        tile='key'
        title={t('{name} wants to send your 24 words to this device', { name })}
        sub={t('{time} left', { time: clock(Math.max(0, offer.expires - now)) })}
        from={
          <SaysItIs
            label={t('From|sender')}
            icon={deviceIcon(offer.from.platform)}
            name={name}
            platform={kind === name ? '' : kind}
          />
        }
        line={
          failed
            ? t(failed)
            : lockFailed
              ? t('Couldn’t ask the lock. Try again.')
              : t(
                  'Accept only if you asked for this on {name} just now. This device then keeps the words too: it can show them, add devices and recover the account.',
                  { name }
                )
        }
        actions={
          <>
            <Button
              kind='quiet'
              label={t('Decline')}
              disabled={taking || busy}
              onPress={declineOffer}
            />
            <Button
              kind='primary'
              label={taking ? t('Taking the words…') : t('Accept')}
              said={taking ? 'Taking the words…' : 'Accept'}
              also={[taking ? 'Accept' : 'Taking the words…']}
              busy={taking || busy}
              onPress={accept}
            />
          </>
        }
      />
    )
  }
  return (
    <View
      pointerEvents='box-none'
      style={{
        position: 'absolute',
        top: insets.top + 4,
        left: 0,
        right: 0,
        shadowColor: '#000000',
        shadowOpacity: 0.18,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 6 }
      }}
    >
      {card}
    </View>
  )
}
