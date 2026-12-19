// M2·a / M2·b · Settings → Devices (5.0, 1.0.12 16.1; the desktop's settings/devices.js): the
// devices your account is on, each with only what is truly known (device-facts): the name and
// platform it gave of itself, when it was added and from where, when it last wrote that it was open
// (an hourly mark, never "online"), whether it keeps the 24 words. New devices are added from the
// device that keeps the words (Add a device, AddDevice.tsx); any device removes another. A row
// opens its sheet (M3·a: the facts, each with where it comes from, and the red row apart: no swipe
// to delete, the wrong speed for an act that signs out a computer); the red row opens the confirm
// with the desktop's honest bodies (M3·b a linked device, M3·c the words device with its tick). This
// phone's own row reads "Log out and erase" on a linked phone (M3·e), "Log out" on the words one.
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import {
  Button,
  CapySays,
  Cell,
  Chip,
  Group,
  GroupHeader,
  Hero,
  Icon,
  Input,
  MenuRow,
  Sheet,
  T
} from '../../ui'
import { useTheme } from '../../theme/theme'
import { t, rtl } from '../../i18n'
import * as bus from '../../worker/bus'
import { useDevices, unopened, labelWith, renameDevice, type Device } from './deviceList'
import { TEXT, fitsLimit } from '../../lib/limits'
import { Card, Page } from './parts/Page'
import { ConfirmSheet } from './parts/ConfirmSheet'
import { ago } from './parts/ago'
import { useCloseOnBlur } from './parts/blur'
import { LogoutSheet } from './parts/Logout'
import { dateOf, platformName } from '../onboarding/linking'
import { useDevPress } from '../../dev/press'

const HOUR = 60 * 60 * 1000

// A phone, a Mac or a laptop, a Windows or Linux computer
export function deviceTile(platform: string) {
  if (platform === 'ios' || platform === 'android') return 'smartphone'
  if (platform === 'win32' || platform === 'linux') return 'monitor'
  return 'laptop'
}

// "Open now" (this phone), "Open in the last hour", "Last open 3 days ago", or nothing for a
// device that was added and never opened (its pill says so)
export function openText(device: Device, now = Date.now()) {
  if (device.me) return t('Open now')
  if (!device.opened || device.seen === null) return ''
  if (now - device.seen < HOUR) return t('Open in the last hour')
  return t('Last open {when}', { when: ago(device.seen) })
}

// "macOS · Added 12 Oct 2026 from Daniel’s iPhone · Open in the last hour"
export function lineOf(device: Device) {
  const date = dateOf(device.at)
  const added = device.by
    ? t('Added {date} from {name}', { date, name: device.by })
    : t('Added {date}', { date })
  return [platformName(device.platform), added, openText(device)].filter(Boolean).join(' · ')
}

// This phone's row first, then the others oldest first
function ordered(list: Device[]) {
  return [
    ...list.filter((d) => d.me),
    ...list.filter((d) => !d.me).sort((a, b) => (a.at || 0) - (b.at || 0))
  ]
}

// What the remove confirm says of a device: a 1.0.12 one is signed out and erases itself, an older
// one forgets the words and keeps its data; one that keeps the words gets the warning and the tick
function removeTextOf(device: Device) {
  const name = device.name || t('Unnamed device')
  const body = device.current
    ? t(
        '{name} is signed out of your account. Your devices stop taking anything it sends and stop giving it the keys to new messages. The next time it connects, Capy on it erases what it kept of your account. Until then, and for good if it never connects, what it already has stays on it.',
        { name }
      )
    : t(
        '{name} stops writing to your account and your rooms. The next time it connects it forgets your 24 words; what it kept stays on it. It still knows your words until then.',
        { name }
      )
  if (!device.words) return { body, warning: null, check: null }
  return {
    body,
    warning: t(
      '{name} keeps your 24 words. Removed, it forgets them. If you don’t have them on paper, nobody can add devices or recover your account after this.',
      { name }
    ),
    check: t('I have my 24 words on paper')
  }
}

