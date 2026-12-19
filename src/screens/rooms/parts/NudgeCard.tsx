// 0.0.4 (item 16; the desktop's 1.0.17 views/chat/nudges.js): the first run goes into Capy first,
// and what keeps the account safe comes after, as one quiet card at the top of the room list (the
// ask cards' slot), never a modal, a toast or anything over the messages:
// - Save your 24 words, the first time this identity has a room here (made or joined), or
//   "Checked your paper?" once Settings showed them and three weren't checked. Later brings it
//   back in 7 days, then every 30, and at once when a second device is added
// - Lock Capy when it opens, where no lock is set; then Add a device, on the phone that keeps the
//   words while the account has one. Each once the card before is settled and 3 days after the
//   first run; Later brings it back in 30 days
// Each has Don't remind me. The rules and where each stands are src/lib/reminders.ts's and
// src/store/reminders.ts's, kept on this phone per identity; nothing here carries a word, and
// nothing goes to the worker or a peer. It waits while the update strip or a device's ask holds
// the slot, and while you are in a call (a ring covers the screen by itself).
import { useEffect } from 'react'
import { View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useTheme } from '../../../theme/theme'
import { Button, ButtonRow, Icon, T } from '../../../ui'
import { t } from '../../../i18n'
import { useMe } from '../../../store/me'
import { rooms, useRevision } from '../../../store/rooms'
import * as reminders from '../../../store/reminders'
import { nextNudge, type Kind, type Nudge } from '../../../lib/reminders'
import { backupCheckedAt, usePref } from '../../settings/prefs'
import { useDevices } from '../../settings/deviceList'
import { useUpdate } from '../../settings/update'
import { phaseOf, useDeviceLink } from '../../settings/deviceLink'
import { useLock } from '../../../lock/state'

export function NudgeCard() {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const { me } = useMe()
  const key = me?.key ?? null
  reminders.useRecord(key)
  usePref('backupChecked')
  useRevision()
  const lock = useLock()
  const update = useUpdate()
  const link = useDeviceLink()
  // the account's devices (asked once this card mounts, as Settings does): a second one added
  // while the words card is put off brings it back at once
  const devices = useDevices()
  useEffect(() => {
    if (key && Array.isArray(devices)) reminders.sawDevices(key, devices.length)
  }, [key, devices])

  if (!me || !key) return null
  const record = reminders.recordOf(key)
  if (!record) return null
  const slotTaken =
    update.state === 'ready' ||
    update.state === 'applying' ||
    update.state === 'failed' ||
    update.state === 'store' ||
    phaseOf(link.state.state) === 'asked' ||
    phaseOf(link.state.state) === 'busy'
  // the rooms: one on the list (the words card comes with the first), and a call you're in
  let hasRoom = false
  let inCall = false
  for (const room of rooms.values()) {
    if (room.name !== null && !room.secure && !room.broken) hasRoom = true
    if (room.call.some((person) => person.me)) inCall = true
  }
  if (slotTaken || inCall) return null

  const which = nextNudge({
    record,
    now: Date.now(),
    checked: backupCheckedAt(key) !== null,
    shown: reminders.shownAt(key) !== null,
    linked: me.words === false,
    hasRoom,
    lockSet: lock.known ? lock.method !== 'off' : null,
    devices: Array.isArray(devices) ? devices.length : null
  })
  if (!which) return null

  const kind: Kind = which === 'save' || which === 'check' ? 'words' : which
  const copy = copyOf(which, lock.bio)
  const go = () => {
    if (which === 'save') navigation.navigate('settings.Recovery', { intent: 'reveal' })
    else if (which === 'check') navigation.navigate('settings.Recovery', { intent: 'check' })
    else if (which === 'lock') navigation.navigate('settings.Privacy')
    else navigation.navigate('settings.AddDevice')
  }
  return (
    <View
      accessibilityLabel={copy.title}
      style={{
        marginTop: 8,
        marginHorizontal: 16,
        padding: 14,
        borderRadius: 16,
        backgroundColor: theme.surfaceRaised,
        borderWidth: 1,
        borderColor: theme.border,
        gap: 8
      }}
    >
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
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
          <Icon name={copy.icon} size={20} color={theme.accent} />
        </View>
        <T size={16} weight={700} accessibilityRole='header' style={{ flex: 1 }}>
          {copy.title}
        </T>
      </View>
      <T size={13} color={theme.text2} lineHeight={18}>
        {copy.body}
      </T>
      <ButtonRow gap={10} style={{ marginTop: 2 }}>
        <Button small kind='primary' label={copy.go} onPress={go} />
        <Button
          small
          label={t('Later')}
          onPress={() => reminders.putOff(key, kind)}
          accessibilityHint={t('Capy asks again later')}
        />
      </ButtonRow>
      <Button
        small
        kind='quiet'
        label={t('Don’t remind me')}
        onPress={() => reminders.turnAway(key, kind)}
        style={{ alignSelf: 'flex-start', marginStart: -8, marginBottom: -6 }}
      />
    </View>
  )
}

// The card's words. The lock's names the lock this phone has (Face ID, Touch ID, the fingerprint),
// or only the PIN where it has none
function copyOf(which: Nudge, bio: 'face' | 'touch' | 'fingerprint' | null) {
  if (which === 'save') {
    return {
      icon: 'key',
      title: t('Save your 24 words'),
      body: t(
        'Now you have a room, keep the key to it: your 24 words are the only way back into this account if this phone is lost or wiped. Nobody can reset them, not even us. It takes a minute, on paper.'
      ),
      go: t('Save my words')
    }
  }
  if (which === 'check') {
    return {
      icon: 'key',
      title: t('Checked your paper?'),
      body: t(
        'You’ve seen your 24 words. Type three of them from your paper once and Capy stops reminding you.'
      ),
      go: t('Check 3 words')
    }
  }
  if (which === 'lock') {
    const lock =
      bio === 'face'
        ? t('Face ID')
        : bio === 'touch'
          ? t('Touch ID')
          : bio === 'fingerprint'
            ? t('Your fingerprint')
            : null
    return {
      icon: 'lock',
      title: t('Lock Capy when it opens'),
      body: lock
        ? t(
            'Capy opens straight into your rooms. {lock} or a six-digit PIN can ask first, for a phone that is lent or lost. It locks Capy on this phone; it doesn’t encrypt what it keeps.',
            { lock }
          )
        : t(
            'Capy opens straight into your rooms. A six-digit PIN can ask first, for a phone that is lent or lost. It locks Capy on this phone; it doesn’t encrypt what it keeps.'
          ),
      go: t('Lock Capy')
    }
  }
  return {
    icon: 'devices',
    title: t('Capy on your other devices'),
    body: t(
      'Add this account to your computer or another phone from here, without typing the words there. Your rooms come over while both are open.'
    ),
    go: t('Add a device')
  }
}
