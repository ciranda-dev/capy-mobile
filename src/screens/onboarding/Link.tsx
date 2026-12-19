// M1·c / M1·d · Link to my account (the desktop's onboarding/link.js linkStep, the phone's camera
// first): the device that keeps the 24 words shows a code and a link (Settings → Devices → Add a
// device); this phone reads the code with its camera (expo-camera's scanner, as the Join screen's,
// with the bundled model: no Google module), or takes the link pasted under "or". Link stays off
// until the text is a device link; what it is said only once it was pasted, scanned or Link was
// pressed, never while it's typed. Nothing of the account travels until the person accepts this
// phone there. The finder keeps its 300 px in every state, the hint line its place (10.8).
/* global __DEV__ */
import { useEffect, useRef, useState } from 'react'
import { Linking, Platform, TextInput, View } from 'react-native'
import { useIsFocused, useNavigation, useRoute } from '@react-navigation/native'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Clipboard from 'expo-clipboard'
import { useTheme } from '../../theme/theme'
import { fonts } from '../../theme/tokens'
import { Button, Fit, Icon, IconButton, OrRule, StatusRow, T } from '../../ui'
import { t } from '../../i18n'
import * as bus from '../../worker/bus'
import { deviceLinkOf, parseInvite } from '../../lib/invite'
import { Frame, Quest } from './Frame'
import { flow } from './flow'

const NOT_DEVICE = 'That isn’t a device link.'
const INVITE = 'That’s a room invite. Open it once you’re signed in.'
const ALREADY = 'This phone is already signed in'

// What the worker says of a link it won't ask with, in the app's language
function linkError(message: string) {
  if (message.startsWith('That isn’t a device link')) return t(NOT_DEVICE)
  if (message.startsWith('This computer is already signed in')) return t(ALREADY)
  return t(message || 'Something went wrong. Try again.')
}

export function Link() {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  // Dev builds only: capy://dev/onboarding.Link?link=… puts a link in the field, as a paste would
  // (a simulator's paste asks the person first, and nobody can answer it from a script)
  const devLink = useRoute<any>().params?.link
  const [text, setText] = useState(
    flow.link || (__DEV__ && typeof devLink === 'string' ? devLink : '')
  )
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const field = useRef<TextInput>(null)
  const ready = deviceLinkOf(text)

  // A capy://device link opened Capy, or came while this screen was up: into the field
  useEffect(() => {
    const fill = (url: string) => {
      const link = deviceLinkOf(url)
      if (!link) return
      flow.link = link
      setText(link)
      setProblem('')
    }
    const sub = Linking.addEventListener('url', ({ url }) => fill(url))
    return () => sub.remove()
  }, [])

  // What the text is, said once it was pasted or scanned, or Link was pressed
  const judge = (value: string) => {
    const tidy = value.trim()
    const problem =
      tidy && !deviceLinkOf(tidy) ? (parseInvite(tidy) ? t(INVITE) : t(NOT_DEVICE)) : ''
    setProblem(problem)
    return !problem && !!tidy
  }

  const submit = async (value = text) => {
    if (busy || !judge(value)) return
    const link = deviceLinkOf(value)
    if (!link) return
    setBusy(true)
    try {
      flow.linkStatus = null
      // The request is out once the worker says where it stands; it refuses a link it won't take
      const status = await bus.request({ type: 'link-device', link }, 'link-status', {
        timeout: 20000
      })
      flow.linkStatus = status
      flow.link = ''
      navigation.replace('onboarding.LinkWait')
    } catch (err) {
      setProblem(linkError(err instanceof Error ? err.message : String(err)))
      field.current?.focus()
    } finally {
      setBusy(false)
    }
  }

  const paste = async () => {
    try {
      const value = (await Clipboard.getStringAsync()).trim()
      setText(value)
      flow.link = value
      judge(value)
    } catch {
      field.current?.focus()
    }
  }

  return (
    <Frame say='Paste the link from your other device. It works once, and only after you accept it there.'>
      <Quest
        eyebrow='Link · Step 1 of 2'
        steps={3}
        done={1}
        title='Link to my account'
        actions={
          <View style={{ gap: 2 }}>
            <Button
              kind='primary'
              xl
              wide
              label={t('Link')}
              disabled={!ready}
              busy={busy}
              accessibilityHint={ready ? undefined : t(NOT_DEVICE)}
              onPress={() => submit()}
            />
            <Button kind='quiet' wide label={t('Back')} onPress={() => navigation.goBack()} />
          </View>
        }
      >
        <Fit
          style={{ marginTop: 6 }}
          show='On your other device, open Settings → Devices → Add a device. It shows a code and a link.'
          render={(line) => (
            <T size={14.5} muted lineHeight={20}>
              {line}
            </T>
          )}
        />
        <Finder
          onRead={(data) => {
            setText(data)
            if (deviceLinkOf(data)) submit(data)
            else judge(data)
          }}
          paused={busy}
        />
        <OrRule>{t('or paste the link')}</OrRule>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <View
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              minHeight: 48,
              paddingHorizontal: 12,
              borderRadius: theme.android ? 8 : 12,
              borderWidth: 1,
              borderColor: problem ? theme.dangerStrong : theme.inputLine,
              backgroundColor: theme.inputBg
            }}
          >
            <Icon name='link' size={18} color={theme.text3} />
            <TextInput
              ref={field}
              value={text}
              onChangeText={(value) => {
                setText(value)
                flow.link = value
                setProblem('')
              }}
              placeholder='capy://device/…'
              placeholderTextColor={theme.text4}
              accessibilityLabel={t('Paste the link')}
              inputMode='url'
              keyboardType='url'
              autoCapitalize='none'
              autoCorrect={false}
              autoComplete='off'
              spellCheck={false}
              importantForAutofill='no'
              textContentType='none'
              onSubmitEditing={() => submit()}
              returnKeyType='go'
              selectionColor={theme.accent}
              style={{
                flex: 1,
                fontFamily: fonts.mono500,
                fontSize: 14,
                color: theme.text,
                paddingVertical: 10,
                writingDirection: 'ltr',
                textAlign: 'left'
              }}
            />
          </View>
          <IconButton name='paste' label={t('Paste')} onPress={paste} size={44} />
        </View>
        {/* the hint line keeps its place, said or not (10.8) */}
        <View style={{ minHeight: 22, marginTop: 6 }} accessibilityLiveRegion='polite'>
          <T size={12.5} color={theme.danger}>
            {problem}
          </T>
        </View>
        <StatusRow
          icon='shield'
          title={t('Nothing of your account travels yet.')}
          line={t(
            'Your other device asks you to accept first. The link works once, for 10 minutes.'
          )}
        />
      </Quest>
    </Frame>
  )
}