export default function Devices() {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const devices = useDevices()
  const [open, setOpen] = useState<Device | null>(null)
  const [removing, setRemoving] = useState<Device | null>(null)
  const [gone, setGone] = useState<Set<string>>(new Set()) // removals sent, until the list says
  const [cleaning, setCleaning] = useState(false)
  const [leaving, setLeaving] = useState(false)
  useCloseOnBlur(
    () => setOpen(null),
    () => setRemoving(null),
    () => setCleaning(false),
    () => setLeaving(false)
  )

  const list = ordered(devices || [])
  const never = unopened(list)
  const mine = list.find((device) => device.me)
  const keeper = list.find((device) => device.words && !device.me) || null
  const addState = mine?.words ? 'words' : keeper ? 'linked' : 'none'
  const count = list.length

  return (
    <Page title={t('Devices')}>
      <Hero
        icon='devices'
        title={
          count === 1
            ? t('Your account on 1 device.')
            : t('Your account on {count} devices.', { count })
        }
        line={t('Any of your devices can remove another. Only the one with the words adds them.')}
      />

      <GroupHeader>{t('Logged in') + (devices ? ' · ' + count : '')}</GroupHeader>
      <Group>
        {list.map((device, index) => (
          <DeviceRow
            key={device.key || 'device-' + index}
            device={device}
            removing={gone.has(device.key)}
            onPress={device.key ? () => setOpen(device) : undefined}
          />
        ))}
      </Group>
      {/* keeps its place whether or not there are any (10.8): it only turns off and goes quiet */}
      <View
        style={{ paddingHorizontal: 16, marginTop: 10, opacity: never.length > 0 ? 1 : 0 }}
        pointerEvents={never.length > 0 ? 'auto' : 'none'}
        accessibilityElementsHidden={never.length === 0}
        importantForAccessibility={never.length > 0 ? 'auto' : 'no-hide-descendants'}
      >
        <Button
          small
          label={t('Remove the ones never opened')}
          disabled={never.length === 0}
          onPress={() => setCleaning(true)}
          style={{ alignSelf: 'flex-start' }}
        />
      </View>

      <GroupHeader>{t('Add a device')}</GroupHeader>
      <Card style={{ marginTop: 8, gap: 12 }}>
        <T size={14} color={theme.text2} lineHeight={20} style={{ minHeight: 40 }}>
          {addState === 'words'
            ? t(
                'Made here, on the device that keeps your 24 words: a link or a code the new device uses once, within 10 minutes. You accept it here.'
              )
            : addState === 'linked'
              ? t('New devices are added from {name}, the device that keeps your 24 words.', {
                  name: keeper?.name || ''
                })
              : t(
                  'New devices are added from the device that keeps your 24 words. If you don’t have it any more, use Recovery on the new device.'
                )}
        </T>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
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
            <Icon name='qr' size={20} color={theme.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <T size={15} weight={600}>
              {t('Show a code or a link')}
            </T>
            <T size={13} muted lineHeight={18} style={{ minHeight: 36 }}>
              {t('On the new device: I already use Capy → Link to my account.')}
            </T>
          </View>
        </View>
        <Button
          kind='primary'
          wide
          icon='plus'
          label={t('Add a device')}
          disabled={addState !== 'words'}
          onPress={() => navigation.navigate('settings.AddDevice')}
        />
      </Card>

      <CapySays style={{ marginTop: 14 }}>
        {addState === 'words'
          ? t(
              'Only this device adds devices: it keeps your 24 words. Remove one from any device, this one included.'
            )
          : t(
              'Only the device that keeps the words adds devices. To add one, open Settings → Devices there.'
            )}
      </CapySays>

      <DeviceSheet
        // the list's own copy, so a rename (or anything else the worker says again) shows here too
        device={open ? (devices || []).find((device) => device.key === open.key) || open : null}
        onClose={() => setOpen(null)}
        onRemove={(device) => {
          setOpen(null)
          if (device.me) setLeaving(true)
          else setRemoving(device)
        }}
      />
      {removing ? (
        <ConfirmSheet
          visible
          title={t('Remove {name}?', { name: removing.name || t('Unnamed device') })}
          body={[removeTextOf(removing).body]}
          warning={removeTextOf(removing).warning}
          check={removeTextOf(removing).check}
          foot={t(
            'A room’s key can’t be changed, so a copy of Capy changed to ignore this could still see what your rooms keep besides messages (names, members, tasks, meetings, transcripts).'
          )}
          confirmLabel={t('Remove device')}
          danger
          onClose={() => setRemoving(null)}
          onConfirm={() => {
            bus.send({ type: 'remove-device', key: removing.key })
            setGone(new Set([...gone, removing.key]))
            setRemoving(null)
          }}
        />
      ) : null}
      <ConfirmSheet
        visible={cleaning}
        title={
          never.length === 1
            ? t('Remove the device that never opened?')
            : t('Remove the {count} devices that never opened?', { count: never.length })
        }
        body={[
          t(
            'They were let in and have not opened your account since. They stop writing to it, and log out the next time they connect.'
          ),
          t(
            'This device stays. A device you just added that has not opened yet is removed too: add it again from the device that keeps your 24 words.'
          )
        ]}
        confirmLabel={t('Remove them')}
        danger
        onClose={() => setCleaning(false)}
        onConfirm={() => {
          setCleaning(false)
          bus.send({ type: 'remove-unopened-devices' })
        }}
      />
      <LogoutSheet visible={leaving} keeper={keeper} onClose={() => setLeaving(false)} />
    </Page>
  )
}

// A device's row: its tile from the platform, the name and its pills as text, the two-line line
function DeviceRow({
  device,
  removing,
  onPress
}: {
  device: Device
  removing: boolean
  onPress?: () => void
}) {
  const theme = useTheme()
  const name = device.name || t('Unnamed device')
  // Dev builds: capy://dev/press?label=Device <name> (src/dev/press.ts)
  useDevPress('Device ' + name, onPress)
  const pills = [
    device.me ? <Chip key='me' label={t('This device')} kind='accent' small /> : null,
    device.words ? <Chip key='words' label={t('Keeps your 24 words')} kind='ok' small /> : null,
    !device.opened && !device.me ? (
      <Chip key='new' label={t('Added, not opened yet')} kind='warn' small />
    ) : null,
    removing ? <Chip key='going' label={t('Removing…')} small /> : null
  ].filter(Boolean)
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={[name, lineOf(device)].join(', ')}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 60,
        paddingVertical: 10,
        paddingHorizontal: theme.android ? 20 : 16,
        backgroundColor: pressed ? theme.btn2BgActive : theme.ios ? theme.surface : 'transparent'
      })}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: theme.android ? 18 : 10,
          backgroundColor: device.me ? theme.accentSoft : theme.surface2,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <Icon
          name={deviceTile(device.platform)}
          size={20}
          color={device.me ? theme.accent : theme.text2}
        />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <T size={16} weight={600} numberOfLines={1} style={{ flexShrink: 1 }}>
            {name}
          </T>
          {pills}
        </View>
        <T size={13} muted lineHeight={18} style={{ minHeight: 36 }} numberOfLines={2}>
          {lineOf(device)}
        </T>
      </View>
      {onPress ? <Icon name={rtl ? 'chev-l' : 'chev-r'} size={20} color={theme.text4} /> : null}
    </Pressable>
  )
}

