// Step 2 of 2 · Pick a name and a look (the desktop's onboarding/name.js), the design's layout: the
// avatar as people will see it, the nickname, the five looks, and a photo instead (cut to a small
// square on the phone, src/lib/photo.ts). In this release no #tag shows after a name (the desktop's
// simple.css hides it, and the nickname's hint unless it's an error).
// Two uses: the first run (0.0.4 item 16, the desktop's 1.0.17: Enter Capy is the moment the worker
// makes the identity, new-words then create-identity, nothing of the words kept here; Skip keeps
// "capy"; then the photo with set-profile once the identity is ready; the words come later, as a
// card in the room list) and a restore whose identity has no name on this phone yet (set-profile,
// "One last thing")
import { useEffect, useRef, useState } from 'react'
import { Pressable, TextInput, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useTheme } from '../../theme/theme'
import { fonts } from '../../theme/tokens'
import { Avatar, Button, Fit, T } from '../../ui'
import * as bus from '../../worker/bus'
import { useMe } from '../../store/me'
import { pickPhoto, type Photo } from '../../lib/photo'
import { t } from '../../i18n'
import * as reminders from '../../store/reminders'
import { Frame, Quest } from './Frame'
import { flow } from './flow'

const MIN = 3
const MAX = 24
const SHORT = 'At least {count} characters.'
const LONG = '{count} characters at most.'

function problemOf(name: string) {
  const length = name.trim().length
  if (length === 0) return 'empty'
  if (length < MIN) return 'short'
  if (length > MAX) return 'long'
  return null
}