// The camera, looking for the code (300 px, its corners and one line at the foot); the first
// text it reads goes up once. Without the camera, the same box says so with Open Settings
function Finder({ onRead, paused }: { onRead: (data: string) => void; paused: boolean }) {
  const theme = useTheme()
  const focused = useIsFocused()
  const [permission, ask] = useCameraPermissions()
  const read = useRef<string | null>(null)
  const granted = permission?.granted === true
  const denied = permission !== null && !permission.granted && !permission.canAskAgain
  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) ask().catch(() => {})
  }, [permission, ask])
  const corner = (style: object) => (
    <View
      style={[
        { position: 'absolute', width: 30, height: 30, borderColor: '#ffffff', borderWidth: 0 },
        style
      ]}
    />
  )
  return (
    <View
      accessible
      accessibilityLabel={t('Camera, pointed at the code on your other device')}
      style={{
        height: 300,
        borderRadius: 16,
        overflow: 'hidden',
        backgroundColor: '#1d1b2a',
        marginTop: 10,
        marginBottom: 12
      }}
    >
      {granted && focused ? (
        <CameraView
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          facing='back'
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={
            paused
              ? undefined
              : ({ data }) => {
                  const value = String(data || '').trim()
                  if (!value || read.current === value) return
                  read.current = value
                  onRead(value)
                }
          }
        />
      ) : null}
      {denied ? (
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            padding: 20
          }}
        >
          <Icon name='alert' size={28} color='#f2c47a' />
          <T size={14} color='#ece9f7' align='center'>
            {Platform.OS === 'ios'
              ? t('Capy can’t use the camera. Allow it in Settings → Capy → Camera.')
              : t('Capy can’t use the camera. Allow it in Settings → Apps → Capy → Permissions.')}
          </T>
          <Button small label={t('Open Settings')} onPress={() => Linking.openSettings()} />
        </View>
      ) : (
        <>
          <View
            pointerEvents='none'
            style={{
              position: 'absolute',
              left: '50%',
              top: '44%',
              width: 190,
              height: 190,
              marginLeft: -95,
              marginTop: -95
            }}
          >
            {corner({
              left: 0,
              top: 0,
              borderLeftWidth: 3,
              borderTopWidth: 3,
              borderTopLeftRadius: 6
            })}
            {corner({
              right: 0,
              top: 0,
              borderRightWidth: 3,
              borderTopWidth: 3,
              borderTopRightRadius: 6
            })}
            {corner({
              left: 0,
              bottom: 0,
              borderLeftWidth: 3,
              borderBottomWidth: 3,
              borderBottomLeftRadius: 6
            })}
            {corner({
              right: 0,
              bottom: 0,
              borderRightWidth: 3,
              borderBottomWidth: 3,
              borderBottomRightRadius: 6
            })}
          </View>
          <View
            pointerEvents='none'
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              paddingVertical: 10,
              paddingHorizontal: 14,
              backgroundColor: theme.dim
            }}
          >
            <T size={13} color='#ece9f7' align='center'>
              {t('Point the camera at the code')}
            </T>
          </View>
        </>
      )}
    </View>
  )
}