// M3·a · A device's sheet: what is truly known of it, each fact with where it comes from, and the
// red row apart (Remove device, or for this phone Log out and erase / Log out)
function DeviceSheet({
  device,
  onClose,
  onRemove
}: {
  device: Device | null
  onClose: () => void
  onRemove: (device: Device) => void
}) {
  const theme = useTheme()
  const [renaming, setRenaming] = useState(false)
  // Dev builds: the sheet's red row (src/dev/press.ts)
  useDevPress('Sheet ' + t('Remove device'), device ? () => onRemove(device) : null)
  if (!device) return null
  if (renaming) {
    return <RenameSheet device={device} onClose={() => setRenaming(false)} />
  }
  const opened = openText(device)
  const fact = (icon: string, title: string, sub: string) => (
    <View
      accessible
      accessibilityLabel={title + ', ' + sub}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 52,
        paddingHorizontal: 12,
        paddingVertical: 8
      }}
    >
      <Icon name={icon} size={22} color={theme.text2} />
      <View style={{ flex: 1 }}>
        <T size={16} weight={500}>
          {title}
        </T>
        <T size={13} muted>
          {sub}
        </T>
      </View>
    </View>
  )
  const leaveLabel = device.me
    ? device.words
      ? t('Log out')
      : t('Log out and erase')
    : t('Remove device')
  return (
    <Sheet visible onClose={onClose} scroll>
      <View style={{ gap: 6, paddingBottom: 6 }}>
        <T size={20} weight={700} style={{ marginHorizontal: 4 }} accessibilityRole='header'>
          {device.name || t('Unnamed device')}
        </T>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginHorizontal: 4 }}>
          {device.me ? <Chip label={t('This device')} kind='accent' small /> : null}
          {device.words ? <Chip label={t('Keeps your 24 words')} kind='ok' small /> : null}
          {device.linked ? <Chip label={t('Linked device')} small /> : null}
        </View>
        {fact(
          deviceTile(device.platform),
          platformName(device.platform) || t('Unnamed device'),
          t('What the device said when it was added')
        )}
        {fact(
          'cal',
          t('Added {date}', { date: dateOf(device.at) }),
          device.by ? t('added from {name}', { name: device.by }) : t('From its own 24 words')
        )}
        {opened
          ? fact(
              'clock',
              opened,
              t('From the hourly mark it writes; Capy never says “online” here')
            )
          : null}
        {/* 1.0.12 device codes: a name of your own, shown with the code; only a worker that
            sends codes takes it */}
        {device.code ? (
          <MenuRow
            item={{
              icon: 'pencil',
              label: t('Rename'),
              hint: device.nickname ? labelWith(device, '', t('Device')) : undefined,
              run: () => setRenaming(true)
            }}
          />
        ) : null}
        <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 4 }} />
        <Pressable
          accessibilityRole='button'
          onPress={() => onRemove(device)}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            minHeight: 52,
            paddingHorizontal: 12,
            borderRadius: 12,
            backgroundColor: pressed ? theme.btnDangerBgActive : 'transparent'
          })}
        >
          <Icon name={device.me ? 'logout' : 'trash'} size={22} color={theme.danger} />
          <T size={16} weight={500} color={theme.danger}>
            {leaveLabel}
          </T>
        </Pressable>
        <Button kind='quiet' wide label={t('Close')} onPress={onClose} style={{ marginTop: 6 }} />
      </View>
    </Sheet>
  )
}

