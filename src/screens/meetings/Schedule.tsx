// B10 · Schedule a meeting: the desktop's dialog (schedule/editor.js) as a form page: templates as
// chips (Meeting, Standup, 1:1, Interview), the title, when (date, start, length and time zone,
// this phone's by default) with the platform's pickers, how it repeats, a description, and the
// agenda with each item's minutes and who leads it, its total against the meeting's length.
// Editing a repeating meeting asks whether the change is for this one or all of them; only its
// organizer and the room's owner may (the room checks it too). It goes to the room signed, and
// everyone in it sees it in Upcoming and in the room's messages. A new meeting can instead propose
// 2 to 8 times (1.0.21, find a time): everyone in the room marks each Yes, If needed or No, and the
// organizer picks one, which makes the meeting; a proposal never repeats, reminds or rings.
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  I18nManager,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View
} from 'react-native'
import { useNavigation, useRoute } from '@react-navigation/native'
import * as bus from '../../worker/bus'
import { useTheme } from '../../theme/theme'
import { fonts } from '../../theme/tokens'
import { Avatar, Button, Fit, Icon, Screen, Segmented, Sheet, T, TopBar, confirm } from '../../ui'
import { t, lang, capital } from '../../i18n'
import {
  agendaMinutes,
  findItem,
  listedRooms,
  meetingOf,
  repeats,
  roomMembers,
  roomName,
  useMeetings
} from './state'
import {
  WEEKDAY_LETTERS,
  WEEKDAY_NAMES,
  cityOf,
  instantOf,
  lengthName,
  myZone,
  plusDays,
  repeatLabel,
  shortDate,
  weekdayOfDate,
  zoneName,
  zones
} from './time'
import {
  LENGTHS,
  MAX_AGENDA,
  MAX_DESCRIPTION,
  MAX_ITEM_MINUTES,
  MAX_ITEM_NOTES,
  MAX_TITLE,
  TEMPLATES,
  applyTemplate,
  changeFrom,
  initialState,
  meetingFrom,
  minutesOf,
  newItem,
  proposalFrom,
  ready,
  templateOf,
  zoneOr,
  type AgendaItem,
  type FormState,
  type TemplateId
} from './editor-state'
import { cancelMeeting } from './actions'
import * as ballots from '../../store/ballots'
import { COUNT } from '../../lib/limits'
import { mayAddSlot, mayRemoveSlot, nextSlot, slotIssues, type Slot } from '../../lib/proposals'
import { ChoiceSheet, type Choice } from './parts/Choices'
import { WhenSheet, pickAndroid, type WhenMode } from './parts/WhenPicker'
import { Glyph } from './parts/Glyph'
import { useKeyboardLift } from '../../ui/keyboard'

type Params = {
  roomId?: string
  meetingId?: string
  occurrence?: string
  date?: string
  seed?: string // JSON: { title, minutes, template, date, time, tz, description, agenda }
  propose?: string // '1': opens on Propose times (a proposal's Propose again)
}

type Picking =
  | null
  | 'room'
  | 'length'
  | 'zone'
  | 'repeat'
  | 'ends'
  | { when: WhenMode | 'until' }
  | { owner: number }
  | { slot: number; mode: WhenMode }

let nextRef = 0

function seedOf(raw: unknown) {
  if (typeof raw !== 'string' || raw.length > 20000) return null
  try {
    const seed = JSON.parse(raw)
    return seed && typeof seed === 'object' ? seed : null
  } catch {
    return null
  }
}