export function Name() {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const { state, me } = useMe()
  // A restore that found the identity with no name here: the desktop's 'restore-name' step
  const restoring = state === 'ready' && !!me && !me.name
  const [name, setName] = useState(flow.name)
  const [look, setLook] = useState(flow.look)
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [verdict, setVerdict] = useState<{ name: string; reason: string | null } | null>(null)
  const check = useRef<ReturnType<typeof setTimeout> | null>(null)

  // The worker checks the length too (check-name), as the desktop asks it
  useEffect(() => {
    if (check.current) clearTimeout(check.current)
    if (problemOf(name)) return
    check.current = setTimeout(() => {
      bus
        .request({ type: 'check-name', name: name.trim() }, 'name-check')
        .then((reply) => setVerdict({ name: reply.name, reason: reply.reason }))
        .catch(() => {})
    }, 250)
  }, [name])

  const local = problemOf(name)
  const problem =
    local ?? (verdict && verdict.name === name.trim() && verdict.reason ? verdict.reason : null)
  const shown = problem === 'short' ? SHORT : problem === 'long' ? LONG : null
  const count = problem === 'long' ? MAX : MIN

  const choosePhoto = async () => {
    setError(null)
    try {
      const picked = await pickPhoto({ from: 'library' })
      if (picked) setPhoto(picked)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const finish = async (skipped = false) => {
    if (busy || (problem && !skipped)) return
    setBusy(true)
    setError(null)
    flow.name = name
    flow.look = look
    const chosen = skipped ? 'capy' : name.trim()
    try {
      if (restoring) {
        await bus.request(
          { type: 'set-profile', name: chosen, look, status: '', photo: photo?.base64 },
          (m) => m.type === 'identity' && !!m.me?.name
        )
      } else {
        // The worker makes the words now and keeps them to itself (its reply isn't kept)
        await bus.request({ type: 'new-words' }, 'new-words')
        const reply = await bus.request(
          { type: 'create-identity', name: chosen, look },
          (m) => m.type === 'identity' && m.state === 'ready'
        )
        // the path after the first run starts: the words card comes with the first room
        reminders.start(reply.me?.key, 'new')
        if (photo) {
          await bus.command({
            type: 'set-profile',
            name: chosen,
            look,
            status: '',
            photo: photo.base64
          })
        }
      }
      // The navigator goes to the app once the identity is ready and named
    } catch (err) {
      setBusy(false)
      setError(t(err instanceof Error ? err.message : String(err)))
    }
  }

  return (
    <Frame
      say={
        restoring
          ? 'Found you! This device needs a name for you.'
          : 'Almost there. How should people in your rooms see you?'
      }
    >
      <Quest
        eyebrow={restoring ? 'Restore · One last thing' : 'Step 2 of 2 · Your name'}
        steps={restoring ? 3 : 2}
        done={restoring ? 3 : 2}
        title='Pick a name and a look'
        text={
          restoring
            ? undefined
            : 'This is how people see you in your rooms. You can change it later in Settings.'
        }
        actions={
          <>
            <Button
              kind='primary'
              wide
              label={
                busy
                  ? t(restoring ? 'Saving…' : 'Making your identity…')
                  : t(restoring ? 'Continue' : 'Enter Capy')
              }
              said={
                busy
                  ? restoring
                    ? 'Saving…'
                    : 'Making your identity…'
                  : restoring
                    ? 'Continue'
                    : 'Enter Capy'
              }
              also={restoring ? ['Continue', 'Saving…'] : ['Enter Capy', 'Making your identity…']}
              disabled={!!problem || busy}
              onPress={() => finish()}
            />
            {restoring ? null : (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 }}>
                <Button
                  kind='quiet'
                  label={t('Back')}
                  said='Back'
                  disabled={busy}
                  onPress={() => navigation.goBack()}
                />
                <Button
                  kind='quiet'
                  label={t('Skip')}
                  said='Skip'
                  disabled={busy}
                  accessibilityHint={t('Keeps the name “capy”')}
                  onPress={() => finish(true)}
                />
              </View>
            )}
          </>
        }
      >
        <View style={{ alignItems: 'center', marginTop: 16, marginBottom: 14 }}>
          <Avatar name={name.trim() || '?'} look={look} photo={photo?.url ?? null} size={96} />
        </View>
        <T
          size={12}
          weight={600}
          color={theme.text4}
          style={{ letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 6 }}
        >
          {t('Nickname')}
        </T>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            minHeight: 50,
            paddingHorizontal: 16,
            borderRadius: theme.android ? 8 : 14,
            backgroundColor: theme.surface,
            borderWidth: 1,
            borderColor: shown ? theme.danger : name ? theme.accent : theme.borderStrong
          }}
        >
          <TextInput
            accessibilityLabel={t('Nickname')}
            value={name}
            onChangeText={(text) => {
              setName(text)
              setError(null)
            }}
            maxLength={40}
            autoCorrect={false}
            autoCapitalize='words'
            returnKeyType='done'
            onSubmitEditing={() => finish()}
            selectionColor={theme.accent}
            style={{
              flex: 1,
              fontFamily: fonts[400],
              fontSize: 16,
              color: theme.text,
              paddingVertical: 12
            }}
          />
        </View>
        {/* the hint shows only when it's an error (simple.css), in a line that keeps its place */}
        <Fit
          style={{ marginTop: 6, opacity: shown || error ? 1 : 0 }}
          show={shown ? { key: shown, vars: { count } } : { key: SHORT, vars: { count: MIN } }}
          also={[{ key: LONG, vars: { count: MAX } }]}
          render={(text) => (
            <T size={12} color={theme.danger} accessibilityLiveRegion='polite'>
              {error && !shown ? error : text}
            </T>
          )}
        />
        <T
          size={12}
          weight={600}
          color={theme.text4}
          style={{ letterSpacing: 1.2, textTransform: 'uppercase', marginTop: 12, marginBottom: 8 }}
        >
          {t('Look')}
        </T>
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between' }}
          accessibilityRole='radiogroup'
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <Pressable
              key={i}
              accessibilityRole='radio'
              accessibilityState={{ checked: look === i }}
              accessibilityLabel={t(['lilac', 'mint', 'honey', 'sky', 'rose'][i])}
              onPress={() => setLook(i)}
              style={{
                padding: 3,
                borderRadius: 32,
                borderWidth: 2,
                borderColor: look === i ? theme.accent : 'transparent'
              }}
            >
              <Avatar name={name.trim() || ''} look={i} size={50} />
            </Pressable>
          ))}
        </View>
        <Button
          small
          icon='camera'
          label={photo ? t('Change photo') : t('A photo instead')}
          said={photo ? 'Change photo' : 'A photo instead'}
          also={[photo ? 'A photo instead' : 'Change photo']}
          onPress={choosePhoto}
          style={{ marginTop: 12, alignSelf: 'flex-start' }}
        />
        <Fit
          style={{ marginTop: 6 }}
          show='Any picture, cut to a small square here. Your rooms see it, nobody else.'
          render={(text) => (
            <T size={12} muted>
              {text}
            </T>
          )}
        />
      </Quest>
    </Frame>
  )
}