// Rename a device (1.0.12; the desktop's settings/device-rename.js): a name of your own, at most
// 40 characters, shown with its code ("Work phone · i1hp55"); empty, it goes back to its type. The
// worker signs it in your account, where only your devices read it. The line under the field says
// how it will show
function RenameSheet({ device, onClose }: { device: Device; onClose: () => void }) {
  const theme = useTheme()
  const [name, setName] = useState(device.nickname)
  const clean = name.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()
  const fits = clean === '' || fitsLimit(clean, TEXT.deviceName)
  const ok = fits && clean !== device.nickname
  const save = () => {
    if (!ok) return
    renameDevice(device.key, clean)
    onClose()
  }
  return (
    <Sheet visible onClose={onClose}>
      <View style={{ gap: 10, paddingHorizontal: 4, paddingBottom: 6 }}>
        <T size={20} weight={700} lineHeight={26} accessibilityRole='header'>
          {t('Rename this device')}
        </T>
        <T size={14.5} color={theme.text2} lineHeight={20}>
          {t('Your devices show this name with the device’s code. Only your devices see it.')}
        </T>
        <Input
          value={name}
          onChangeText={setName}
          autoFocus
          autoCorrect={false}
          placeholder={labelWith(device, '', t('Device')).split(' · ')[0]}
          accessibilityLabel={t('Name')}
          limit={TEXT.deviceName}
          hint={t('Shows as {name}', { name: labelWith(device, clean, t('Device')) })}
          returnKeyType='done'
          onSubmitEditing={save}
        />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label={t('Cancel')} kind='quiet' onPress={onClose} style={{ flex: 1 }} shrink />
          <Button
            label={t('Save')}
            kind='primary'
            disabled={!ok}
            onPress={save}
            style={{ flex: 1 }}
            shrink
          />
        </View>
      </View>
    </Sheet>
  )
}
