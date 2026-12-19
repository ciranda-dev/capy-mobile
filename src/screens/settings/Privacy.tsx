/* global __DEV__ */
// F5 · Privacy & security, the desktop's views/settings/privacy.js on a phone:
// on this phone, Lock Capy as Off · Face ID (or Fingerprint) · PIN (the biometric only where the
// phone has one; its segment keeps its place, dimmed, elsewhere), how long Capy may be in the
// background before it asks again, Change PIN and the privacy screen (tap a message to peek); what
// comes to this phone (1.0.12: Download automatically, which the worker enforces, and Ask before
// opening links); what the people in your rooms see (read receipts and typing, { type: 'privacy' }
// by boot.ts; Online status, which since 1.0.12 is the Invisible status's lasting form, so it picks
// a status and follows the one picked anywhere: status.ts; and the link previews, Capy's one web
// request); and last, in its own quiet section, "Log out and erase" (13.23, the desktop's logout.js
// erasePanel) with its confirm. Since 1.0.12 there are no safety codes here, as on the desktop (no
// Trust panel); since 0.0.4 (D2) the people you blocked from their card are listed, with Unblock
// (settings.Blocked, the row above the erase). The
// lock's pick moves only once the method really works: the face answered, or the PIN was set
// (twice the same) in the lock module; and any move away from the lock in use proves it first
// (0.0.2, item 8): leaving a PIN asks for the PIN (the lock module counts the tries), leaving Face
// ID or the fingerprint asks for it; a cancel leaves the lock as it was.
import { useEffect, useRef, useState } from 'react'
import { useRoute } from '@react-navigation/native'
import { Pressable, View } from 'react-native'
import { Cell, Chip, Group, GroupHeader, Icon, Switch, T } from '../../ui'
import { useTheme } from '../../theme/theme'
import { useMe } from '../../store/me'
import { leave, useLeaving } from '../../store/leaving'
import { t } from '../../i18n'
import * as bus from '../../worker/bus'
import { backupCheckedAt, forgetIdentityHere, LOCK_AFTER, set, usePref } from './prefs'
import * as reminders from '../../store/reminders'
import { SwitchCell } from './Notifications'
import { Page } from './parts/Page'
import { size } from './parts/sizes'
import { BYTES } from '../../lib/limits'
import { ConfirmSheet } from './parts/ConfirmSheet'
import { useCloseOnBlur } from './parts/blur'
import { ChoiceSheet } from './parts/ChoiceSheet'
import { askBiometric, refresh, useLock, type Method } from '../../lock/state'
import { pinRemove } from '../../lock/pin'
import { PinSheet, type PinMode } from '../../lock/PinSheet'
import { bioWords } from '../../lock/words'
import { useDevPress } from '../../dev/press'
import { pick as pickStatus, useStatus } from './status'
import { BlockedCell } from './parts/BlockedCell'
import { isSharing } from '../../store/sharing'
import { toast as callToast } from '../call/state/toast'
import { eraseOwnPictures } from '../../media/background'

