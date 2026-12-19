// Writing to the Capy team (9.7), the desktop's views/feedback/report.js as a page: feedback, a bug
// report or an error report, shown exactly as it will be sent. The page asks the worker for the
// report ('feedback-preview', redacted there with what the phone knows) and shows its JSON, so the
// person sees every field and can take the screenshot or the diagnostics out before sending.
// Nothing goes until they tap Send ('feedback-send' → 'feedback-sent'). A bug's screenshot is one
// they took and pick from their photos (a phone's app can't capture its own screen without a
// module outside the template), made a JPEG of at most 1 MB here, as the worker takes it.
import { useEffect, useRef, useState } from 'react'
import { Image, TextInput, View } from 'react-native'
import { useNavigation, useRoute } from '@react-navigation/native'
import { Button, T } from '../../ui'
import { useTheme } from '../../theme/theme'
import { fonts } from '../../theme/tokens'
import { t } from '../../i18n'
import * as bus from '../../worker/bus'
import { useFeedback } from './feedback'
import { diagnostics, nextRef } from './reports'
import { Card, Note, Page } from './parts/Page'
import { CheckRow } from './parts/Check'
import { Tallest } from './parts/Fit'
import { opened } from '../../lib/picking'

type Kind = 'feedback' | 'bug' | 'error'
type Shot = { type: 'image/jpeg'; data: string; uri: string }

const KINDS: Record<Kind, { title: () => string; sub: () => string; diagnostics: boolean }> = {
  feedback: {
    title: () => t('Send feedback'),
    sub: () => t('What you like, what’s missing, what you’d change. It goes to the Capy team.'),
    diagnostics: false
  },
  bug: {
    title: () => t('Report a bug'),
    sub: () =>
      t('Say what happened and what you expected. A screenshot helps, if you’re fine with it.'),
    diagnostics: true
  },
  error: {
    title: () => t('Report an error'),
    sub: () => t('Capy noticed something went wrong. This sends what it noticed to the team.'),
    diagnostics: true
  }
}
const MAX_SHOT = 1024 * 1024

// The report's JSON as a person reads it: a screenshot is shown above, so here it's its size
function shown(report: any) {
  if (!report?.screenshot) return report
  const kb = Math.round((String(report.screenshot.data || '').length * 0.75) / 1000)
  return { ...report, screenshot: `<${report.screenshot.type}, ${kb} KB>` }
}

async function pickShot(): Promise<Shot | null> {
  const picker = require('expo-image-picker') as typeof import('expo-image-picker')
  const manipulator = require('expo-image-manipulator') as typeof import('expo-image-manipulator')
  // the photos open one picker at a time, and a failure says so in Capy's words (lib/picking.ts)
  const result = await opened(
    'photo picker',
    () => picker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 }),
    () => t('Capy couldn’t open your photos. Try again.')
  )
  if (!result || result.canceled || !result.assets?.[0]) return null
  const asset = result.assets[0]
  for (const [side, compress] of [
    [1600, 0.8],
    [1280, 0.7],
    [1024, 0.6],
    [800, 0.5]
  ]) {
    let saved
    try {
      const context = manipulator.ImageManipulator.manipulate(asset.uri)
      const wide = (asset.width || 0) >= (asset.height || 0)
      context.resize(
        wide
          ? { width: Math.min(side, asset.width || side) }
          : { height: Math.min(side, asset.height || side) }
      )
      const image = await context.renderAsync()
      saved = await image.saveAsync({
        format: manipulator.SaveFormat.JPEG,
        compress,
        base64: true
      })
    } catch {
      throw new Error(t('That picture couldn’t be opened.'))
    }
    if (saved.base64 && (saved.base64.length * 3) / 4 <= MAX_SHOT) {
      return { type: 'image/jpeg', data: saved.base64, uri: saved.uri }
    }
  }
  throw new Error(t('That picture has too much detail to make small enough. Try a plainer one.'))
}

