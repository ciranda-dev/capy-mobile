/* global __DEV__ */
import { useEffect, useRef, useState } from 'react'
import { Linking, Platform, Pressable, ScrollView, View } from 'react-native'
import { StackActions, useNavigation, useRoute } from '@react-navigation/native'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import * as Haptics from 'expo-haptics'
import {
  Button,
  Chip,
  Group,
  GroupHeader,
  Icon,
  Input,
  Screen,
  Segmented,
  Strip,
  T,
  TopBar,
  useCameraZoom,
  ZoomButtons
} from '../../ui'
import { useTheme } from '../../theme/theme'
import { t } from '../../i18n'
import * as rooms from '../../store/rooms'
import { MAX_NAME, openContactLink } from './actions'
import { checkInvite, contactLinkOf, parseInvite } from '../../lib/invite'
import { takeFailure } from './Landing'
import { Glyph } from './parts/Glyph'
import { extension } from '../../extension'
import { CAPACITIES } from './lib/capacity'

const SHADE = 'rgba(0,0,0,0.55)'

type Mode = 'create' | 'join'

export function NewRoomScreen() {
  const navigation = useNavigation<any>()
  const route = useRoute<any>()
  const params = route.params || {}
  const [mode, setMode] = useState<Mode>(params.mode === 'join' ? 'join' : 'create')
  return (
    <Screen>
      <TopBar
        back={t('Rooms')}
        title={mode === 'join' ? t('Join a room') : t('New room')}
        actions={<CancelAction onPress={() => navigation.goBack()} />}
      />
      <Segmented
        value={mode}
        onChange={(value) => setMode(value as Mode)}
        options={[
          { value: 'create', label: t('New room') },
          { value: 'join', label: t('Join a room') }
        ]}
      />
      {mode === 'create' ? (
        <Create secure={params.secure === true || params.secure === '1'} />
      ) : (
        <Join
          invite={typeof params.invite === 'string' ? params.invite : ''}
          failed={!!params.failed}
          start={__DEV__ && params.start === '1'}
        />
      )}
    </Screen>
  )
}

function CancelAction({ onPress }: { onPress: () => void }) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole='button'
      onPress={onPress}
      hitSlop={8}
      style={{ paddingHorizontal: 6 }}
    >
      <T weight={600} color={theme.accent}>
        {t('Cancel')}
      </T>
    </Pressable>
  )
}