export function Schedule() {
  const keyboardInset = useKeyboardLift()
  useMeetings()
  const theme = useTheme()
  const navigation = useNavigation<any>()
  const params = (useRoute().params || {}) as Params
  const editing =
    params.roomId && params.meetingId ? meetingOf(params.roomId, params.meetingId) : null
  const item =
    editing && params.occurrence
      ? findItem(params.roomId!, params.meetingId!, params.occurrence)
      : null
  const scoped = !!editing && repeats(editing) && !!item
  const rooms = listedRooms()

  const [state, setState] = useState<FormState>(() => {
    const first = initialState({
      roomId: params.roomId ?? null,
      date: params.date ?? null,
      meeting: editing,
      item,
      seed: seedOf(params.seed)
    })
    if (!first.roomId && rooms[0]) first.roomId = rooms[0].id
    return first
  })
  const [picking, setPicking] = useState<Picking>(null)
  const [editingItem, setEditingItem] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [cancelling, setCancelling] = useState(false)
  const [carry, setCarry] = useState<{ roomId: string; tasks: any[] } | null>(null)
  const ref = useRef('edit:' + ++nextRef)
  // 1.0.21: one time, or times proposed (a new meeting only); the times start from the form's own
  // date and start, the next one a day on
  const [mode, setMode] = useState<'one' | 'propose'>(() =>
    params.propose === '1' && !editing ? 'propose' : 'one'
  )
  const [slots, setSlots] = useState<Slot[]>(() => {
    const first = { date: state.date, time: state.time }
    return [first, nextSlot(first)]
  })
  const proposing = mode === 'propose' && !editing
  const slotAt = slots.map((slot) => instantOf(slot.date, slot.time, state.tz))
  const slotCheck = slotIssues(slots, slotAt, Date.now())
  const canSave = proposing ? ready(state) && slotCheck.ready : ready(state)

  const set = (change: Partial<FormState>) => {
    setError('')
    setState((now) => ({ ...now, ...change }))
  }

  // The meeting asked to edit came after the screen: start from it
  const loadedFrom = useRef(!!editing)
  useEffect(() => {
    if (loadedFrom.current || !editing) return
    loadedFrom.current = true
    setState(initialState({ roomId: params.roomId ?? null, meeting: editing, item }))
  }, [editing, item, params.roomId])

  useEffect(() => {
    if (params.roomId && params.meetingId) bus.send({ type: 'get-meetings', roomId: params.roomId })
  }, [params.roomId, params.meetingId])

  // Open tasks from the room's earlier meetings, to carry into this agenda (8.4)
  useEffect(() => {
    if (!state.roomId || editing) return
    const roomId = state.roomId
    let live = true
    bus
      .request(
        { type: 'get-tasks', roomId, open: true },
        (reply) => reply.type === 'tasks' && reply.roomId === roomId && reply.open === true,
        { timeout: 5000 }
      )
      .then((message) => {
        if (!live) return
        const tasks = (Array.isArray(message.tasks) ? message.tasks : [])
          .filter((task: any) => task && typeof task === 'object' && !task.done)
          .slice(0, 10)
        setCarry(tasks.length ? { roomId, tasks } : null)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [state.roomId, editing])

  const close = () =>
    navigation.canGoBack() ? navigation.goBack() : navigation.navigate('tab/upcoming')

  const save = async () => {
    if (!canSave || saving) return
    setSaving(true)
    setError('')
    if (proposing) {
      try {
        await ballots.proposeTimes(state.roomId!, proposalFrom(state, slots))
        close()
      } catch (err: any) {
        setSaving(false)
        setError(
          t('Couldn’t propose: {reason}', {
            reason: t(
              err?.message === 'The worker did not answer'
                ? 'The room did not answer'
                : err?.message || ''
            )
          })
        )
      }
      return
    }
    try {
      if (!editing) {
        await bus.request(
          {
            type: 'schedule-meeting',
            roomId: state.roomId,
            ref: ref.current,
            meeting: meetingFrom(state)
          },
          (reply) => reply.type === 'meeting-scheduled' && reply.ref === ref.current,
          { timeout: 20000 }
        )
      } else if (state.scope === 'this' && item) {
        const change = changeFrom(state, editing, item)
        if (Object.keys(change).length > 0) {
          await bus.command(
            {
              type: 'edit-occurrence',
              roomId: state.roomId,
              meetingId: editing.id,
              occurrence: item.occurrence,
              change
            },
            { wait: 2500 }
          )
        }
      } else {
        await bus.command(
          {
            type: 'edit-meeting',
            roomId: state.roomId,
            meetingId: editing.id,
            meeting: meetingFrom(state)
          },
          { wait: 2500 }
        )
      }
      close()
    } catch (err: any) {
      setSaving(false)
      setError(
        t("Couldn't save: {error}", {
          error: t(
            err?.message === 'The worker did not answer'
              ? 'The room did not answer'
              : err?.message || ''
          )
        })
      )
    }
  }

  const single = state.scope === 'this'
  const total = agendaMinutes(state.agenda)
  const roomLabel = state.roomId ? roomName(state.roomId) : t('a room')
  const subtitle = editing
    ? t('Everyone in {room} sees the change.', { room: roomLabel })
    : params.roomId
      ? t('In {room}: everyone in the room sees it and can answer.', { room: roomLabel })
      : t('In one of your rooms: everyone in it sees it and can answer.')
  // The nav bar's Save (B10's shot; the desktop's dialog says Schedule in its footer), the size of
  // its longest label in every language so the title never moves (10.8)
  const submitKey = proposing ? (saving ? 'Proposing…' : 'Propose') : saving ? 'Saving…' : 'Save'
  const submitLabel = t(submitKey)

  const openWhen = (mode: WhenMode | 'until') => {
    const value =
      mode === 'until'
        ? state.until || plusDays(state.date, 28)
        : mode === 'date'
          ? state.date
          : state.time
    const pick = (picked: string) =>
      mode === 'until'
        ? set({ until: picked })
        : mode === 'date'
          ? setDate(picked)
          : set({ time: picked })
    if (Platform.OS === 'android') {
      pickAndroid(
        mode === 'until' ? 'date' : mode,
        value,
        pick,
        mode === 'until' ? { minimum: state.date } : {}
      )
    } else setPicking({ when: mode })
  }
  const setDate = (date: string) =>
    setState((now) => ({
      ...now,
      date,
      until: now.until && now.until < date ? date : now.until
    }))

  // ---- The choices
  const lengths = [...new Set([...LENGTHS, state.minutes])].sort((a, b) => a - b)
  const weekday = WEEKDAY_NAMES()[weekdayOfDate(state.date)]
  const repeatChoices: Choice[] = [
    { value: 'none', label: t("Doesn't repeat") },
    { value: 'daily', label: t('Every day') },
    { value: 'weekdays', label: t('Every weekday (Mon to Fri)') },
    { value: 'weekly', label: t('Weekly on {weekday}s', { weekday }) },
    { value: 'biweekly', label: t('Every 2 weeks') },
    { value: 'monthly', label: t('Monthly on day {day}', { day: Number(state.date.slice(8)) }) }
  ]
  const zoneChoices = useMemo<Choice[]>(
    () => zones().map((tz) => ({ value: tz, label: zoneName(tz) })),
    []
  )
  const repeatShort =
    {
      weekdays: t('Every weekday'),
      biweekly: repeatLabel({ repeat: { freq: 'biweekly', days: state.days }, date: state.date })
    }[state.freq as 'weekdays' | 'biweekly'] ??
    repeatChoices.find((choice) => choice.value === state.freq)?.label

  // The line under the fields: when it is, in this phone's words
  const summary = useMemo(() => {
    // the times are written in the meeting's own zone (the Time zone row), each said in the
    // room's card in every device's own clock
    if (proposing) {
      return t('{count} times proposed · {length}', {
        count: slots.length,
        length: lengthName(state.minutes)
      })
    }
    const start = instantOf(state.date, state.time, state.tz)
    if (!Number.isFinite(start)) return ''
    const local = new Intl.DateTimeFormat(lang, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(start)
    let line = capital(local) + ', ' + lengthName(state.minutes)
    if (state.tz !== myZone()) line += ' · ' + t('your time')
    if (state.scope !== 'this' && state.freq !== 'none') {
      line +=
        ' · ' +
        repeatLabel({
          date: state.date,
          repeat: { freq: state.freq, days: state.days, until: state.until }
        })
    }
    return line
  }, [state, proposing, slots.length])

  const members = state.roomId ? roomMembers(state.roomId) : []
  const ownerName = (key: string | null) => {
    if (!key) return t('Anyone')
    const member = members.find((one) => one.key === key)
    if (member?.me) return t('You')
    return member?.name || '#' + key.slice(0, 4)
  }
  const ownerChoices: Choice[] = [
    { value: '', label: t('Anyone') },
    ...members.slice(0, 500).map((member) => ({
      value: member.key,
      label: member.me ? t('You') : member.name || '#' + (member.tag || member.key.slice(0, 4)),
      left: (
        <Avatar
          name={member.name || member.tag}
          look={member.look ?? 0}
          photo={member.photo ?? null}
          size={28}
        />
      )
    }))
  ]

  const setItem = (index: number, change: Partial<AgendaItem>) =>
    setState((now) => ({
      ...now,
      agendaTouched: true,
      agenda: now.agenda.map((entry, i) => (i === index ? { ...entry, ...change } : entry))
    }))
  const addItem = () => {
    if (state.agenda.length >= MAX_AGENDA) return
    setState((now) => ({ ...now, agendaTouched: true, agenda: [...now.agenda, newItem('', 5)] }))
    setEditingItem(state.agenda.length)
  }

  // Edit's Cancel meeting: this occurrence or every one of a repeating meeting, else the meeting
  const destroy = async () => {
    if (!editing) return
    if (repeats(editing) && item) {
      setCancelling(true)
      return
    }
    const sure = await confirm({
      title: t('Cancel meeting'),
      message: state.title,
      action: t('Cancel meeting'),
      cancel: t('Back'),
      destructive: true
    })
    if (!sure || !state.roomId) return
    bus
      .command(
        { type: 'cancel-meeting', roomId: state.roomId, meetingId: editing.id },
        { wait: 3000 }
      )
      .then(close)
      .catch((err) => setError(t("Couldn't cancel the meeting") + ': ' + t(err?.message || '')))
  }

  return (
    <Screen>
      <TopBar
        left={
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('Cancel')}
            onPress={close}
            hitSlop={8}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}
          >
            <View style={{ transform: [{ scaleX: I18nManager.isRTL ? -1 : 1 }] }}>
              <Icon name='arrow-l' color={theme.android ? theme.text : theme.accent} />
            </View>
            {theme.ios ? (
              <T size={17} weight={600} color={theme.accent}>
                {t('Cancel')}
              </T>
            ) : null}
          </Pressable>
        }
        title={editing ? t('Edit meeting') : t('Schedule a meeting')}
        subtitle={subtitle}
        actions={
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={submitLabel}
            accessibilityHint={
              proposing && !canSave ? t('Add a title and at least two times') : undefined
            }
            accessibilityState={{ disabled: !canSave || saving }}
            disabled={!canSave || saving}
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
            <Fit
              inline
              show={submitKey}
              also={['Save', 'Saving…', 'Propose', 'Proposing…']}
              render={(text) => (
                <T
                  size={17}
                  weight={700}
                  color={!canSave || saving ? theme.btnQuietInkOff : theme.accent}
                  numberOfLines={1}
                >
                  {text}
                </T>
              )}
            />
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
          {scoped ? (
            <Segmented
              style={{ marginTop: 4, marginBottom: 4 }}
              value={state.scope}
              onChange={(value) =>
                setState(
                  initialState({
                    roomId: state.roomId,
                    meeting: editing,
                    item,
                    scope: value as 'this' | 'all'
                  })
                )
              }
              options={[
                {
                  value: 'this',
                  label: t('This one, {date}', { date: shortDate(item!.occurrence) })
                },
                { value: 'all', label: t('All of them') }
              ]}
            />
          ) : null}
          {!editing ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 4 }}
              accessibilityRole='radiogroup'
              accessibilityLabel={t('Start from')}
            >
              {(Object.keys(TEMPLATES) as TemplateId[]).map((id) => {
                const template = TEMPLATES[id]
                const on = state.template === id
                const meta =
                  lengthName(template.minutes) +
                  (template.agenda.length
                    ? ' · ' +
                      (template.agenda.length === 1
                        ? t('1 item')
                        : t('{count} items', { count: template.agenda.length }))
                    : '')
                return (
                  <Pressable
                    key={id}
                    accessibilityRole='radio'
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={template.label() + ', ' + meta}
                    onPress={() => setState((now) => applyTemplate(now, id))}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      minHeight: 44,
                      paddingHorizontal: 14,
                      borderRadius: 999,
                      borderWidth: 1,
                      backgroundColor: pressed
                        ? theme.rowPressed
                        : on
                          ? theme.accentSoft
                          : theme.surface2,
                      borderColor: on ? theme.accentBorder : theme.border
                    })}
                  >
                    <T size={14} weight={600} color={on ? theme.accent : theme.text2}>
                      {template.label() + ' · ' + meta}
                    </T>
                  </Pressable>
                )
              })}
            </ScrollView>
          ) : null}

          {!params.roomId && !editing ? (
            <FormGroup>
              <Row label={t('Room')} value={roomLabel} chevron onPress={() => setPicking('room')} />
            </FormGroup>
          ) : null}

          {!editing ? (
            <View style={{ marginTop: 12 }}>
              <T
                size={12}
                weight={600}
                color={theme.text4}
                style={{
                  letterSpacing: 1.2,
                  textTransform: 'uppercase',
                  marginHorizontal: 20,
                  marginBottom: 6
                }}
              >
                {t('When')}
              </T>
              <Segmented
                value={mode}
                onChange={(value) => {
                  setError('')
                  // back to one time: the first time proposed is the meeting's date and start
                  if (value === 'one' && mode === 'propose') {
                    setDate(slots[0].date)
                    set({ time: slots[0].time })
                  }
                  if (value === 'propose' && mode === 'one') {
                    const first = { date: state.date, time: state.time }
                    setSlots((now) => [first, ...now.slice(1)])
                  }
                  setMode(value as 'one' | 'propose')
                }}
                options={[
                  { value: 'one', label: t('One time') },
                  { value: 'propose', label: t('Propose times') }
                ]}
              />
            </View>
          ) : null}

          <FormGroup>
            <View style={rowStyle(theme)}>
              <T weight={600}>{t('Title')}</T>
              <TextInput
                value={state.title}
                onChangeText={(title) => set({ title, titleTouched: true })}
                maxLength={MAX_TITLE}
                placeholder={t('{template} title', {
                  template: TEMPLATES[templateOf(state.template)].label()
                })}
                placeholderTextColor={theme.text4}
                selectionColor={theme.accent}
                accessibilityLabel={t('Title')}
                autoCorrect
                returnKeyType='done'
                style={{
                  flex: 1,
                  textAlign: 'right',
                  fontFamily: fonts[400],
                  fontSize: 15,
                  color: theme.text,
                  paddingVertical: 8
                }}
              />
            </View>
            {proposing ? null : (
              <Row
                label={t('Date')}
                value={shortDate(state.date)}
                mono
                onPress={() => openWhen('date')}
              />
            )}
            {proposing ? null : (
              <Row
                label={t('Start|time')}
                value={timeText(state.time)}
                mono
                onPress={() => openWhen('time')}
              />
            )}
            <Row
              label={t('Length')}
              value={lengthName(state.minutes)}
              chevron
              onPress={() => setPicking('length')}
            />
            <Row
              label={t('Time zone')}
              value={
                state.tz === myZone()
                  ? t('{city} (yours)', { city: cityOf(state.tz) })
                  : cityOf(state.tz)
              }
              chevron
              disabled={single}
              onPress={() => setPicking('zone')}
            />
            {single || proposing ? null : (
              <Row
                label={t('Repeats')}
                value={repeatShort || ''}
                chevron
                onPress={() => setPicking('repeat')}
              />
            )}
            {!single && !proposing && (state.freq === 'weekly' || state.freq === 'biweekly') ? (
              <Days days={state.days} onChange={(days) => set({ days })} />
            ) : null}
            {!single && !proposing && state.freq !== 'none' ? (
              <Row
                label={t('Ends')}
                value={state.until ? t('Ends on a date') : t('Never ends')}
                chevron
                onPress={() => setPicking('ends')}
              />
            ) : null}
            {!single && !proposing && state.freq !== 'none' && state.until ? (
              <Row
                label={t('Last date')}
                value={shortDate(state.until)}
                mono
                onPress={() => openWhen('until')}
              />
            ) : null}
          </FormGroup>

          {proposing ? (
            <ProposeTimes
              slots={slots}
              same={slotCheck.same}
              past={slotCheck.past}
              onPick={(slot, which) => {
                const value = which === 'date' ? slots[slot].date : slots[slot].time
                const put = (picked: string) =>
                  setSlots((now) =>
                    now.map((one, i) => (i === slot ? { ...one, [which]: picked } : one))
                  )
                if (Platform.OS === 'android') pickAndroid(which, value, put)
                else setPicking({ slot, mode: which })
              }}
              onAdd={() =>
                setSlots((now) => (mayAddSlot(now) ? [...now, nextSlot(now[now.length - 1])] : now))
              }
              onRemove={(slot) => setSlots((now) => now.filter((_, i) => i !== slot))}
            />
          ) : null}

          {summary ? (
            <View
              style={{
                flexDirection: 'row',
                gap: 6,
                marginTop: 8,
                marginHorizontal: 20,
                paddingHorizontal: theme.ios ? 20 : 0
              }}
            >
              <Icon name='clock' size={18} color={theme.text3} />
              <T size={13} muted style={{ flex: 1 }} accessibilityLiveRegion='polite'>
                {summary}
              </T>
            </View>
          ) : null}
          {proposing ? (
            <View
              style={{
                flexDirection: 'row',
                gap: 8,
                marginHorizontal: 20,
                marginTop: 12,
                padding: 12,
                borderRadius: 12,
                backgroundColor: theme.surface2
              }}
            >
              <Icon name='info' size={18} color={theme.text3} />
              <View style={{ flex: 1, gap: 6 }}>
                <T size={13} color={theme.text2}>
                  {t(
                    'Everyone in the room marks each time Yes, If needed or No, and you pick one. Their answers are seen by the room.'
                  )}
                </T>
                <T size={13} color={theme.text2}>
                  {t(
                    'People on a Capy before 1.0.21 or a phone before 0.0.11 see a line saying you proposed times, and the meeting once you pick one; they can’t answer.'
                  )}
                </T>
              </View>
            </View>
          ) : null}

          <FormGroup>
            <TextInput
              value={state.description}
              onChangeText={(description) => set({ description })}
              maxLength={MAX_DESCRIPTION}
              multiline
              placeholder={t('Add a description, a link or what to prepare')}
              placeholderTextColor={theme.text4}
              selectionColor={theme.accent}
              accessibilityLabel={t('Description')}
              style={{
                minHeight: 72,
                textAlignVertical: 'top',
                fontFamily: fonts[400],
                fontSize: 15,
                color: theme.text,
                paddingVertical: 12,
                paddingHorizontal: theme.android ? 20 : 16,
                backgroundColor: theme.ios ? theme.surface : 'transparent'
              }}
            />
          </FormGroup>

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'baseline',
              gap: 8,
              marginTop: 20,
              marginHorizontal: 20,
              marginBottom: 2
            }}
          >
            <Glyph name='agenda' size={16} color={theme.text4} />
            <T
              size={12}
              weight={600}
              color={theme.text4}
              accessibilityRole='header'
              style={{ letterSpacing: 1.2, textTransform: 'uppercase' }}
            >
              {t('Agenda')}
            </T>
            <T
              size={12}
              mono
              color={total > state.minutes ? theme.warning : theme.text4}
              accessibilityLabel={
                total > state.minutes
                  ? t('The agenda runs {count} min over the meeting', {
                      count: total - state.minutes
                    })
                  : undefined
              }
            >
              {t('{total} of {length} min', { total, length: state.minutes })}
            </T>
          </View>
          <FormGroup>
            {state.agenda.map((entry, index) => (
              <Pressable
                key={entry.id}
                accessibilityRole='button'
                accessibilityLabel={[
                  t('Item {number}', { number: index + 1 }),
                  entry.title || t('Topic'),
                  t('{count} min', { count: entry.minutes }),
                  ownerName(entry.owner)
                ].join(', ')}
                onPress={() => setEditingItem(index)}
                style={({ pressed }) => [
                  rowStyle(theme),
                  pressed ? { backgroundColor: theme.rowPressed } : null
                ]}
              >
                <T size={12} mono muted>
                  {String(index + 1)}
                </T>
                <T
                  weight={600}
                  numberOfLines={1}
                  color={entry.title ? theme.text : theme.text4}
                  style={{ flex: 1 }}
                >
                  {entry.title || t('Topic')}
                </T>
                <T size={15} mono muted>
                  {t('{count} min', { count: entry.minutes })}
                </T>
                <T size={15} muted numberOfLines={1} style={{ maxWidth: 110 }}>
                  {ownerName(entry.owner)}
                </T>
              </Pressable>
            ))}
            {state.agenda.length === 0 ? (
              <View style={rowStyle(theme)}>
                <T size={14} muted style={{ flex: 1 }}>
                  {t('No agenda yet. Add the topics, with their minutes and who leads each.')}
                </T>
              </View>
            ) : null}
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={t('Add item')}
              accessibilityState={{ disabled: state.agenda.length >= MAX_AGENDA }}
              disabled={state.agenda.length >= MAX_AGENDA}
              onPress={addItem}
              style={({ pressed }) => [
                rowStyle(theme),
                pressed ? { backgroundColor: theme.rowPressed } : null
              ]}
            >
              <View style={{ width: 24, alignItems: 'center' }}>
                <Icon
                  name='plus'
                  size={18}
                  color={state.agenda.length >= MAX_AGENDA ? theme.btn2InkOff : theme.accent}
                />
              </View>
              <T
                weight={600}
                color={state.agenda.length >= MAX_AGENDA ? theme.btn2InkOff : theme.accent}
              >
                {t('Add item')}
              </T>
            </Pressable>
          </FormGroup>

          {carry && carry.roomId === state.roomId && !editing ? (
            <View style={{ marginHorizontal: 20, marginTop: 12, gap: 8 }}>
              <T size={13} muted>
                {t('From earlier meetings in this room')}
              </T>
              <Button
                small
                kind='ghost'
                icon='plus'
                style={{ alignSelf: 'flex-start' }}
                label={
                  carry.tasks.length === 1
                    ? t('Add 1 open task')
                    : t('Add {count} open tasks', { count: carry.tasks.length })
                }
                onPress={() => {
                  setState((now) => {
                    const agenda = [...now.agenda]
                    for (const task of carry.tasks) {
                      if (agenda.length >= MAX_AGENDA) break
                      const words = String(task.title || task.text || task.task || '').slice(0, 100)
                      if (!words) continue
                      const entry = newItem(t('Follow up: {task}', { task: words }), 5)
                      if (typeof task.owner === 'string' && /^[0-9a-f]{64}$/.test(task.owner)) {
                        entry.owner = task.owner
                      }
                      agenda.push(entry)
                    }
                    return { ...now, agenda, agendaTouched: true }
                  })
                  setCarry(null)
                }}
              />
            </View>
          ) : null}

          {error ? (
            <T
              size={14}
              color={theme.danger}
              style={{ marginHorizontal: 20, marginTop: 14 }}
              accessibilityRole='alert'
            >
              {error}
            </T>
          ) : null}

          {editing ? (
            <View style={{ marginHorizontal: 16, marginTop: 24 }}>
              <Button
                label={t('Cancel meeting')}
                kind='ghost'
                icon='trash'
                wide
                onPress={destroy}
                style={{ borderColor: theme.dangerBorder }}
              />
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>

      <ChoiceSheet
        visible={picking === 'room'}
        title={t('Room')}
        value={state.roomId}
        choices={rooms.map((room) => ({ value: room.id, label: room.name || t('a room') }))}
        onPick={(roomId) => {
          setPicking(null)
          set({ roomId })
        }}
        onClose={() => setPicking(null)}
      />
      <ChoiceSheet
        visible={picking === 'length'}
        title={t('Length')}
        value={String(state.minutes)}
        choices={lengths.map((n) => ({ value: String(n), label: lengthName(n) }))}
        onPick={(value) => {
          setPicking(null)
          set({ minutes: minutesOf(value, state.minutes) })
        }}
        onClose={() => setPicking(null)}
      />
      <ChoiceSheet
        visible={picking === 'zone'}
        title={t('Time zone')}
        value={state.tz}
        search
        choices={zoneChoices}
        onPick={(tz) => {
          setPicking(null)
          set({ tz: zoneOr(tz, state.tz) })
        }}
        onClose={() => setPicking(null)}
      />
      <ChoiceSheet
        visible={picking === 'repeat'}
        title={t('Repeats')}
        value={state.freq}
        choices={repeatChoices}
        onPick={(freq) => {
          setPicking(null)
          setState((now) => ({
            ...now,
            freq,
            days:
              (freq === 'weekly' || freq === 'biweekly') && now.days.length === 0
                ? [weekdayOfDate(now.date)]
                : now.days
          }))
        }}
        onClose={() => setPicking(null)}
      />
      <ChoiceSheet
        visible={picking === 'ends'}
        title={t('Ends')}
        value={state.until ? 'on' : 'never'}
        choices={[
          { value: 'never', label: t('Never ends') },
          { value: 'on', label: t('Ends on a date') }
        ]}
        onPick={(value) => {
          setPicking(null)
          set({ until: value === 'on' ? state.until || plusDays(state.date, 28) : null })
        }}
        onClose={() => setPicking(null)}
      />
      <ChoiceSheet
        visible={cancelling}
        title={t('Cancel meeting')}
        choices={
          item
            ? [
                {
                  value: 'one',
                  label: t('Cancel {date} only', { date: shortDate(item.occurrence) }),
                  danger: true
                },
                { value: 'all', label: t('Cancel every one'), danger: true }
              ]
            : []
        }
        onPick={(value) => {
          setCancelling(false)
          if (!item) return
          cancelMeeting(item, { only: value === 'one' })
            .then(close)
            .catch((err) =>
              setError(t("Couldn't cancel the meeting") + ': ' + t(err?.message || ''))
            )
        }}
        onClose={() => setCancelling(false)}
      />
      {typeof picking === 'object' && picking && 'when' in picking ? (
        <WhenSheet
          visible
          mode={picking.when === 'until' ? 'date' : picking.when}
          value={
            picking.when === 'until'
              ? state.until || plusDays(state.date, 28)
              : picking.when === 'date'
                ? state.date
                : state.time
          }
          minimum={picking.when === 'until' ? state.date : undefined}
          onPick={(value) =>
            picking.when === 'until'
              ? set({ until: value })
              : picking.when === 'date'
                ? setDate(value)
                : set({ time: value })
          }
          onClose={() => setPicking(null)}
        />
      ) : null}
      {typeof picking === 'object' && picking && 'slot' in picking ? (
        <WhenSheet
          visible
          mode={picking.mode}
          value={picking.mode === 'date' ? slots[picking.slot].date : slots[picking.slot].time}
          onPick={(value) =>
            setSlots((now) =>
              now.map((one, i) => (i === picking.slot ? { ...one, [picking.mode]: value } : one))
            )
          }
          onClose={() => setPicking(null)}
        />
      ) : null}
      <ItemSheet
        index={editingItem}
        entry={editingItem !== null ? (state.agenda[editingItem] ?? null) : null}
        count={state.agenda.length}
        ownerName={ownerName}
        ownerChoices={ownerChoices}
        onChange={(change) => editingItem !== null && setItem(editingItem, change)}
        onMove={(to) => {
          if (editingItem === null) return
          setState((now) => {
            const agenda = [...now.agenda]
            const [entry] = agenda.splice(editingItem, 1)
            agenda.splice(to, 0, entry)
            return { ...now, agenda, agendaTouched: true }
          })
          setEditingItem(to)
        }}
        onRemove={() => {
          if (editingItem === null) return
          setState((now) => ({
            ...now,
            agendaTouched: true,
            agenda: now.agenda.filter((_, i) => i !== editingItem)
          }))
          setEditingItem(null)
        }}
        onClose={() => setEditingItem(null)}
      />
    </Screen>
  )
}

