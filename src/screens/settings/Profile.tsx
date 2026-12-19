/* global __DEV__ */
// Profile: your identity card, as the desktop's views/settings/profile.js shows it in the test
// release (renderer/css/simple.css: no #tag, no key and its Copy; the backup row stays). You as
// your rooms see you (avatar in your look, name, status line, backup and version), the five looks,
// a photo from the camera or the library cut to a square on this phone (src/lib/photo.ts), the
// nickname with its length check, the status line, your status (Active, Away, Busy, Automatic),
// and the backup. Save publishes the profile to every room ('set-profile'); nothing changes for
// others until then.
import { useEffect, useRef, useState } from 'react'
import { Pressable, View } from 'react-native'
import { useNavigation, useRoute } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Avatar, Button, Cell, Chip, Group, GroupHeader, Icon, Input, T } from '../../ui'
import { useTheme } from '../../theme/theme'
import { useMe } from '../../store/me'
import pkg from '../../../package.json'
import { t } from '../../i18n'
import * as bus from '../../worker/bus'
import { pickPhoto, type Photo } from '../../lib/photo'
import { backupCheckedAt, usePref } from './prefs'
import { useStatus } from './status'
import { StatusSheet, statusWord } from './StatusSheet'
import { Note, Page } from './parts/Page'
import { Tallest } from './parts/Fit'
import { Actions, showIOSActions, type Action } from './parts/Actions'
import { ago } from './parts/ago'
import { useCloseOnBlur } from './parts/blur'

const MIN_NAME = 3
const MAX_NAME = 24
const MAX_STATUS = 80
const LOOK_NAMES = () => [t('Lavender'), t('Mint'), t('Honey'), t('Sky'), t('Rose')]

type Draft = { name: string; look: number; status: string; photo: Photo | null | undefined }
type Check = { name: string; state: 'idle' | 'available' | 'short' | 'long' }