function Create({ secure: startSecure }: { secure: boolean }) {
  const theme = useTheme()
  const [name, setName] = useState('')
  const [secure, setSecure] = useState(startSecure)
  const [capacity, setCapacity] = useState(2)
  const [error, setError] = useState('')
  const creating = rooms.creating()
  rooms.useRevision()
  useEffect(
    () =>
      rooms.onEvent((event) => {
        if (event.type === 'create-failed') setError(t("Couldn't create the room. Try again."))
      }),
    []
  )
  const clean = name.trim()
  const submit = () => {
    if (!clean || creating) return
    setError('')
    rooms.create(clean, secure ? { secure: true, capacity } : {})
  }
  return (
    <ScrollView keyboardShouldPersistTaps='handled' contentContainerStyle={{ paddingBottom: 32 }}>
      <GroupHeader>{t('Room name')}</GroupHeader>
      <Input
        value={name}
        onChangeText={(text) => {
          setName(text.slice(0, MAX_NAME))
          setError('')
        }}
        placeholder={t('e.g. Weekly sync')}
        accessibilityLabel={t('Room name')}
        maxLength={MAX_NAME}
        autoFocus
        editable={!creating}
        returnKeyType='done'
        onSubmitEditing={submit}
        style={{ marginHorizontal: 16 }}
      />
      <GroupHeader>{t('Kind')}</GroupHeader>
      <Group>
        <KindCell
          icon='rooms'
          title={t('Room')}
          line={t('Messages, calls, files, meetings and notes. Stays until you leave it.')}
          on={!secure}
          onPress={() => setSecure(false)}
        />
        <KindCell
          icon='lock'
          danger
          title={t('Secure room')}
          line={t(
            '2 to 16 people, chat and one call, then erased with no choice. No files, transcripts, minutes or AI.'
          )}
          on={secure}
          onPress={() => setSecure(true)}
        />
      </Group>
      {secure ? (
        <>
          <GroupHeader>{t('Maximum people')}</GroupHeader>
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: 8,
              marginHorizontal: 16,
              marginTop: 4
            }}
            accessibilityRole='radiogroup'
          >
            {CAPACITIES.map((n) => (
              <Pressable
                key={n}
                accessibilityRole='radio'
                accessibilityState={{ selected: capacity === n }}
                accessibilityLabel={
                  n === 2 ? t('2 people: you and one other') : t('{count} people', { count: n })
                }
                onPress={() => setCapacity(n)}
                hitSlop={4}
              >
                <View
                  style={{
                    minWidth: 44,
                    height: 40,
                    borderRadius: 999,
                    alignItems: 'center',
                    justifyContent: 'center',
                    paddingHorizontal: 12,
                    backgroundColor: capacity === n ? theme.accentSoft : theme.surface2,
                    borderWidth: 1,
                    borderColor: capacity === n ? theme.accentBorder : theme.border
                  }}
                >
                  <T
                    size={15}
                    weight={600}
                    mono
                    color={capacity === n ? theme.accent : theme.text2}
                  >
                    {String(n)}
                  </T>
                </View>
              </Pressable>
            ))}
          </View>
          <T size={13} muted style={{ marginHorizontal: 20, marginTop: 8 }}>
            {capacity === 2
              ? t('2 people: you and one other')
              : t('{count} people', { count: capacity })}
          </T>
          {capacity > 8 ? (
            <T size={13} muted style={{ marginHorizontal: 20, marginTop: 4 }}>
              {t(
                'More than 8 people: everyone in it needs Capy 1.0.15 or later on a computer, or 0.1.2 or later on a phone. An older Capy is refused.'
              )}
            </T>
          ) : null}
          <Strip
            kind='warn'
            icon='warn'
            style={{ marginHorizontal: 16, marginTop: 12, marginBottom: 0 }}
          >
            {Platform.OS === 'ios'
              ? t('Capy asks iOS to keep it out of screenshots and hides it in the app switcher.')
              : t('Screenshots and screen recording are blocked while it’s open.')}
          </Strip>
          <T size={13} muted style={{ marginHorizontal: 20, marginTop: 12 }}>
            {t(
              'Erased when its call ends; if the call never happens, a day after it was made; by its owner; by a log out.'
            ) +
              ' ' +
              t('Someone in it can still photograph their screen.')}
          </T>
        </>
      ) : null}
      {error ? (
        <T
          size={13}
          color={theme.danger}
          style={{ marginHorizontal: 20, marginTop: 12 }}
          accessibilityRole='alert'
        >
          {error}
        </T>
      ) : null}
      <View style={{ paddingHorizontal: 20, marginTop: 14 }}>
        <Button
          wide
          kind='primary'
          label={creating ? t('Creating…') : secure ? t('Create secure room') : t('Create room')}
          disabled={!clean || creating}
          onPress={submit}
        />
      </View>
      {extension?.NewRoomGroup ? <extension.NewRoomGroup /> : null}
    </ScrollView>
  )
}

function KindCell({
  icon,
  title,
  line,
  on,
  danger,
  onPress
}: {
  icon: string
  title: string
  line: string
  on: boolean
  danger?: boolean
  onPress: () => void
}) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole='radio'
      accessibilityState={{ selected: on }}
      accessibilityLabel={title + ', ' + line}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: theme.android ? 14 : 10,
        paddingHorizontal: theme.android ? 20 : 16,
        backgroundColor: pressed ? theme.rowPressed : theme.ios ? theme.surface : 'transparent'
      })}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: theme.android ? 18 : 10,
          backgroundColor: danger ? theme.dangerSoft : theme.surface2,
          alignItems: 'center',
          justifyContent: 'center'
        }}
      >
        <Icon name={icon} size={18} color={danger ? theme.danger : theme.text2} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight={600}>{title}</T>
        <T size={13} muted style={{ marginTop: 1 }}>
          {line}
        </T>
      </View>
      <Check on={on} />
    </Pressable>
  )
}

