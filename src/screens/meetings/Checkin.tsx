// The daily check-in (11.5), the desktop's schedule/checkin.js dialog as a page: before a standup
// each person writes what they did yesterday, what they'll do today and what is stopping them, for
// that day's occurrence; it can be changed until the call ends. Under yours, everyone's, one person
// at a time in an order that doesn't move as answers come, who the room is still waiting for, and
// a blocker made a task with a tap. What you typed is saved when you leave, as the desktop keeps
// it when its dialog closes. The draft from your own words and the week's summary need the LLM,
// which is LATER on phones (spec §2).
import { useEffect, useRef, useState } from 'react'
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View
} from 'react-native'
import { useRoute } from '@react-navigation/native'
import * as bus from '../../worker/bus'
import { useTheme } from '../../theme/theme'
import { fonts } from '../../theme/tokens'
import { Avatar, Button, Eyebrow, Icon, Screen, Strip, T, TopBar } from '../../ui'
import { t } from '../../i18n'
import type { Entry } from './sane'
import { askCheckins, findItem, isClosed, meetingOf, person, useMeetings, whoName } from './state'
import { dayOfDate, longDay } from './time'
import { FIELDS, MAX_FIELD, isFilled, mineOf, ordered, progress, summary } from './checkin-state'
import { useBackLabel } from './parts/back'
import { Pointing } from './parts/Glyph'
import { useKeyboardLift } from '../../ui/keyboard'

type Params = { roomId: string; meetingId: string; occurrence: string }
type Fields = { yesterday: string; today: string; blockers: string }

const SHOWN_WAITING = 5

const PLACEHOLDERS = () => ({
  yesterday: t('What got done'),
  today: t('What you’ll work on'),
  blockers: t('What is in the way, if anything')
})