export default function Profile() {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<any>()
  const { me } = useMe()
  const status = useStatus()
  usePref('backupChecked')
  const [draft, setDraft] = useState<Draft>({ name: '', look: 0, status: '', photo: undefined })
  const [check, setCheck] = useState<Check>({ name: '', state: 'idle' })
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [photoProblem, setPhotoProblem] = useState<string | null>(null)
  const [picking, setPicking] = useState(false)
  const [acting, setActing] = useState(false)
  useCloseOnBlur(
    () => setPicking(false),
    () => setActing(false)
  )
  // Dev builds only: capy://dev/settings.Profile?devSheet=status opens the status sheet
  const devSheet = useRoute<any>().params?.devSheet
  useEffect(() => {
    if (__DEV__ && devSheet === 'status') setPicking(true)
  }, [devSheet])
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const meKey = me?.key

  // Start from what's saved, and again for another identity (log out, log in)
  useEffect(() => {
    if (!me) return
    setDraft({ name: me.name || '', look: me.look || 0, status: me.status || '', photo: undefined })
    setCheck({ name: me.name || '', state: 'idle' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meKey])

  useEffect(
    () =>
      bus.on((message) => {
        if (message.type !== 'name-check' || typeof message.name !== 'string') return
        const reason =
          message.reason === 'short' || message.reason === 'long' ? message.reason : null
        setCheck({ name: message.name, state: reason || 'available' })
      }),
    []
  )
  useEffect(() => () => clearTimeout(timer.current ?? undefined), [])

  if (!me) return <Page title={t('Profile')}>{null}</Page>

  const name = draft.name.trim() || me.name || t('You')
  const photoChanged = draft.photo !== undefined && (draft.photo === null ? !!me.photo : true)
  const photo = draft.photo === undefined ? me.photo : draft.photo ? draft.photo.url : null
  const dirty =
    draft.name.trim() !== (me.name || '') ||
    draft.look !== (me.look || 0) ||
    draft.status.trim() !== (me.status || '') ||
    photoChanged

  const nameState = (() => {
    const typed = draft.name.trim()
    if (typed === (me.name || '')) return 'yours'
    if ([...typed].length < MIN_NAME) return 'short'
    if ([...typed].length > MAX_NAME) return 'long'
    if (check.name === typed) return check.state === 'idle' ? 'checking' : check.state
    return 'checking'
  })()
  const canSave = dirty && !saving && (nameState === 'yours' || nameState === 'available')
  // Only a problem is said (the test release hides "Others see …", which names the #tag)
  const hint =
    nameState === 'short'
      ? t('At least 3 characters.')
      : nameState === 'long'
        ? t('Up to 24 characters.')
        : ' '
  const nameError = nameState === 'short' || nameState === 'long'

  function edit(next: Partial<Draft>) {
    setDraft((before) => ({ ...before, ...next }))
    setProblem(null)
  }

  function typeName(value: string) {
    edit({ name: value })
    clearTimeout(timer.current ?? undefined)
    const typed = value.trim()
    const length = [...typed].length
    if (typed === (me?.name || '') || length < MIN_NAME || length > MAX_NAME) return
    timer.current = setTimeout(() => bus.send({ type: 'check-name', name: typed }), 250)
  }

  async function takePhoto(from: 'library' | 'camera') {
    try {
      const made = await pickPhoto({ from })
      if (!made) return
      edit({ photo: made })
      setPhotoProblem(null)
    } catch (err) {
      setPhotoProblem(err instanceof Error ? err.message : t('Something went wrong. Try again.'))
    }
  }

  const photoActions: Action[] = [
    { label: t('Take a photo'), run: () => takePhoto('camera') },
    { label: t('Choose from library'), run: () => takePhoto('library') },
    ...(photo
      ? [
          {
            label: t('Remove photo'),
            destructive: true,
            run: () => {
              edit({ photo: null })
              setPhotoProblem(null)
            }
          }
        ]
      : [])
  ]
  const photoTitle = photo ? t('Change photo') : t('Upload a photo')

  function photoMenu() {
    if (!showIOSActions(undefined, photoActions)) setActing(true)
  }

  async function save() {
    if (!canSave || !me) return
    setSaving(true)
    const change: Record<string, unknown> = {
      name: draft.name.trim(),
      look: draft.look,
      status: draft.status.trim()
    }
    if (photoChanged) change.photo = draft.photo ? draft.photo.base64 : null
    const done = Promise.race([
      bus.once((message) => message.type === 'identity' && message.state === 'ready', 20000),
      bus.once((message) => message.type === 'error' && message.request === 'set-profile', 20000)
    ])
    bus.send({ type: 'set-profile', ...change })
    const result = await done.catch(() => ({
      type: 'error',
      message: 'Something went wrong. Try again.'
    }))
    setSaving(false)
    if (result.type === 'error') {
      setProblem(t("Couldn't save: {reason}", { reason: t(String(result.message || '')) }))
      return
    }
    setDraft((before) => ({ ...before, photo: undefined }))
    setSaved(true)
    setTimeout(() => setSaved(false), 1800)
  }

  function discard() {
    if (!me) return
    setDraft({ name: me.name || '', look: me.look || 0, status: me.status || '', photo: undefined })
    setProblem(null)
    setPhotoProblem(null)
  }

  const checkedAt = backupCheckedAt(me.key)
  const looks = LOOK_NAMES()
  const bar =
    dirty || saving || saved ? (
      <View
        accessibilityRole='summary'
        accessibilityLabel={t('Unsaved changes')}
        style={{
          borderTopWidth: 1,
          borderColor: theme.border,
          backgroundColor: theme.panel,
          paddingTop: 10,
          paddingBottom: insets.bottom + 10,
          paddingHorizontal: 16,
          gap: 8
        }}
      >
        <T size={13} color={problem ? theme.danger : saved ? theme.success : theme.text3}>
          {saved ? t('Saved. Your rooms see the new profile.') : problem || t('Unsaved changes')}
        </T>
        {saved ? null : (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button label={t('Discard')} onPress={discard} disabled={saving} style={{ flex: 1 }} />
            <Button
              label={saving ? t('Saving…') : t('Save changes')}
              kind='primary'
              onPress={save}
              disabled={!canSave}
              style={{ flex: 1 }}
            />
          </View>
        )}
      </View>
    ) : null

  return (
    <Page title={t('Profile')} footer={bar}>
      <View style={{ alignItems: 'center', gap: 6, paddingTop: 8, paddingHorizontal: 20 }}>
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={photo ? t('Change photo') : t('Upload a photo')}
          onPress={photoMenu}
        >
          <Avatar name={name} look={draft.look} photo={photo} size={96} />
          <View
            style={{
              position: 'absolute',
              bottom: 0,
              end: 0,
              width: 32,
              height: 32,
              borderRadius: 16,
              backgroundColor: theme.accent,
              borderWidth: 3,
              borderColor: theme.bg,
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <Icon name='camera' size={16} color={theme.onAccent} />
          </View>
        </Pressable>
        <T size={22} weight={800} align='center'>
          {name}
        </T>
        <T size={14} muted align='center'>
          {draft.status.trim() || t('No status yet')}
        </T>
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
          {checkedAt ? (
            <Chip label={t('Backup tested {time}', { time: ago(checkedAt) })} kind='ok' small />
          ) : (
            <Chip label={t('Backup not tested on this device')} kind='warn' small />
          )}
          <Chip label={'v' + pkg.version} mono small />
        </View>
        {photoProblem ? (
          <T size={13} color={theme.danger} align='center'>
            {photoProblem}
          </T>
        ) : null}
      </View>

      <GroupHeader>{t('Your look')}</GroupHeader>
      <Note>
        {photo
          ? t('The colour of your name and around your photo, in every room.')
          : t('The colour next to your name, in every room.')}
      </Note>
      <View
        accessibilityRole='radiogroup'
        accessibilityLabel={t('Your look')}
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          paddingHorizontal: 20,
          marginTop: 12
        }}
      >
        {looks.map((label, index) => {
          const on = index === draft.look
          return (
            <Pressable
              key={index}
              accessibilityRole='radio'
              accessibilityLabel={label}
              accessibilityState={{ checked: on }}
              onPress={() => edit({ look: index })}
              style={{
                padding: 3,
                borderRadius: 33,
                borderWidth: 2,
                borderColor: on ? theme.accent : 'transparent'
              }}
            >
              <View
                style={{
                  borderRadius: 30,
                  borderWidth: photo ? 3 : 0,
                  borderColor: theme.looks[index]
                }}
              >
                <Avatar name={name} look={index} photo={photo} size={photo ? 48 : 54} />
              </View>
            </Pressable>
          )
        })}
      </View>
      <Group>
        <Cell
          icon='image'
          title={photo ? t('Change photo') : t('A photo instead')}
          subtitle={
            photo
              ? t('Your rooms see this photo instead of the letter.')
              : t('Any picture, cut to a small square here. Your rooms see it, nobody else.')
          }
          chevron
          onPress={photoMenu}
        />
      </Group>

      <GroupHeader>{t('Name and status')}</GroupHeader>
      <View style={{ paddingHorizontal: 16, marginTop: 12, gap: 6 }}>
        <T size={13} weight={600} color={theme.text2}>
          {t('Nickname')}
        </T>
        <Input
          value={draft.name}
          onChangeText={typeName}
          maxLength={MAX_NAME + 8}
          autoCorrect={false}
          autoCapitalize='words'
          accessibilityLabel={t('Nickname')}
          style={nameError ? { borderColor: theme.danger } : undefined}
        />
        <Tallest
          shown={0}
          variants={[
            <T key='now' size={13} color={theme.danger} accessibilityLiveRegion='polite'>
              {hint}
            </T>,
            <T key='a' size={13}>
              {t('At least 3 characters.')}
            </T>,
            <T key='b' size={13}>
              {t('Up to 24 characters.')}
            </T>
          ]}
        />
        <T size={13} weight={600} color={theme.text2} style={{ marginTop: 8 }}>
          {t('Status')}
        </T>
        <Input
          value={draft.status}
          onChangeText={(value) => edit({ status: value })}
          maxLength={MAX_STATUS}
          placeholder={t('What are you up to?')}
          accessibilityLabel={t('Status')}
          right={
            <T size={12} mono faint>
              {[...draft.status].length + '/' + MAX_STATUS}
            </T>
          }
        />
      </View>
      <Group style={{ marginTop: 16 }}>
        <Cell
          icon='clock'
          title={t('Your status')}
          subtitle={t('What people in your rooms see next to your name.')}
          value={statusWord(status.now)}
          chevron
          onPress={() => setPicking(true)}
        />
      </Group>

      <Group style={{ marginTop: 24 }}>
        <Cell
          icon='key'
          title={t('Your 24 words are your account')}
          subtitle={
            checkedAt
              ? t('You tested your words {time}.', { time: ago(checkedAt) })
              : t('Write them on paper and test them, so you never lose this identity.')
          }
          right={
            checkedAt ? (
              <Chip label={t('Checked')} kind='ok' small />
            ) : (
              <Chip label={t('Not checked')} kind='warn' small />
            )
          }
          chevron
          onPress={() => navigation.navigate('settings.Recovery')}
        />
      </Group>
      <StatusSheet visible={picking} onClose={() => setPicking(false)} />
      <Actions
        visible={acting}
        title={photoTitle}
        actions={photoActions}
        onClose={() => setActing(false)}
      />
    </Page>
  )
}
