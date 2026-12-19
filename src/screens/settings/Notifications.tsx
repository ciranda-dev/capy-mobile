// F4 · Notifications: the desktop's switches (views/settings/notifications.js) under the honest
// strip a phone needs first (spec §6), which says what reaches this phone when Capy isn't in front.
// 0.0.4 (item 17, src/push): the one switch that changes it, off until the person turns it on, with
// what it costs said under it before anyone does: on iOS, notifications while Capy is closed
// (blind-push through Firebase to Apple, nothing readable in them, the words written on the
// iPhone); on Android, Stay connected in the background (a foreground service with a wakelock, no
// Firebase). The meeting reminder rings with Capy closed anyway, because this phone schedules it
// itself (the meetings area reads 'meetingReminder'). The phone adds whether a call keeps running
// when Capy leaves the front (the call area reads it). The chat, the meetings and the call read
// these keys; the push switch goes through src/push, which asks the worker for its topics. Android,
// with Stay connected on: what a phone whose battery manager stops Capy anyway needs (BackgroundHelp).
import { useCallback, useState } from 'react'
import { Linking, Platform, View } from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import { getPermissionsAsync } from 'expo-notifications'
import { Button, Cell, Group, GroupHeader, Strip, Switch, T } from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import * as push from '../../push'
import { setStatus } from '../../push/state'
import { set, usePref, type PrefKey } from './prefs'
import { Note, Page } from './parts/Page'
import { ChoiceSheet } from './parts/ChoiceSheet'
import { useCloseOnBlur } from './parts/blur'

export const LEADS: [string, () => string][] = [
  ['off', () => t('Off')],
  ['0', () => t('At the start')],
  ['5', () => t('5 minutes before')],
  ['10', () => t('10 minutes before')],
  ['15', () => t('15 minutes before')]
]

export function SwitchCell({
  prefKey,
  icon,
  title,
  subtitle,
  hint,
  onBeforeChange
}: {
  prefKey: PrefKey
  icon?: string
  title: string
  subtitle?: string
  hint?: string // the switch's accessibility hint (0.0.11: Handset mode reads its subtitle)
  onBeforeChange?: (next: boolean) => Promise<boolean> | boolean
}) {
  const value = usePref(prefKey) === true
  const change = async (next: boolean) => {
    if (onBeforeChange && !(await onBeforeChange(next))) return
    set(prefKey, next as never)
  }
  return (
    <Cell
      icon={icon}
      title={title}
      subtitle={subtitle}
      right={<Switch value={value} onValueChange={change} label={title} hint={hint} />}
    />
  )
}

// What the strip says first, and after, on each platform as the switch stands
function stripWords(ios: boolean, on: boolean, available: boolean) {
  const missed = t(
    'Messages and calls reach you while Capy is open or in a call. When you open it again, it reconnects and brings over what you missed.'
  )
  if (ios) {
    if (on) {
      return [
        t('Capy tells you while it is closed.'),
        t(
          'A new message or a call in your rooms reaches this iPhone as a notification, sealed on the way; this iPhone writes its words. Open Capy to read: it reconnects and brings over what you missed.'
        )
      ]
    }
    const below = t(
      'Turn on notifications while Capy is closed, below, to be told when something arrives.'
    )
    return [
      t('Nothing wakes this iPhone while Capy is closed.'),
      available ? missed + ' ' + below : missed
    ]
  }
  if (on) {
    return [
      t('Capy stays connected in the background.'),
      t(
        'Messages and calls reach you as notifications while Capy runs behind other apps. Nothing goes to Google or any server. After a restart or a force stop, open Capy once and it goes on.'
      )
    ]
  }
  const below = t('Stay connected in the background, below, keeps it awake.')
  return [
    t('In the background, Android soon puts Capy to sleep.'),
    available ? missed + ' ' + below : missed
  ]
}

// The phone's maker, read here from what React Native already knows of it (Android's
// Build.MANUFACTURER and Build.BRAND): kept nowhere, sent nowhere, it only picks which sentence
// names that maker's menu. Any other maker (Google, vivo, …) and any error get stock Android's
function makerLine() {
  let maker = ''
  try {
    const constants = Platform.constants as { Manufacturer?: string; Brand?: string }
    maker = `${constants.Manufacturer ?? ''} ${constants.Brand ?? ''}`.toLowerCase()
  } catch {}
  if (/xiaomi|redmi|poco/.test(maker)) {
    return t(
      'On Xiaomi, Redmi and POCO phones, in Capy’s app info turn on Autostart and set Battery saver to No restrictions.'
    )
  }
  if (/samsung/.test(maker)) {
    return t(
      'On Samsung phones, in Capy’s app info set Battery to Unrestricted, and in Settings → Battery → Background usage limits add Capy to Never sleeping apps.'
    )
  }
  if (/huawei|honor/.test(maker)) {
    return t(
      'On Huawei and Honor phones, in Settings → Battery → App launch set Capy to Manage manually, with Run in background on.'
    )
  }
  if (/oneplus|oppo|realme/.test(maker)) {
    return t(
      'On OnePlus, OPPO and realme phones, in Capy’s app info open Battery usage and turn on Allow background activity.'
    )
  }
  return t('In Capy’s app info, set its battery use to Unrestricted.')
}