export function Checkin() {
  const keyboardInset = useKeyboardLift()
  useMeetings()
  const theme = useTheme()
  const { roomId, meetingId, occurrence } = (useRoute().params || {}) as Params
  const back = useBackLabel()
  const item = findItem(roomId, meetingId, occurrence)
  const meeting = meetingOf(roomId, meetingId)
  const title = item?.title || meeting?.title || t('Standup')
  const closed = isClosed(roomId, meetingId, occurrence)
  const mine = mineOf(roomId, meetingId, occurrence)
  const [values, setValues] = useState<Fields>(() => ({
    yesterday: mine?.yesterday ?? '',
    today: mine?.today ?? '',
    blockers: mine?.blockers ?? ''
  }))
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [note, setNote] = useState<{ text: string; kind?: 'ok' | 'warn' } | null>(null)
  const latest = useRef({ values, dirty, closed })
  latest.current = { values, dirty, closed }

  useEffect(() => {
    askCheckins(roomId)
    bus.send({ type: 'get-meetings', roomId })
  }, [roomId])

  // Your own words come in from another of your devices, unless you are in the middle of some
  useEffect(() => {
    if (!mine || dirty) return
    setValues({ yesterday: mine.yesterday, today: mine.today, blockers: mine.blockers })
  }, [mine?.yesterday, mine?.today, mine?.blockers, mine, dirty])

  // What was typed is kept, not lost to a back swipe
  useEffect(
    () => () => {
      const { values: typed, dirty: changed, closed: shut } = latest.current
      if (changed && !shut) {
        bus.send({ type: 'set-checkin', roomId, meetingId, occurrence, ...typed })
      }
    },
    [roomId, meetingId, occurrence]
  )

  const save = async () => {
    if (!dirty || saving || closed) return
    setSaving(true)
    const sent = { ...values }
    try {
      await bus.request(
        { type: 'set-checkin', roomId, meetingId, occurrence, ...sent },
        (reply) =>
          reply.type === 'checkin-set' && reply.roomId === roomId && reply.meetingId === meetingId,
        { timeout: 15000 }
      )
      setDirty(JSON.stringify(latest.current.values) !== JSON.stringify(sent))
    } catch (err: any) {
      setNote({
        text: t(
          err?.message === 'The worker did not answer'
            ? 'The room did not answer'
            : err?.message || ''
        ),
        kind: 'warn'
      })
    } finally {
      setSaving(false)
    }
  }

  const status = closed
    ? t('The call has ended, so the check-in is closed.')
    : saving
      ? t('Saving…')
      : dirty
        ? t('Not saved yet')
        : mine
          ? t('Saved. You can change it until the call ends.')
          : ''

  return (
    <Screen>
      <TopBar
        back={back}
        actions={
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('Save')}
            accessibilityState={{ disabled: closed || saving || !dirty }}
            disabled={closed || saving || !dirty}
            onPress={save}
            hitSlop={8}
            style={({ pressed }) => ({
              minHeight: 40,
              paddingHorizontal: 8,
              borderRadius: 10,
              justifyContent: 'center',
              backgroundColor: pressed ? theme.rowPressed : 'transparent'
            })}
          >
            <T
              size={17}
              weight={700}
              color={closed || saving || !dirty ? theme.btnQuietInkOff : theme.accent}
            >
              {t('Save')}
            </T>
          </Pressable>
        }
      />
      <KeyboardAvoidingView
        style={{ flex: 1, paddingBottom: keyboardInset }}
        // Android lifts the screen above the keyboard itself (ui/keyboard.ts useKeyboardLift): edge
        // to edge, the window doesn't resize for it
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps='handled'
          contentContainerStyle={{ paddingBottom: 40 }}
        >
          <View style={{ paddingHorizontal: 20, gap: 6 }}>
            <Eyebrow>{t('DAILY CHECK-IN')}</Eyebrow>
            <T size={26} weight={800} lineHeight={32} accessibilityRole='header'>
              {title}
            </T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name='cal' size={18} color={theme.text3} />
              <T size={15} color={theme.text2}>
                {/^\d{4}-\d{2}-\d{2}$/.test(occurrence)
                  ? longDay(dayOfDate(occurrence))
                  : occurrence}
              </T>
            </View>
          </View>

          <Heading>{t('Yours')}</Heading>
          <View style={{ paddingHorizontal: 16, gap: 14 }}>
            {FIELDS.map(([field, label]) => (
              <View key={field} style={{ gap: 6 }}>
                <T size={14} weight={600} color={theme.text2} nativeID={'checkin-' + field}>
                  {label()}
                </T>
                <TextInput
                  value={values[field]}
                  onChangeText={(text) => {
                    setValues((now) => ({ ...now, [field]: text }))
                    setDirty(true)
                  }}
                  editable={!closed}
                  multiline
                  maxLength={MAX_FIELD}
                  placeholder={PLACEHOLDERS()[field]}
                  placeholderTextColor={theme.text4}
                  selectionColor={theme.accent}
                  accessibilityLabel={label()}
                  accessibilityLabelledBy={'checkin-' + field}
                  style={{
                    minHeight: 84,
                    textAlignVertical: 'top',
                    fontFamily: fonts[400],
                    fontSize: 16,
                    color: theme.text,
                    backgroundColor: theme.surface,
                    borderWidth: 1,
                    borderColor: theme.borderStrong,
                    borderRadius: theme.android ? 8 : 14,
                    paddingHorizontal: 14,
                    paddingTop: 12,
                    paddingBottom: 22
                  }}
                />
                {values[field].length ? (
                  <T
                    size={11}
                    mono
                    faint
                    style={{ position: 'absolute', bottom: 6, end: 12 }}
                    importantForAccessibility='no'
                  >
                    {values[field].length + '/' + MAX_FIELD}
                  </T>
                ) : null}
              </View>
            ))}
            <T size={13} muted>
              {t('One point to a line. Anyone can turn a blocker into a task.')}
            </T>
            {status ? (
              <T
                size={13}
                color={closed ? theme.warning : theme.text3}
                accessibilityLiveRegion='polite'
              >
                {status}
              </T>
            ) : null}
            {note ? (
              <Strip kind={note.kind} style={{ marginHorizontal: 0 }}>
                {note.text}
              </Strip>
            ) : null}
            {!closed ? (
              <Button
                label={saving ? t('Saving…') : t('Save')}
                kind='primary'
                wide
                disabled={!dirty || saving}
                onPress={save}
              />
            ) : null}
          </View>

          <Heading>{t('Everyone’s')}</Heading>
          <Reader roomId={roomId} meetingId={meetingId} occurrence={occurrence} onNote={setNote} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  )
}