function timeText(time: string) {
  const [h, m] = time.split(':').map(Number)
  const at = new Date()
  at.setHours(h, m, 0, 0)
  return new Intl.DateTimeFormat(lang === 'en' ? undefined : lang, {
    hour: '2-digit',
    minute: '2-digit'
  }).format(at)
}

function rowStyle(theme: ReturnType<typeof useTheme>) {
  return {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    minHeight: 52,
    paddingVertical: theme.android ? 14 : 10,
    paddingHorizontal: theme.android ? 20 : 16,
    backgroundColor: theme.ios ? theme.surface : 'transparent'
  }
}

// .group with .cell rows: inset-grouped on iOS, full-bleed with dividers on Android
function FormGroup({ children }: { children: React.ReactNode }) {
  const theme = useTheme()
  const items = (Array.isArray(children) ? children.flat() : [children]).filter(Boolean)
  return (
    <View
      style={
        theme.ios
          ? {
              marginHorizontal: 16,
              marginTop: 12,
              backgroundColor: theme.surface,
              borderWidth: 1,
              borderColor: theme.border,
              borderRadius: 16,
              overflow: 'hidden'
            }
          : { marginTop: 8 }
      }
    >
      {items.map((child, i) => (
        <View
          key={i}
          style={
            i < items.length - 1 ? { borderBottomWidth: 1, borderColor: theme.border } : undefined
          }
        >
          {child}
        </View>
      ))}
    </View>
  )
}

