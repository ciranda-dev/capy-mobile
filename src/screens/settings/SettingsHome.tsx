import { useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import {
  Avatar,
  Cell,
  Chip,
  Group,
  GroupHeader,
  Icon,
  LargeTitle,
  Screen,
  T,
  TopBar
} from '../../ui'
import { useTheme } from '../../theme/theme'
import { useMe } from '../../store/me'
import { useCalendars } from '../../store/calendars'
import { t, rtl } from '../../i18n'
import * as bus from '../../worker/bus'
import pkg from '../../../package.json'
import { backupCheckedAt, usePref } from './prefs'
import { useStatus } from './status'
import { useDevices } from './deviceList'
import { useFeedback } from './feedback'
import { useUpdate } from './update'
import { StatusSheet, statusWord } from './StatusSheet'
import { LogoutSheet } from './parts/Logout'
import { ago } from './parts/ago'
import { useCloseOnBlur } from './parts/blur'
import { useDevPress } from '../../dev/press'
import { native as watchNative } from '../../watch/native'
import { extension } from '../../extension'

const watchable = watchNative !== null

export default function SettingsHome() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<any>()
  const { me } = useMe()
  const status = useStatus()
  const devices = useDevices()
  const feedback = useFeedback()
  const update = useUpdate()
  const calendars = useCalendars().calendars.length
  usePref('backupChecked')
  const [picking, setPicking] = useState(false)
  useDevPress(t('Your status'), () => setPicking(true))
  const [leaving, setLeaving] = useState(false)
  useCloseOnBlur(
    () => setPicking(false),
    () => setLeaving(false)
  )

  const go = (name: string) => () => navigation.navigate(name)
  const checked = me ? backupCheckedAt(me.key) : null
  const deviceCount = devices ? devices.length : null
  const about = [
    'Capy ' + pkg.version,
    update.state === 'ready' || update.state === 'applying'
      ? t('update ready')
      : update.state === 'store'
        ? t('Update waiting')
        : null
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <Screen>
      {theme.android ? <TopBar title={t('Settings')} /> : null}
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
        <LargeTitle>{t('Settings')}</LargeTitle>
        {me ? (
          <Group style={{ marginTop: theme.ios ? 4 : 0 }}>
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={[
                t('Profile'),
                me.name || t('You'),
                statusWord(status.now),
                checked
                  ? t('Backup tested {time}', { time: ago(checked) })
                  : t('Backup not tested on this device')
              ].join(', ')}
              onPress={go('settings.Profile')}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 14,
                paddingVertical: 14,
                paddingHorizontal: theme.android ? 20 : 16,
                backgroundColor: pressed
                  ? theme.rowPressed
                  : theme.ios
                    ? theme.surface
                    : 'transparent'
              })}
            >
              <Pressable
                accessibilityRole='button'
                accessibilityLabel={t('Your status')}
                onPress={() => setPicking(true)}
                hitSlop={6}
              >
                <Avatar
                  name={me.name}
                  look={me.look}
                  photo={me.photo}
                  size={64}
                  presence={status.now}
                  background={theme.ios ? theme.surface : theme.bg}
                />
              </Pressable>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <T size={18} weight={700} numberOfLines={1}>
                  {me.name || t('You')}
                </T>
                <T size={14} mono muted numberOfLines={1}>
                  {[me.tag ? '#' + me.tag : null, 'v' + pkg.version, statusWord(status.now)]
                    .filter(Boolean)
                    .join(' · ')}
                </T>
                <View style={{ marginTop: 4, opacity: me.words ? 1 : 0 }}>
                  {checked ? (
                    <Chip
                      label={t('Backup tested {time}', { time: ago(checked) })}
                      kind='ok'
                      small
                    />
                  ) : (
                    <Chip label={t('Backup not tested on this device')} kind='warn' small />
                  )}
                </View>
              </View>
              <Icon name={rtl ? 'chev-l' : 'chev-r'} size={18} color={theme.text4} />
            </Pressable>
          </Group>
        ) : null}

        <GroupHeader>{t('Account')}</GroupHeader>
        <Group>
          <Cell
            icon='key'
            title={t('Recovery words')}
            subtitle={me && !me.words ? t('They aren’t on this device.') : t('Your 24 words')}
            chevron
            onPress={go('settings.Recovery')}
          />
          <Cell
            icon='device'
            title={t('Devices')}
            subtitle={t("Where you're logged in")}
            value={deviceCount === null ? undefined : String(deviceCount)}
            chevron
            onPress={go('settings.Devices')}
          />
          {watchable ? (
            <Cell
              icon='smartphone'
              title={t('Apple Watch')}
              subtitle={t('Your rooms on your wrist')}
              chevron
              onPress={go('settings.Watch')}
            />
          ) : null}
        </Group>

        {extension?.SettingsGroup ? <extension.SettingsGroup /> : null}

        <GroupHeader>{t('Preferences')}</GroupHeader>
        <Group>
          <Cell
            icon='paint'
            title={t('Appearance')}
            subtitle={t('Theme, accent, language')}
            chevron
            onPress={go('settings.Appearance')}
          />
          <Cell
            icon='bell'
            title={t('Notifications')}
            subtitle={t('While Capy is open')}
            chevron
            onPress={go('settings.Notifications')}
          />
          <Cell
            icon='shield'
            title={t('Privacy & security')}
            subtitle={t('Receipts, typing, lock')}
            chevron
            onPress={go('settings.Privacy')}
          />
          <Cell
            icon='mic'
            title={t('Audio & video')}
            subtitle={t('Microphone, camera and speaker')}
            chevron
            onPress={go('settings.Media')}
          />
          <Cell
            icon='ai'
            title={t('Notes & AI')}
            subtitle={t('Transcription on this phone')}
            chevron
            onPress={go('settings.Notes')}
          />
          <Cell
            icon='cal'
            title={t('Calendar')}
            subtitle={t('Your busy times')}
            value={calendars > 0 ? String(calendars) : undefined}
            chevron
            onPress={go('settings.Calendar')}
          />
          <Cell
            icon='globe'
            title={t('Network')}
            subtitle={t('Connection and peers')}
            chevron
            onPress={go('settings.Network')}
          />
        </Group>

        <Group style={{ marginTop: theme.ios ? 24 : 16 }}>
          {feedback.ready ? (
            <Cell icon='help' title={t('Help & feedback')} chevron onPress={go('settings.Help')} />
          ) : null}
          <Cell
            icon='info'
            title={t('About')}
            subtitle={about}
            chevron
            onPress={go('settings.About')}
          />
        </Group>

        <Group style={{ marginTop: theme.ios ? 24 : 16, marginBottom: 12 }}>
          <Cell
            icon='logout'
            title={me?.words === false ? t('Log out and erase') : t('Log out')}
            subtitle={
              me?.words === false
                ? t('Destroys this phone’s keys, then everything it kept of you')
                : t('Your rooms stay here')
            }
            danger
            onPress={() => setLeaving(true)}
          />
        </Group>
      </ScrollView>

      <StatusSheet visible={picking} onClose={() => setPicking(false)} />
      <LogoutSheet
        visible={leaving}
        keeper={(devices || []).find((device) => device.words && !device.me) || null}
        onClose={() => setLeaving(false)}
      />
    </Screen>
  )
}
