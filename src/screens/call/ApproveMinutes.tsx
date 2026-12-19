// Approve these minutes? (desktop 1.0.21 approve-minutes.md §2 and §9): the room's shared minutes of
// a call, whole, read-only, opening with whose computer's AI wrote them, then their digest with
// Copy, and Approve, which turns on only once the text was scrolled to its end (or fits). A
// reading guard, not a proof: it stops the reflex tap. The approval names the digest get-notes gave
// with this text, so it covers exactly these words; if the room's minutes changed meanwhile the
// worker refuses it and the new text loads here to be read again. Signed with your identity, seen by
// everyone in the room, never taken back. Route: call.ApproveMinutes { roomId, callId }.
import { useEffect, useRef, useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useNavigation } from '@react-navigation/native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Clipboard from 'expo-clipboard'
import { useTheme } from '../../theme/theme'
import { Button, Screen, T, TopBar } from '../../ui'
import { t } from '../../i18n'
import * as bus from '../../worker/bus'
import { getMe } from '../../store/me'
import { useRoom } from '../../store/rooms'
import * as ballots from '../../store/ballots'
import { readToEnd, shortDigest } from '../../lib/approvals'
import { isObject, listOf } from './lib/safe'
import { nameOf } from './state/calls'
import { tick } from '../chat/parts/native'

const CHANGED = 'The minutes changed. Read them again before you approve them'

// The words as the record has them, never cut: the approval covers all of them
const whole = (value: unknown) => (typeof value === 'string' ? value : '')