function Heading({ children }: { children: string }) {
  return (
    <T
      size={18}
      weight={700}
      accessibilityRole='header'
      style={{ marginTop: 24, marginBottom: 10, marginHorizontal: 20 }}
    >
      {children}
    </T>
  )
}

// The answers, one person at a time (the desktop's reader()): exported for the call's Agenda tab
export function Reader({
  roomId,
  meetingId,
  occurrence,
  onNote
}: {
  roomId: string
  meetingId: string
  occurrence: string
  onNote?: (note: { text: string; kind?: 'ok' | 'warn' }) => void
}) {
  useMeetings()
  const theme = useTheme()
  const found = progress(roomId, meetingId, occurrence)
  const keys = ordered(roomId, found.filled)
  const [shown, setShown] = useState<string | null>(null)
  let at = shown ? keys.indexOf(shown) : 0
  if (at === -1) at = 0
  const go = (step: number) => setShown(keys[(at + step + keys.length) % keys.length])
  const entry = keys.length ? (found.filled.get(keys[at]) ?? null) : null

  return (
    <View style={{ paddingHorizontal: 16, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <T size={11} mono color={theme.text4} style={{ letterSpacing: 1.2 }}>
          {t('ANSWERS')}
        </T>
        <T size={13} muted style={{ flex: 1, textAlign: 'right' }}>
          {summary(found)}
        </T>
      </View>
      <View
        accessibilityLabel={t('Check-in of one person')}
        style={{
          backgroundColor: theme.surface,
          borderWidth: 1,
          borderColor: theme.border,
          borderRadius: 16,
          padding: 16,
          minHeight: 160,
          gap: 12
        }}
      >
        {entry ? (
          <PersonCard
            roomId={roomId}
            meetingId={meetingId}
            occurrence={occurrence}
            entry={entry}
            onNote={onNote}
          />
        ) : (
          <>
            <T size={15} weight={600}>
              {t('Nobody has filled theirs yet.')}
            </T>
            <T size={13} muted>
              {t('Answers show here, one person at a time, as soon as they are saved.')}
            </T>
          </>
        )}
      </View>
      <View
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 }}
      >
        <NavButton
          name='chev-l'
          label={t('Previous person')}
          disabled={keys.length < 2}
          onPress={() => go(-1)}
        />
        <T size={14} mono muted accessibilityLiveRegion='polite'>
          {keys.length ? t('{n} of {total}', { n: at + 1, total: keys.length }) : '0'}
        </T>
        <NavButton
          name='chev-r'
          label={t('Next person')}
          disabled={keys.length < 2}
          onPress={() => go(1)}
        />
      </View>
      <Foot roomId={roomId} found={found} />
    </View>
  )
}

function NavButton({
  name,
  label,
  disabled,
  onPress
}: {
  name: string
  label: string
  disabled: boolean
  onPress: () => void
}) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: theme.android ? 22 : 12,
        borderWidth: 1,
        borderColor: theme.border,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? theme.rowPressed : 'transparent'
      })}
    >
      <Pointing name={name} size={20} color={disabled ? theme.btn2InkOff : theme.text2} />
    </Pressable>
  )
}