export default function Report() {
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const route = useRoute<any>()
  const kind: Kind = ['feedback', 'bug', 'error'].includes(route.params?.kind)
    ? route.params.kind
    : 'feedback'
  const spec = KINDS[kind]
  const { ready } = useFeedback()
  const [fields, setFields] = useState<Record<string, string>>({})
  const [shot, setShot] = useState<Shot | null>(null)
  const [withDiagnostics, setWithDiagnostics] = useState(spec.diagnostics)
  const [preview, setPreview] = useState<string>('')
  const [problem, setProblem] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const current = useRef<{ ref: string; report: any } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  bus.useWorker('feedback-preview', (message) => {
    const now = current.current
    if (!now || message.ref !== now.ref) return
    // The worker adds the network as it is now; Send carries that one back, so what's sealed is
    // what this shows
    const network = message.report?.diagnostics?.network
    if (network && now.report.diagnostics) now.report.diagnostics.network = network
    setPreview(JSON.stringify(shown(message.report), null, 2))
    setProblem(null)
  })
  bus.useWorker('error', (message) => {
    if (message.request !== 'feedback-preview' && message.request !== 'feedback-send') return
    setProblem(t(String(message.message || '')))
    setSending(false)
  })

  // The report as this page would send it; the worker answers with what it will seal
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      const report: any = { kind, ...fields }
      if (shot) report.screenshot = { type: shot.type, data: shot.data }
      if (withDiagnostics) report.diagnostics = diagnostics()
      current.current = { ref: nextRef(), report }
      bus.send({ type: 'feedback-preview', ...current.current })
    }, 250)
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [kind, fields, shot, withDiagnostics])

  async function send() {
    if (!current.current || sending) return
    setSending(true)
    setProblem(null)
    const { ref, report } = current.current
    try {
      await bus.request(
        { type: 'feedback-send', ref, report },
        (message) => message.type === 'feedback-sent' && message.ref === ref,
        { timeout: 30000 }
      )
      navigation.goBack()
    } catch (err) {
      setSending(false)
      setProblem(err instanceof Error ? t(err.message) : t('Something went wrong. Try again.'))
    }
  }

  const field = (name: string, label: string, placeholder: string, lines = 4) => (
    <View key={name} style={{ gap: 6 }}>
      <T size={13} weight={600} color={theme.text2}>
        {label}
      </T>
      <TextInput
        value={fields[name] || ''}
        onChangeText={(value) => setFields((before) => ({ ...before, [name]: value }))}
        placeholder={placeholder}
        placeholderTextColor={theme.text4}
        selectionColor={theme.accent}
        multiline
        maxLength={4000}
        accessibilityLabel={label}
        style={{
          minHeight: lines * 22 + 20,
          textAlignVertical: 'top',
          paddingHorizontal: 14,
          paddingVertical: 10,
          borderRadius: theme.android ? 8 : 14,
          borderWidth: 1,
          borderColor: theme.borderStrong,
          backgroundColor: theme.surface,
          color: theme.text,
          fontFamily: fonts[400],
          fontSize: 16
        }}
      />
    </View>
  )

  return (
    <Page title={spec.title()} back={t('Help & feedback')}>
      <Note style={{ marginTop: 4 }} size={14}>
        {spec.sub()}
      </Note>
      <View style={{ paddingHorizontal: 16, marginTop: 14, gap: 12 }}>
        {kind === 'feedback'
          ? field('message', t('Your message'), t('Ideas, praise, what’s missing…'), 6)
          : kind === 'bug'
            ? [
                field(
                  'happened',
                  t('What happened?'),
                  t('The call froze when I shared my screen…')
                ),
                field('expected', t('What did you expect?'), t('The call to go on'), 2)
              ]
            : field(
                'message',
                t('Anything to add? (optional)'),
                t('What you were doing when it happened'),
                2
              )}

        {kind !== 'feedback' ? (
          <View style={{ gap: 8 }}>
            {shot ? (
              <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <Image
                  source={{ uri: shot.uri }}
                  accessibilityLabel={t('Screenshot of the Capy window')}
                  style={{
                    width: 72,
                    height: 128,
                    borderRadius: 8,
                    backgroundColor: theme.surface2
                  }}
                />
                <Button small kind='quiet' label={t('Remove')} onPress={() => setShot(null)} />
              </View>
            ) : (
              <Button
                small
                icon='image'
                label={t('Add a screenshot')}
                onPress={() =>
                  pickShot()
                    .then((made) => made && setShot(made))
                    .catch((err) => setProblem(err instanceof Error ? err.message : null))
                }
                style={{ alignSelf: 'flex-start' }}
              />
            )}
            <T size={12.5} muted>
              {shot
                ? t('Remove it if it shows something private.')
                : t(
                    'Optional: take a screenshot of Capy first, then pick it from your photos. You see it here before anything is sent.'
                  )}
            </T>
          </View>
        ) : null}

        <CheckRow
          label={t('Include diagnostics')}
          value={withDiagnostics}
          onChange={setWithDiagnostics}
        />
        <T size={12.5} muted>
          {t(
            'Versions, your system, a few settings, how this device connects (counts and error codes) and the recent errors on this device. Never messages, names, rooms, keys, addresses or your 24 words.'
          )}
        </T>
      </View>

      <Card style={{ marginTop: 14, gap: 8 }}>
        <T size={13} weight={700}>
          {t('What will be sent')}
        </T>
        <T size={11.5} mono color={theme.text2} selectable lineHeight={16}>
          {preview || '…'}
        </T>
      </Card>
      <Note style={{ marginTop: 10 }} size={12.5}>
        {t(
          'Sealed so only the Capy team can read it, and sent peer to peer to the team’s inbox. No web request.'
        )}
      </Note>

      <View style={{ paddingHorizontal: 16, marginTop: 12, gap: 10 }}>
        <Tallest
          shown={0}
          variants={[
            <T key='now' size={13} color={theme.danger} accessibilityLiveRegion='polite'>
              {problem ||
                (ready
                  ? ' '
                  : t('This build of Capy can’t send reports yet: it has no inbox for them.'))}
            </T>,
            <T key='long' size={13}>
              {t('This build of Capy can’t send reports yet: it has no inbox for them.')}
            </T>
          ]}
        />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label={t('Cancel')} onPress={() => navigation.goBack()} style={{ flex: 1 }} />
          <Button
            kind='primary'
            icon='send'
            label={sending ? t('Sending…') : t('Send')}
            disabled={!ready || !preview || sending}
            onPress={send}
            style={{ flex: 1 }}
          />
        </View>
      </View>
    </Page>
  )
}