export function Check({ on }: { on: boolean }) {
  const theme = useTheme()
  return (
    <View
      style={{
        width: 24,
        height: 24,
        borderRadius: theme.ios ? 12 : 7,
        borderWidth: 2,
        borderColor: on ? theme.accent : theme.borderMuted,
        backgroundColor: on ? theme.accent : 'transparent',
        alignItems: 'center',
        justifyContent: 'center'
      }}
    >
      {on ? <Icon name='check' size={14} color={theme.onAccent} strokeWidth={2.4} /> : null}
    </View>
  )
}

function Join({
  invite: given,
  failed,
  start: startNow
}: {
  invite: string
  failed: boolean
  start: boolean
}) {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const [invite, setInvite] = useState(given)
  const [problem, setProblem] = useState('')
  const joining = rooms.useJoining()
  useEffect(() => {
    if (!failed) return
    const why = takeFailure()
    if (why) {
      setInvite(why.invite)
      setProblem(why.message)
    }
  }, [failed])
  const found = checkInvite(invite)
  const ok = found.state === 'ok'
  const hint =
    found.state === 'empty'
      ? { text: t('Capy invites are 106 letters and digits.'), tone: 'muted' as const }
      : found.state === 'alphabet'
        ? {
            text: t("That isn't a Capy invite: it has characters invites never use."),
            tone: 'error' as const
          }
        : found.state === 'length'
          ? {
              text: t('{count} of {total} characters. Check you copied all of it.', {
                count: found.count,
                total: found.total
              }),
              tone: 'muted' as const
            }
          : { text: t('Looks like an invite.'), tone: 'ok' as const }

  const start = (text: string) => {
    const clean = parseInvite(text)
    if (!clean) return
    if (rooms.joining()) {
      navigation.dispatch(StackActions.replace('rooms.Waiting'))
      return
    }
    rooms.join(clean)
    navigation.dispatch(StackActions.replace('rooms.Waiting'))
  }
  useEffect(() => {
    if (startNow) start(given)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const paste = async () => {
    try {
      const text = await Clipboard.getStringAsync()
      if (text) {
        setInvite(text.trim())
        setProblem('')
      }
    } catch {}
  }
  return (
    <ScrollView keyboardShouldPersistTaps='handled' contentContainerStyle={{ paddingBottom: 32 }}>
      {joining ? (
        <Strip kind='accent' style={{ marginHorizontal: 16, marginTop: 12, marginBottom: 0 }}>
          <Pressable
            accessibilityRole='button'
            onPress={() => navigation.dispatch(StackActions.replace('rooms.Waiting'))}
          >
            <T size={13} color={theme.accent}>
              <T size={13} weight={700} color={theme.accent}>
                {t('Joining a room…')}
              </T>
              {' ' + t('Waiting for a member’s Capy to let you in')}
            </T>
          </Pressable>
        </Strip>
      ) : null}
      <Scanner
        active={!joining}
        onInvite={(text) => {
          setInvite(text)
          setProblem('')
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
          start(text)
        }}
      />
      <T size={13} muted align='center' style={{ marginTop: 12, marginHorizontal: 20 }}>
        {t('or paste the invite someone sent you')}
      </T>
      <Input
        icon='link'
        mono={!!invite}
        value={invite}
        onChangeText={(text) => {
          setInvite(text)
          setProblem('')
        }}
        placeholder={t('Paste an invite')}
        accessibilityLabel={t('Invite')}
        autoCapitalize='none'
        autoCorrect={false}
        returnKeyType='go'
        onSubmitEditing={() => start(invite)}
        right={invite ? undefined : <Chip kind='accent' label={t('Paste')} onPress={paste} />}
        style={{ marginHorizontal: 16, marginTop: 8 }}
      />
      <T
        size={13}
        color={
          problem || hint.tone === 'error'
            ? theme.danger
            : hint.tone === 'ok'
              ? theme.success
              : theme.text3
        }
        style={{ marginHorizontal: 20, marginTop: 6, minHeight: 36 }}
        accessibilityLiveRegion='polite'
      >
        {problem || hint.text}
      </T>
      <View style={{ paddingHorizontal: 20, marginTop: 14 }}>
        <Button
          wide
          kind='primary'
          label={t('Join room')}
          disabled={!ok || !!joining}
          onPress={() => start(invite)}
        />
      </View>
      <T size={13} muted align='center' style={{ marginHorizontal: 20, marginTop: 14 }}>
        {t(
          'Someone in the room lets you in. If nobody is online, the join waits in the background and the room opens when it’s let in.'
        )}
      </T>
      {extension?.NewRoomGroup ? <extension.NewRoomGroup /> : null}
    </ScrollView>
  )
}

function Scanner({ active, onInvite }: { active: boolean; onInvite: (invite: string) => void }) {
  const theme = useTheme()
  const [permission, ask] = useCameraPermissions()
  const read = useRef(false)
  const [wrong, setWrong] = useState(false)
  const camera = useCameraZoom()
  const granted = permission?.granted === true
  const live = granted && active
  return (
    <View
      {...(live ? camera.handlers : null)}
      style={{
        marginHorizontal: 16,
        marginTop: 12,
        height: 300,
        borderRadius: 24,
        overflow: 'hidden',
        backgroundColor: '#0e1220',
        alignItems: 'center',
        justifyContent: 'center'
      }}
    >
      {live ? (
        <CameraView
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          facing='back'
          zoom={camera.zoom}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => {
            if (read.current) return
            const contact = contactLinkOf(String(data || ''))
            if (contact) {
              read.current = true
              openContactLink(contact).then(() => setTimeout(() => (read.current = false), 2000))
              return
            }
            const clean = parseInvite(String(data || ''))
            if (!clean) {
              setWrong(true)
              return
            }
            read.current = true
            onInvite(clean)
          }}
        />
      ) : null}
      <View
        pointerEvents='none'
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
      >
        <View style={{ flex: 1, backgroundColor: SHADE }} />
        <View style={{ flexDirection: 'row', height: 240 }}>
          <View style={{ flex: 1, backgroundColor: SHADE }} />
          <View
            style={{
              width: 240,
              height: 240,
              borderRadius: 20,
              borderWidth: 3,
              borderColor: theme.accent,
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            {!granted ? <Glyph name='qr' size={48} color='rgba(255,255,255,0.35)' /> : null}
          </View>
          <View style={{ flex: 1, backgroundColor: SHADE }} />
        </View>
        <View style={{ flex: 1, backgroundColor: SHADE }} />
      </View>
      <View
        style={{
          position: 'absolute',
          bottom: 44,
          left: 16,
          right: 16,
          alignItems: 'center',
          gap: 10
        }}
      >
        {granted ? (
          <T size={14} color='#d8d2e4' align='center'>
            {wrong ? t('That code isn’t a Capy invite.') : t('Point at the invite’s QR code')}
          </T>
        ) : permission && !permission.canAskAgain ? (
          <>
            <T size={14} color='#d8d2e4' align='center'>
              {t('Capy can’t use the camera. Allow it in Settings.')}
            </T>
            <Button small label={t('Open Settings')} onPress={() => Linking.openSettings()} />
          </>
        ) : (
          <Button
            small
            kind='primary'
            icon='camera'
            label={t('Scan the invite’s QR code')}
            onPress={ask}
          />
        )}
      </View>
      {live ? <ZoomButtons zoom={camera.zoom} by={camera.by} /> : null}
    </View>
  )
}