// Android, Stay connected on: what to allow on a phone whose battery manager stops Capy anyway
// (some makers' do, even with the foreground service; stock Android keeps it, also when Capy is
// swiped away from Recents). Capy can't read those settings, so it never says this phone needs them.
// The button opens Android's App info for Capy (Linking.openSettings), where they are
function BackgroundHelp() {
  const theme = useTheme()
  return (
    <>
      <Note style={{ marginTop: 14 }}>
        <T size={13} weight={600} color={theme.text2} lineHeight={18}>
          {t('Messages not reaching you in the background?')}
        </T>
      </Note>
      <Note style={{ marginTop: 2 }}>
        {t(
          'Some phones put apps to sleep to save battery, or stop them when they are swiped away from Recents, even with this on.'
        ) +
          ' ' +
          makerLine() +
          ' ' +
          t('Capy can’t read those settings, so it can’t tell whether this phone needs them.')}
      </Note>
      <View style={{ paddingHorizontal: 20, marginTop: 8, flexDirection: 'row' }}>
        <Button small label={t('Open Capy’s app info')} onPress={() => Linking.openSettings()} />
      </View>
    </>
  )
}

// iOS: notifications while Capy is closed; Android: Stay connected in the background. Both on
// by default. What it costs is said under it whatever it stands at
function PushGroup({ ios }: { ios: boolean }) {
  const theme = useTheme()
  const status = push.usePushStatus()
  const available = status !== 'unavailable'
  const busy = status === 'starting' || status === 'stopping'
  // Back from the system's Settings: a permission given there takes the denied line away (the
  // switch stays as it is: the person turns it on)
  useFocusEffect(
    useCallback(() => {
      if (status !== 'denied') return
      getPermissionsAsync()
        .then((now) => now.granted && setStatus('off'))
        .catch(() => {})
    }, [status])
  )
  const title = ios
    ? t('Notifications while Capy is closed')
    : t('Stay connected in the background')
  const subtitle =
    status === 'starting'
      ? t('Turning on…')
      : status === 'stopping'
        ? t('Turning off…')
        : ios
          ? t('A notification for a new message or a call in your rooms')
          : t(
              'Capy keeps running when you leave it, so messages and calls reach you as notifications'
            )
  const change = (next: boolean) => {
    if (next) push.turnOn().catch(() => {})
    else push.turnOff().catch(() => {})
  }
  return (
    <>
      <GroupHeader>{ios ? t('While Capy is closed') : t('In the background')}</GroupHeader>
      <Group>
        <Cell
          icon={ios ? 'bell' : 'wifi'}
          title={title}
          subtitle={subtitle}
          right={
            <Switch
              value={available && (status === 'on' || status === 'starting')}
              onValueChange={change}
              label={title}
              disabled={!available || busy}
            />
          }
        />
      </Group>
      {status === 'denied' ? (
        <>
          <Note color={theme.danger} style={{ marginTop: 10 }}>
            {ios
              ? t(
                  'iOS doesn’t let Capy show notifications. Allow them in Settings → Capy → Notifications, then turn this on.'
                )
              : t(
                  'Android doesn’t let Capy show notifications. Allow them in Settings → Apps → Capy → Notifications, then turn this on.'
                )}
          </Note>
          <View style={{ paddingHorizontal: 20, marginTop: 8, flexDirection: 'row' }}>
            <Button small label={t('Open Settings')} onPress={() => Linking.openSettings()} />
          </View>
        </>
      ) : null}
      {status === 'error' ? (
        <Note color={theme.danger} style={{ marginTop: 10 }}>
          {ios
            ? t(
                'Capy couldn’t turn this on: the push service didn’t answer. Try again in a moment.'
              )
            : t('Capy couldn’t turn this on. Try again in a moment.')}
        </Note>
      ) : null}
      {!available ? (
        <Note color={theme.text4} style={{ marginTop: 10 }}>
          {ios
            ? t('This build of Capy can’t notify you while it is closed.')
            : t('This build of Capy can’t stay connected in the background.')}
        </Note>
      ) : ios ? (
        <>
          <Note style={{ marginTop: status === 'denied' || status === 'error' ? 8 : 10 }}>
            {t(
              'A new message or a call in a room of yours reaches this iPhone as a push with nothing readable in it: this iPhone writes the notification’s words. Muted rooms send none, secure rooms never do, and with the privacy screen on no notification names a room. With Do not disturb on they land silent in Notification Center: iOS doesn’t let an app drop a push.'
            )}
          </Note>
          <Note style={{ marginTop: 8 }}>
            {t(
              'Apple, Google (its Firebase carries the pushes to Apple) and Capy’s push service learn that this iPhone gets a push for some room, and when. They never learn what it says, who wrote it or which room.'
            )}
          </Note>
        </>
      ) : (
        <>
          <Note style={{ marginTop: status === 'denied' || status === 'error' ? 8 : 10 }}>
            {t(
              'Nothing goes to Google or any server: this phone listens to your rooms itself, as it does with Capy open. It uses more battery, and Android shows a notification while it runs. After a restart or a force stop, it starts again when you open Capy. Muted rooms post no notification, secure rooms never do, and with the privacy screen on no notification names a room.'
            )}
          </Note>
          {status === 'on' ? <BackgroundHelp /> : null}
        </>
      )}
    </>
  )
}