export default function Privacy() {
  const theme = useTheme()
  const { me } = useMe()
  const lock = useLock()
  // 0.0.4 item 13: an erase under way holds the app (store/leaving.ts): the confirm's button is
  // busy at once, then the cover comes over everything until the worker answers
  const leaving = useLeaving()
  const erasing = leaving?.kind === 'erase'
  const [confirming, setConfirming] = useState(false)
  const [pickingAfter, setPickingAfter] = useState(false)
  const [pin, setPin] = useState<{
    mode: PinMode
    done: (result: boolean | string | null) => void
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const after = Number(usePref('lockAfter'))
  // The PIN's open question, for the blur below (its closers are the page's first ones)
  const asking = useRef<((result: null) => void) | null>(null)
  useCloseOnBlur(
    () => setConfirming(false),
    () => setPickingAfter(false),
    () => asking.current?.(null)
  )
  // Dev builds only: capy://dev/settings.Privacy?devSheet=erase opens the confirm, for a check
  const devSheet = useRoute<any>().params?.devSheet
  useEffect(() => {
    if (__DEV__ && devSheet === 'erase') setConfirming(true)
  }, [devSheet])

  useEffect(() => {
    refresh().catch(() => {})
  }, [])
  // The cover took over: the confirm goes (a failure's Back to Capy finds it closed)
  const covered = !!leaving && leaving.phase !== 'busy'
  useEffect(() => {
    if (covered) setConfirming(false)
  }, [covered])

  // The PIN's sheet, as a question the lock's moves wait for
  const askPin = (mode: PinMode) =>
    new Promise<boolean | string | null>((resolve) => {
      const done = (result: boolean | string | null) => {
        asking.current = null
        setPin(null)
        resolve(result)
      }
      asking.current = done
      setPin({ mode, done })
    })

  // Each move only once its method works, and away from the lock in use only once that lock
  // said it's you: a PIN left behind needs the PIN, Face ID left behind needs the face
  async function move(next: Method) {
    if (next === 'biometric' && !lock.bio) return false
    if (lock.method === 'pin') {
      if (next === 'off') return (await askPin('remove')) === true
      // PIN → Face ID: the PIN first, then the face, and only then the PIN goes
      const current = await askPin('check')
      if (typeof current !== 'string') return false
      if ((await askBiometric(t('Turn on the lock'))) !== 'ok') return false
      return (await pinRemove(current)).ok
    }
    if (lock.method === 'biometric') {
      // Face ID → Off or a PIN: the face first (the phone's passcode where the system offers it,
      // as the lock itself does); a cancel or a face that isn't yours changes nothing
      const why = next === 'off' ? t('Turn off the lock') : t('Change the lock')
      if ((await askBiometric(why)) !== 'ok') return false
      if (next === 'off') return true
      return (await askPin('set')) === true
    }
    if (next === 'biometric') return (await askBiometric(t('Turn on the lock'))) === 'ok'
    return (await askPin('set')) === true
  }

  async function choose(next: Method) {
    if (busy || next === lock.method) return
    setBusy(true)
    try {
      if (await move(next)) set('lock', next === 'biometric' ? 'biometric' : 'off')
    } finally {
      setBusy(false)
      await refresh().catch(() => {})
    }
  }

  const words = bioWords(lock.bio)
  const afterLabel = (seconds: number) =>
    seconds === 0
      ? t('Right away')
      : seconds === 3600
        ? t('1 hour')
        : seconds === 60
          ? t('1 minute')
          : t('{count} minutes', { count: seconds / 60 })

  return (
    <Page title={t('Privacy & security')}>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          gap: 6,
          paddingHorizontal: 20,
          marginTop: 4
        }}
      >
        <Chip label={t('Peer to peer')} />
        <Chip label={t('No accounts')} />
        <Chip label={t('Encrypted rooms')} kind='accent' />
      </View>

      <GroupHeader>{t('On this phone')}</GroupHeader>
      <Group>
        <View
          style={{
            paddingVertical: theme.android ? 14 : 12,
            paddingHorizontal: theme.android ? 20 : 16,
            backgroundColor: theme.ios ? theme.surface : 'transparent',
            gap: 10
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View
              style={{
                width: 36,
                height: 36,
                borderRadius: theme.android ? 18 : 10,
                backgroundColor: theme.accentSoft,
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <Icon name='lock' color={theme.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <T weight={600}>{t('Lock Capy')}</T>
              <T size={13} muted>
                {t('When Capy opens, and before your recovery words are shown.')}
              </T>
            </View>
          </View>
          <LockPick
            value={lock.method}
            bio={lock.bio ? words.name : theme.ios ? t('Face ID') : t('Fingerprint')}
            bioHere={!!lock.bio}
            pinHere={lock.pin?.here !== false}
            busy={busy}
            onPick={choose}
          />
        </View>
        <Cell
          icon='clock'
          title={t('Ask again after')}
          subtitle={t('When Capy comes back from the background')}
          value={afterLabel(LOCK_AFTER.includes(after as never) ? after : 60)}
          chevron
          onPress={lock.method === 'off' ? undefined : () => setPickingAfter(true)}
        />
        <Cell
          icon='key'
          title={t('Change PIN')}
          subtitle={t(
            'Six digits, kept only on this phone. It locks Capy here; it isn’t the same as your recovery words.'
          )}
          chevron={lock.method === 'pin'}
          onPress={
            lock.method === 'pin'
              ? async () => {
                  await askPin('change')
                  refresh().catch(() => {})
                }
              : undefined
          }
        />
        <SwitchCell
          prefKey='privacyScreen'
          onBeforeChange={(next) => {
            // 0.0.4 item 6: your own switch changes, and the screen holds on while you share
            if (!next && isSharing()) {
              callToast(t('The privacy screen stays on while you share your screen.'))
            }
            return true
          }}
          icon='eye-off'
          title={t('Privacy screen')}
          subtitle={t(
            'Hides room names and previews in the list, search and pins. Nothing is sent.'
          )}
        />
      </Group>

      <GroupHeader>{t('What comes to this phone')}</GroupHeader>
      <Group>
        <SwitchCell
          prefKey='downloads'
          icon='download'
          title={t('Download automatically')}
          subtitle={t(
            'Photos, videos, voice messages and files come to this device as you see them. Off, only messages, stickers and GIFs of up to 8 MB come by themselves; everything else waits for you to press Download. Files over {size} always wait.',
            { size: size(BYTES.file) }
          )}
        />
        <SwitchCell
          prefKey='askBeforeLinks'
          icon='link'
          title={t('Ask before opening links')}
          subtitle={t(
            'A link from a message opens in your browser only after you say so, with its whole address shown first. A link whose address imitates another site always asks.'
          )}
        />
      </Group>

      <GroupHeader>{t('What others see')}</GroupHeader>
      <Group>
        <SwitchCell
          prefKey='readReceipts'
          icon='check2'
          title={t('Read receipts')}
          subtitle={t(
            'Others see when you read their messages. Turn off and you stop seeing theirs too.'
          )}
        />
        <SwitchCell
          prefKey='typing'
          icon='rooms'
          title={t('Typing indicator')}
          subtitle={t('Show when you are typing')}
        />
        <OnlineCell />
        <SwitchCell
          prefKey='linkPreviews'
          icon='link'
          title={t('Link previews')}
          subtitle={t(
            'When you type a link, this device fetches its page once to show a card with it. The site sees your address, the people in the room fetch nothing. Off, links stay plain text.'
          )}
        />
      </Group>

      <BlockedCell />

      <T
        size={12}
        weight={600}
        color={theme.danger}
        accessibilityRole='header'
        style={{
          letterSpacing: 1.2,
          textTransform: 'uppercase',
          marginTop: 20,
          marginHorizontal: 20,
          marginBottom: 2
        }}
      >
        {t('Leave nothing behind')}
      </T>
      <Group style={{ marginBottom: 12 }}>
        <Cell
          icon='trash'
          title={erasing ? t('Erasing…') : t('Log out and erase')}
          subtitle={t('Destroys this phone’s keys, then everything it kept of you')}
          danger
          onPress={erasing ? undefined : () => setConfirming(true)}
        />
      </Group>

      <ConfirmSheet
        visible={confirming}
        title={t('Log out and erase this phone’s copy?')}
        body={[
          t(
            'Capy first destroys what opens this account {where}, then removes everything it kept of it here: every room, message and file, its secure rooms and your 24 words.',
            { where: t('on this phone') }
          ),
          t(
            'Nothing is removed anywhere else: your rooms stay with the other people in them and on your other devices. Log in with the same words and they come back from there.'
          ),
          t(
            'Not reached: copies you saved outside Capy, such as a photo you saved to the phone’s library. Other accounts on this phone stay as they are.'
          )
        ]}
        // 0.0.4 (item 16): the words never shown here on an identity made here, said plainly
        warning={
          reminders.neverShown(me?.key, Boolean(me && backupCheckedAt(me.key)))
            ? t(
                'You haven’t saved your 24 words on this phone. After Log out nothing here can open this account again until they’re typed, and nobody can reset them.'
              )
            : t(
                'Without your 24 words, nothing brings this account back to this phone. Not even us.'
              )
        }
        check={t('I have my 24 words written down')}
        confirmLabel={t('Log out and erase')}
        danger
        busy={leaving?.phase === 'busy'}
        onClose={() => setConfirming(false)}
        onConfirm={() => {
          // What this phone kept of the identity outside the worker goes with it, once it went:
          // its preferences, and (1.0.20) the pictures it added for Background in calls
          const key = me?.key
          leave('erase', {
            done: key
              ? () => {
                  forgetIdentityHere(key)
                  eraseOwnPictures(key)
                }
              : undefined
          })
        }}
      />
      <ChoiceSheet
        visible={pickingAfter}
        title={t('Ask again after')}
        options={LOCK_AFTER.map((seconds) => ({
          value: String(seconds),
          label: afterLabel(seconds)
        }))}
        value={String(LOCK_AFTER.includes(after as never) ? after : 60)}
        onPick={(value) => set('lockAfter', Number(value))}
        onClose={() => setPickingAfter(false)}
      />
      <PinSheet mode={pin?.mode ?? null} onDone={(result) => pin?.done(result)} />
    </Page>
  )
}

// Lock Capy's pick, a segmented Off · Face ID · PIN (16.7's segmented: one on, the track behind
// them); the biometric keeps its place, dimmed, where the phone has none
function LockPick({
  value,
  bio,
  bioHere,
  pinHere,
  busy,
  onPick
}: {
  value: Method
  bio: string
  bioHere: boolean
  pinHere: boolean
  busy: boolean
  onPick: (next: Method) => void
}) {
  const theme = useTheme()
  const options: { value: Method; label: string; on: boolean }[] = [
    { value: 'off', label: t('Off'), on: true },
    { value: 'biometric', label: bio, on: bioHere },
    { value: 'pin', label: t('PIN'), on: pinHere }
  ]
  // Dev builds: capy://dev/press?label=Lock Capy pin (src/dev/press.ts); three, always
  for (const option of options) {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useDevPress('Lock Capy ' + option.value, option.on && !busy ? () => onPick(option.value) : null)
  }
  return (
    <View
      accessibilityRole='radiogroup'
      accessibilityLabel={t('Lock Capy')}
      style={{
        flexDirection: 'row',
        padding: 3,
        borderRadius: theme.android ? 999 : 12,
        backgroundColor: theme.segTrack,
        borderWidth: 1,
        borderColor: theme.segLine
      }}
    >
      {options.map((option) => {
        const on = option.value === value
        return (
          <Pressable
            key={option.value}
            accessibilityRole='radio'
            accessibilityState={{ checked: on, disabled: !option.on || busy }}
            disabled={!option.on || busy}
            onPress={() => onPick(option.value)}
            style={{
              flex: 1,
              minHeight: 38,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: theme.android ? 999 : 9,
              backgroundColor: on ? theme.segOnBg : 'transparent'
            }}
          >
            <T
              size={14}
              weight={600}
              color={!option.on ? theme.text4 : on ? theme.text : theme.text2}
            >
              {option.label}
            </T>
          </Pressable>
        )
      })}
    </View>
  )
}

// Online status (1.0.12): the lasting form of the Invisible status, so the two never disagree. On
// is any other status; off is Invisible until you change it, and an Invisible picked for a while
// shows here as off too. The status is the account's, so this follows every device of yours, and
// what it says is what the worker says it is now (the desktop's settings/privacy.js onlineRow)
function OnlineCell() {
  const status = useStatus()
  const hidden = status.now === 'invisible'
  const title = t('Online status')
  return (
    <Cell
      icon='people'
      title={title}
      subtitle={
        hidden
          ? t(
              'Off: your status is Invisible on every device of yours, so others see you as not connected.'
            )
          : t(
              'Show when you are online. Off makes your status Invisible on every device of yours until you change it.'
            )
      }
      right={
        <Switch
          value={!hidden}
          onValueChange={() => pickStatus(hidden ? 'active' : 'invisible', 0)}
          label={title}
        />
      }
    />
  )
}