function Row({
  label,
  value,
  mono,
  chevron,
  disabled,
  onPress
}: {
  label: string
  value: string
  mono?: boolean
  chevron?: boolean
  disabled?: boolean
  onPress: () => void
}) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label + ', ' + value}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        rowStyle(theme),
        pressed ? { backgroundColor: theme.rowPressed } : null
      ]}
    >
      <T weight={600} color={disabled ? theme.btn2InkOff : theme.text} style={{ flex: 1 }}>
        {label}
      </T>
      <T
        size={15}
        mono={mono}
        color={disabled ? theme.btn2InkOff : theme.text3}
        numberOfLines={1}
        style={{ flexShrink: 1 }}
      >
        {value}
      </T>
      {chevron ? <Icon name='chev-d' size={18} color={theme.text3} /> : null}
    </Pressable>
  )
}

// Which weekdays a weekly meeting is on: seven toggles, at least one on
function Days({ days, onChange }: { days: number[]; onChange: (days: number[]) => void }) {
  const theme = useTheme()
  const letters = WEEKDAY_LETTERS()
  const names = WEEKDAY_NAMES()
  return (
    <View
      accessibilityRole='none'
      accessibilityLabel={t('On these days')}
      style={[rowStyle(theme), { justifyContent: 'space-between', gap: 4 }]}
    >
      {[1, 2, 3, 4, 5, 6, 0].map((day) => {
        const on = days.includes(day)
        return (
          <Pressable
            key={day}
            accessibilityRole='checkbox'
            accessibilityState={{ checked: on }}
            accessibilityLabel={names[day]}
            onPress={() => {
              const next = on ? days.filter((d) => d !== day) : [...days, day]
              onChange(next.length ? next.sort((a, b) => a - b) : [day])
            }}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? theme.accent : theme.surface2,
              borderWidth: 1,
              borderColor: on ? theme.accent : theme.border
            }}
          >
            <T size={14} weight={700} color={on ? theme.onAccent : theme.text2}>
              {letters[day]}
            </T>
          </Pressable>
        )
      })}
    </View>
  )
}