function PersonCard({
  roomId,
  meetingId,
  occurrence,
  entry,
  onNote
}: {
  roomId: string
  meetingId: string
  occurrence: string
  entry: Entry
  onNote?: (note: { text: string; kind?: 'ok' | 'warn' }) => void
}) {
  const theme = useTheme()
  const who = person(roomId, entry.key)
  const [asked, setAsked] = useState<Set<string>>(new Set())
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Avatar
          name={who.name || who.tag}
          look={who.look ?? 0}
          photo={who.photo ?? null}
          size={32}
        />
        <T size={17} weight={700}>
          {whoName(roomId, entry.key)}
        </T>
      </View>
      {FIELDS.map(([field, label]) => {
        const lines = entry[field] ? entry[field].split('\n').slice(0, 50) : []
        const blocked = field === 'blockers' && lines.length > 0
        return (
          <View
            key={field}
            style={
              blocked
                ? { borderStartWidth: 3, borderColor: theme.warning, paddingStart: 12, gap: 6 }
                : { gap: 4 }
            }
          >
            <T
              size={11}
              mono
              color={blocked ? theme.warning : theme.text4}
              style={{ letterSpacing: 1.2 }}
            >
              {label().toUpperCase()}
            </T>
            {lines.length === 0 ? (
              <T size={15} muted>
                {field === 'blockers' ? t('Nothing in the way') : t('Nothing written')}
              </T>
            ) : field === 'blockers' ? (
              lines.map((line, i) => {
                const key = entry.key + ':' + line
                const done = entry.made[i] === true || asked.has(key)
                return (
                  <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <T size={15} style={{ flex: 1 }}>
                      {line}
                    </T>
                    <Button
                      small
                      kind='quiet'
                      icon={done ? 'check' : 'plus'}
                      label={done ? t('Task made') : t('Make a task')}
                      accessibilityLabel={
                        done
                          ? t('Task made: {task}', { task: line })
                          : t('Make a task: {task}', { task: line })
                      }
                      disabled={done}
                      onPress={() => {
                        setAsked(new Set([...asked, key]))
                        bus
                          .request(
                            {
                              type: 'make-blocker-task',
                              roomId,
                              meetingId,
                              occurrence,
                              key: entry.key,
                              text: line
                            },
                            (reply) => reply.type === 'task-set' && reply.roomId === roomId,
                            { timeout: 15000 }
                          )
                          .then(() =>
                            onNote?.({ text: t('Added to the room’s tasks'), kind: 'ok' })
                          )
                          .catch((err) => {
                            setAsked(new Set([...asked].filter((one) => one !== key)))
                            onNote?.({
                              text: t(err?.message || 'The room did not answer'),
                              kind: 'warn'
                            })
                          })
                      }}
                    />
                  </View>
                )
              })
            ) : (
              <T size={15}>{entry[field]}</T>
            )}
          </View>
        )
      })}
    </>
  )
}

// The line under the card: the call can be skipped, or who the room is waiting for
function Foot({ roomId, found }: { roomId: string; found: ReturnType<typeof progress> }) {
  const theme = useTheme()
  if (found.complete) {
    return (
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
        <Icon name='check' size={18} color={theme.success} />
        <T size={14} color={theme.text2} style={{ flex: 1 }}>
          {t(
            'Everyone who is going has filled theirs. Read them here and skip the call, or join it.'
          )}
        </T>
      </View>
    )
  }
  if (found.waiting.length > 0) {
    const names = found.waiting.map((key) => whoName(roomId, key)).join(', ')
    const more = found.waiting.length - SHOWN_WAITING
    return (
      <View
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}
        accessible
        accessibilityLabel={t('Waiting for') + ' ' + names}
      >
        <T size={14} muted>
          {t('Waiting for')}
        </T>
        <View style={{ flexDirection: 'row' }}>
          {found.waiting.slice(0, SHOWN_WAITING).map((key, i) => {
            const who = person(roomId, key)
            return (
              <View key={key} style={{ marginStart: i ? -6 : 0 }}>
                <Avatar
                  name={who.name || who.tag}
                  look={who.look ?? 0}
                  photo={who.photo ?? null}
                  size={22}
                />
              </View>
            )
          })}
          {more > 0 ? (
            <T size={12} mono muted style={{ marginStart: 4 }}>
              {'+' + more}
            </T>
          ) : null}
        </View>
        <T size={14} muted style={{ flexShrink: 1 }}>
          {names}
        </T>
      </View>
    )
  }
  return (
    <T size={14} muted>
      {t('Waiting for people to say they are going.')}
    </T>
  )
}

export { isFilled }