export default function Notifications() {
  const theme = useTheme()
  const reminder = String(usePref('meetingReminder'))
  const [picking, setPicking] = useState(false)
  useCloseOnBlur(() => setPicking(false))
  const lead = LEADS.find(([value]) => value === reminder) || LEADS[3]
  const status = push.usePushStatus()
  const on = status === 'on'
  const [bold, body] = stripWords(theme.ios, on, status !== 'unavailable')
  return (
    <Page title={t('Notifications')}>
      <Strip
        kind='accent'
        icon='info'
        style={{ marginHorizontal: 16, marginTop: 4, alignItems: 'flex-start' }}
      >
        <T size={13.5} color={theme.accent} lineHeight={19}>
          <T size={13.5} weight={700} color={theme.accent}>
            {bold}
          </T>{' '}
          {body}
        </T>
      </Strip>

      <PushGroup ios={theme.ios} />

      {/* nothing on a phone posts a message's banner yet, so no switch says it does (P12) */}
      <GroupHeader>{t('While Capy is open')}</GroupHeader>
      <Note>{t('Message banners aren’t on phones yet.')}</Note>

      <GroupHeader>{t('Quiet time')}</GroupHeader>
      <Group>
        <SwitchCell
          prefKey='dnd'
          icon='moon'
          title={t('Do not disturb')}
          subtitle={
            theme.ios && on
              ? t(
                  'Pause all notifications until you turn this off. One that comes while Capy is closed lands silent in Notification Center.'
                )
              : t('Pause all notifications until you turn this off')
          }
        />
        {/* what the switch sounds: a meeting's reminder and a call that rings (ring.ts), nothing else */}
        <SwitchCell
          prefKey='sound'
          icon='speaker'
          title={t('Sound')}
          subtitle={
            on
              ? theme.ios
                ? t('For meeting reminders, calls that ring and notifications while Capy is closed')
                : t(
                    'For meeting reminders, calls that ring and messages that arrive in the background'
                  )
              : t('For meeting reminders and calls that ring')
          }
        />
      </Group>

      {/* when a call can ring on this phone (0.0.3 item 10, the call area's state/ring.ts): while
          Capy runs; with it closed, iOS's push only says a call started (0.0.4 item 17) and
          Android rings while Stay connected keeps Capy awake; what silences it on each platform */}
      <GroupHeader>{t('Calls that ring')}</GroupHeader>
      <Note>
        {theme.ios
          ? on
            ? t(
                'A call rings on this iPhone only while Capy is open. With Capy closed, a notification says a call started, with the phone’s notification sound; Join is in Capy. Silent mode silences both. Capy can’t see a Focus, so turn on Do not disturb here to keep calls quiet.'
              )
            : t(
                'A call rings on this iPhone only while Capy is open; with Capy closed, nothing says a call started. Silent mode silences the ring. Capy can’t see a Focus, so turn on Do not disturb here to keep calls quiet.'
              )
          : on
            ? t(
                'A call rings while Capy is open, in a call or connected in the background; a notification then says who is in the call. The ring follows your phone’s sound, vibration and Do Not Disturb. After a restart or a force stop, nothing rings until you open Capy again.'
              )
            : t(
                'A call rings while Capy is open or in a call, and in the background only for as long as Android keeps Capy awake; a notification then says who is in the call. The ring follows your phone’s sound, vibration and Do Not Disturb. Stay connected in the background keeps Capy awake.'
              )}
      </Note>

      <GroupHeader>{t('Meetings')}</GroupHeader>
      <Group>
        <Cell
          icon='cal'
          title={t('Remind me')}
          subtitle={t('A reminder this phone sets itself, so it rings even with Capy closed')}
          value={lead[1]()}
          onPress={() => setPicking(true)}
        />
      </Group>

      <GroupHeader>{t('In a call')}</GroupHeader>
      <Group>
        <SwitchCell
          prefKey='keepCallInBackground'
          icon='phone'
          title={t('Keep the call when I leave Capy')}
          subtitle={
            theme.ios
              ? t('Shown in the Dynamic Island; the call keeps running')
              : t('A persistent notification keeps the call running')
          }
        />
      </Group>

      <ChoiceSheet
        visible={picking}
        title={t('Remind me')}
        options={LEADS.map(([value, label]) => ({ value, label: label() }))}
        value={lead[0]}
        onPick={(value) => set('meetingReminder', value)}
        onClose={() => setPicking(false)}
      />
    </Page>
  )
}