// One agenda item, edited in a sheet: its topic, minutes, who leads it, notes; moved or removed
function ItemSheet({
  index,
  entry,
  count,
  ownerName,
  ownerChoices,
  onChange,
  onMove,
  onRemove,
  onClose
}: {
  index: number | null
  entry: AgendaItem | null
  count: number
  ownerName: (key: string | null) => string
  ownerChoices: Choice[]
  onChange: (change: Partial<AgendaItem>) => void
  onMove: (to: number) => void
  onRemove: () => void
  onClose: () => void
}) {
  const theme = useTheme()
  const [choosingOwner, setChoosingOwner] = useState(false)
  if (index === null || !entry) return null
  const step = (by: number) =>
    onChange({ minutes: Math.max(0, Math.min(MAX_ITEM_MINUTES, entry.minutes + by)) })
  const input = {
    fontFamily: fonts[400],
    fontSize: 16,
    color: theme.text,
    borderWidth: 1,
    borderColor: theme.borderStrong,
    borderRadius: theme.android ? 8 : 14,
    backgroundColor: theme.surface,
    paddingHorizontal: 14,
    paddingVertical: 12
  }
  // One sheet: the item's fields, or (Who leads it) the room's people in its place; never a
  // second sheet over the first, which iOS can't present while one slides away
  return (
    <Sheet visible onClose={() => (choosingOwner ? setChoosingOwner(false) : onClose())}>
      {choosingOwner ? (
        <ScrollView keyboardShouldPersistTaps='handled' style={{ maxHeight: 460 }}>
          <T
            size={13}
            weight={600}
            color={theme.text4}
            accessibilityRole='header'
            style={{ letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 6 }}
          >
            {t('Who leads it')}
          </T>
          {ownerChoices.map((choice) => {
            const on = choice.value === (entry.owner || '')
            return (
              <Pressable
                key={choice.value}
                accessibilityRole='radio'
                accessibilityState={{ checked: on }}
                accessibilityLabel={choice.label}
                onPress={() => {
                  setChoosingOwner(false)
                  onChange({ owner: choice.value || null })
                }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  minHeight: 52,
                  paddingVertical: 10,
                  paddingHorizontal: 4,
                  borderBottomWidth: 1,
                  borderColor: theme.border,
                  backgroundColor: pressed ? theme.rowPressed : 'transparent'
                })}
              >
                {choice.left}
                <T weight={600} color={on ? theme.accent : theme.text} style={{ flex: 1 }}>
                  {choice.label}
                </T>
                {on ? <Icon name='check' size={20} color={theme.accent} /> : null}
              </Pressable>
            )
          })}
        </ScrollView>
      ) : (
        <ScrollView
          keyboardShouldPersistTaps='handled'
          contentContainerStyle={{ gap: 12, paddingBottom: 8 }}
        >
          <T
            size={13}
            weight={600}
            color={theme.text4}
            style={{ letterSpacing: 1.2, textTransform: 'uppercase' }}
          >
            {t('Item {number}', { number: index + 1 })}
          </T>
          <TextInput
            value={entry.title}
            onChangeText={(title) => onChange({ title })}
            maxLength={MAX_TITLE}
            placeholder={t('Topic')}
            placeholderTextColor={theme.text4}
            selectionColor={theme.accent}
            accessibilityLabel={t('Item {number}', { number: index + 1 })}
            autoFocus={!entry.title}
            returnKeyType='done'
            style={input}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <T weight={600} style={{ flex: 1 }}>
              {t('Minutes for item {number}', { number: index + 1 })}
            </T>
            <StepButton name='minus' label='−' onPress={() => step(-5)} />
            <T
              size={16}
              mono
              style={{ minWidth: 64, textAlign: 'center' }}
              accessibilityLiveRegion='polite'
            >
              {t('{count} min', { count: entry.minutes })}
            </T>
            <StepButton name='plus' label='+' onPress={() => step(5)} />
          </View>
          <Pressable
            accessibilityRole='button'
            accessibilityLabel={t('Who leads it') + ', ' + ownerName(entry.owner)}
            onPress={() => setChoosingOwner(true)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              minHeight: 48,
              backgroundColor: pressed ? theme.rowPressed : 'transparent'
            })}
          >
            <T weight={600} style={{ flex: 1 }}>
              {t('Who leads it')}
            </T>
            <T muted>{ownerName(entry.owner)}</T>
            <Icon name='chev-d' size={18} color={theme.text3} />
          </Pressable>
          <TextInput
            value={entry.notes}
            onChangeText={(notes) => onChange({ notes })}
            maxLength={MAX_ITEM_NOTES}
            multiline
            placeholder={t('Notes, links, what to prepare')}
            placeholderTextColor={theme.text4}
            selectionColor={theme.accent}
            accessibilityLabel={t('Notes for item {number}', { number: index + 1 })}
            style={[input, { minHeight: 64, textAlignVertical: 'top' }]}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              label={t('Move up')}
              small
              disabled={index === 0}
              onPress={() => onMove(index - 1)}
              style={{ flex: 1 }}
            />
            <Button
              label={t('Move down')}
              small
              disabled={index >= count - 1}
              onPress={() => onMove(index + 1)}
              style={{ flex: 1 }}
            />
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              label={t('Remove')}
              kind='ghost'
              icon='trash'
              onPress={onRemove}
              style={{ flex: 1, borderColor: theme.dangerBorder }}
            />
            <Button label={t('Done')} kind='primary' onPress={onClose} style={{ flex: 1 }} />
          </View>
        </ScrollView>
      )}
    </Sheet>
  )
}