export function ApproveMinutes({
  route
}: {
  route: { params?: { roomId?: string; callId?: string } }
}) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation<any>()
  const roomId = String(route.params?.roomId || '')
  const callId = String(route.params?.callId || '')
  const room = useRoom(roomId)
  const [minutes, setMinutes] = useState<any>(null)
  const [loaded, setLoaded] = useState(false)
  const [reached, setReached] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const size = useRef({ viewport: 0, content: 0, offset: 0 })
  const shown = useRef('') // the digest of the words on screen

  // The room's shared minutes as get-notes gives them, with the digest an approval names
  const read = () => bus.send({ type: 'get-notes', roomId, callId })
  useEffect(() => {
    if (!roomId || !callId) return
    const off = bus.on((message) => {
      if (message.type !== 'notes' || message.roomId !== roomId || message.callId !== callId) return
      const next = isObject(message.minutes) ? message.minutes : null
      const digest = typeof next?.digest === 'string' ? next.digest : ''
      // other words than the ones on screen: read again from the top
      if (shown.current && digest !== shown.current) {
        setReached(false)
        size.current = { viewport: 0, content: 0, offset: 0 }
      }
      shown.current = digest
      setMinutes(next)
      setLoaded(true)
    })
    read()
    return off
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, callId])

  const check = () => {
    const { offset, viewport, content } = size.current
    if (!reached && readToEnd(offset, viewport, content)) setReached(true)
  }

  const digest = typeof minutes?.digest === 'string' ? minutes.digest : ''
  const me = getMe()?.key || ''
  const byMe = minutes?.by === me
  const approve = async () => {
    if (!reached || busy || !digest) return
    setBusy(true)
    setError('')
    try {
      await ballots.approveMinutes(roomId, callId, digest)
      tick()
      if (navigation.canGoBack()) navigation.goBack()
    } catch (err: any) {
      setBusy(false)
      const reason =
        err?.message === 'The worker did not answer'
          ? 'The room did not answer'
          : err?.message || ''
      setError(t('Couldn’t approve: {reason}', { reason: t(reason) }))
      if (reason === CHANGED) read()
    }
  }

  const section = (heading: string, items: string[]) =>
    items.length === 0 ? null : (
      <View style={{ marginTop: 14, gap: 4 }}>
        <T size={16} weight={700} accessibilityRole='header'>
          {heading}
        </T>
        {items.map((line, i) => (
          <T key={i} size={14.5} color={theme.text2}>
            {'· ' + line}
          </T>
        ))}
      </View>
    )

  const none = loaded && (!minutes || room?.secure)
  return (
    <Screen>
      <TopBar back={t('Call notes')} title={t('Approve these minutes?')} />
      <T size={14} color={theme.text2} style={{ marginHorizontal: 20, marginBottom: 8 }}>
        {t(
          'Your approval is signed with your identity and seen by everyone in the room. It says you read the room’s minutes of this call as they are here. It can’t be taken back.'
        )}
      </T>
      {!loaded ? (
        <T size={14} muted style={{ paddingHorizontal: 20 }}>
          {t('Reading the notes…')}
        </T>
      ) : none ? (
        <T size={14} muted style={{ paddingHorizontal: 20 }}>
          {t('This call has no shared minutes')}
        </T>
      ) : (
        <>
          <ScrollView
            accessibilityLabel={t('The room’s minutes')}
            style={{
              flex: 1,
              marginHorizontal: 16,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: theme.border,
              backgroundColor: theme.surface
            }}
            contentContainerStyle={{ padding: 14, paddingBottom: 20 }}
            scrollEventThrottle={64}
            onLayout={(event) => {
              size.current.viewport = event.nativeEvent.layout.height
              check()
            }}
            onContentSizeChange={(_, height) => {
              size.current.content = height
              check()
            }}
            onScroll={(event) => {
              size.current.offset = event.nativeEvent.contentOffset.y
              check()
            }}
          >
            <T size={13} color={theme.accent}>
              {byMe
                ? t(
                    '✦ Written by the AI on your computer, from the call’s transcript. Nobody checked these words: read them against the transcript.'
                  )
                : t(
                    '✦ Written by the AI on {name}’s computer, from the call’s transcript. Nobody checked these words: read them against the transcript.',
                    { name: nameOf(roomId, String(minutes.by || '')) }
                  )}
            </T>
            {whole(minutes.title) ? (
              <T size={18} weight={800} style={{ marginTop: 10 }}>
                {whole(minutes.title)}
              </T>
            ) : null}
            {whole(minutes.summary) ? (
              <View style={{ marginTop: 10, gap: 4 }}>
                <T size={16} weight={700} accessibilityRole='header'>
                  {t('Summary')}
                </T>
                <T size={14.5} color={theme.text2}>
                  {whole(minutes.summary)}
                </T>
              </View>
            ) : null}
            {section(
              t('Agenda'),
              listOf(minutes.agenda)
                .filter(isObject)
                .map(
                  (item) =>
                    (item.covered ? '✓ ' : '✗ ') +
                    whole(item.title) +
                    (whole(item.summary) ? ': ' + whole(item.summary) : '')
                )
            )}
            {section(
              t('Decisions'),
              listOf(minutes.decisions)
                .map((text) => whole(text))
                .filter(Boolean)
            )}
            {section(
              t('Action items'),
              listOf(minutes.actionItems)
                .filter(isObject)
                .map((item) =>
                  [whole(item.task), whole(item.owner), whole(item.due)].filter(Boolean).join(' · ')
                )
            )}
            {section(
              t('Topics'),
              listOf(minutes.topics)
                .filter(isObject)
                .map((topic) => whole(topic.title) + ': ' + whole(topic.summary))
            )}
            {section(
              t('Open questions'),
              listOf(minutes.openQuestions)
                .map((text) => whole(text))
                .filter(Boolean)
            )}
            {section(
              t('Next steps'),
              listOf(minutes.nextSteps)
                .map((text) => whole(text))
                .filter(Boolean)
            )}
          </ScrollView>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              marginHorizontal: 20,
              marginTop: 10
            }}
            accessible
            accessibilityHint={t(
              'The hash of the room’s minutes record. Your approval is tied to it.'
            )}
          >
            <T size={12} muted>
              {t('Minutes digest')}
            </T>
            <T size={12} mono style={{ flex: 1 }}>
              {shortDigest(digest)}
            </T>
            <Button
              label={copied ? t('Copied') : t('Copy')}
              small
              kind='quiet'
              disabled={!digest}
              onPress={() =>
                Clipboard.setStringAsync(digest)
                  .then(() => {
                    setCopied(true)
                    setTimeout(() => setCopied(false), 2000)
                  })
                  .catch(() => {})
              }
            />
          </View>
          {error ? (
            <T
              size={14}
              color={theme.danger}
              accessibilityRole='alert'
              style={{ marginHorizontal: 20, marginTop: 8 }}
            >
              {error}
            </T>
          ) : null}
          <View
            style={{
              flexDirection: 'row',
              gap: 10,
              paddingHorizontal: 16,
              paddingTop: 10,
              paddingBottom: insets.bottom + 10
            }}
          >
            <Button
              label={t('Cancel')}
              kind='quiet'
              style={{ flex: 1 }}
              onPress={() => navigation.canGoBack() && navigation.goBack()}
            />
            <Button
              label={busy ? t('Approving…') : t('Approve')}
              kind='primary'
              style={{ flex: 1 }}
              busy={busy}
              disabled={!reached || !digest || busy}
              accessibilityHint={reached ? undefined : t('Read to the end first')}
              onPress={approve}
            />
          </View>
        </>
      )}
    </Screen>
  )
}