// Find a time's times (1.0.21): a row each, numbered, its date and start in the meeting's own zone
// (the platform's pickers), an × from the third, what's wrong with it under it; Add a time up to 8
function ProposeTimes({
  slots,
  same,
  past,
  onPick,
  onAdd,
  onRemove
}: {
  slots: Slot[]
  same: number[]
  past: number[]
  onPick: (slot: number, which: WhenMode) => void
  onAdd: () => void
  onRemove: (slot: number) => void
}) {
  const theme = useTheme()
  const more = mayAddSlot(slots)
  return (
    <>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'baseline',
          marginTop: 20,
          marginHorizontal: 20,
          marginBottom: 2
        }}
      >
        <T
          size={12}
          weight={600}
          color={theme.text4}
          accessibilityRole='header'
          style={{ flex: 1, letterSpacing: 1.2, textTransform: 'uppercase' }}
        >
          {t('Times to propose')}
        </T>
        <T size={12} mono color={theme.text4}>
          {t('{count} of {total}', { count: slots.length, total: COUNT.proposalSlotsMax })}
        </T>
      </View>
      <FormGroup>
        {slots.map((slot, i) => {
          const problem = same.includes(i)
            ? t('Two times are the same')
            : past.includes(i)
              ? t('This time has passed')
              : ''
          return (
            <View key={i} style={[rowStyle(theme), { flexWrap: 'wrap', rowGap: 4 }]}>
              <T size={12} mono muted style={{ width: 16 }}>
                {String(i + 1)}
              </T>
              <Pressable
                accessibilityRole='button'
                accessibilityLabel={
                  t('Time {number}', { number: i + 1 }) +
                  ', ' +
                  t('Date') +
                  ', ' +
                  shortDate(slot.date)
                }
                onPress={() => onPick(i, 'date')}
                hitSlop={6}
                style={({ pressed }) => ({
                  flex: 1,
                  minHeight: 40,
                  justifyContent: 'center',
                  paddingHorizontal: 10,
                  borderRadius: 10,
                  backgroundColor: pressed ? theme.rowPressed : theme.surface2
                })}
              >
                <T size={15} mono color={problem ? theme.danger : theme.text}>
                  {shortDate(slot.date)}
                </T>
              </Pressable>
              <Pressable
                accessibilityRole='button'
                accessibilityLabel={
                  t('Time {number}', { number: i + 1 }) +
                  ', ' +
                  t('Start|time') +
                  ', ' +
                  timeText(slot.time)
                }
                onPress={() => onPick(i, 'time')}
                hitSlop={6}
                style={({ pressed }) => ({
                  minHeight: 40,
                  minWidth: 76,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 10,
                  borderRadius: 10,
                  backgroundColor: pressed ? theme.rowPressed : theme.surface2
                })}
              >
                <T size={15} mono color={problem ? theme.danger : theme.text}>
                  {timeText(slot.time)}
                </T>
              </Pressable>
              {mayRemoveSlot(i) ? (
                <Pressable
                  accessibilityRole='button'
                  accessibilityLabel={t('Remove time {number}', { number: i + 1 })}
                  onPress={() => onRemove(i)}
                  hitSlop={8}
                  style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Icon name='x' size={18} color={theme.text3} />
                </Pressable>
              ) : (
                <View style={{ width: 32 }} />
              )}
              {problem ? (
                <T
                  size={13}
                  color={theme.danger}
                  accessibilityLiveRegion='polite'
                  style={{ width: '100%', paddingStart: 28 }}
                >
                  {problem}
                </T>
              ) : null}
            </View>
          )
        })}
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={
            more ? t('Add a time') : t('Up to {count} times', { count: COUNT.proposalSlotsMax })
          }
          accessibilityState={{ disabled: !more }}
          disabled={!more}
          onPress={onAdd}
          style={({ pressed }) => [
            rowStyle(theme),
            pressed ? { backgroundColor: theme.rowPressed } : null
          ]}
        >
          <View style={{ width: 24, alignItems: 'center' }}>
            <Icon name='plus' size={18} color={more ? theme.accent : theme.btn2InkOff} />
          </View>
          <T weight={600} color={more ? theme.accent : theme.btn2InkOff}>
            {more ? t('Add a time') : t('Up to {count} times', { count: COUNT.proposalSlotsMax })}
          </T>
        </Pressable>
      </FormGroup>
    </>
  )
}

function StepButton({ label, onPress }: { name: string; label: string; onPress: () => void }) {
  const theme = useTheme()
  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label === '+' ? t('5 more minutes') : t('5 fewer minutes')}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 22,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? theme.rowPressed : theme.surface2,
        borderWidth: 1,
        borderColor: theme.borderStrong
      })}
    >
      <T size={20} weight={600}>
        {label}
      </T>
    </Pressable>
  )
}
