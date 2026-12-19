import { useEffect, useMemo, useRef, useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native'
import { useNavigation, useRoute } from '@react-navigation/native'
import * as bus from '../../worker/bus'
import { useTheme } from '../../theme/theme'
import { Button, Screen, Segmented, T, confirm } from '../../ui'
import { t, lang, capital } from '../../i18n'
import {
  findItem,
  listedRooms,
  meetingOf,
  repeats,
  roomMembers,
  roomName,
  useMeetings
} from './state'
import {
  WEEKDAY_NAMES,
  instantOf,
  lengthName,
  myZone,
  plusDays,
  repeatLabel,
  shortDate,
  weekdayOfDate
} from './time'
import {
  applyTemplate,
  changeFrom,
  initialState,
  meetingFrom,
  proposalFrom,
  ready,
  type AgendaItem,
  type FormState
} from './editor-state'
import * as ballots from '../../store/ballots'
import { nextSlot, slotIssues, type Slot } from '../../lib/proposals'
import type { Choice } from './parts/Choices'
import { pickAndroid, type WhenMode } from './parts/WhenPicker'
import { Description, FormGroup, Row, Summary, Templates, WhenSwitch } from './parts/Form'
import { Fields } from './parts/Fields'
import { ProposeNote, ProposeTimes } from './parts/ProposeTimes'
import { Agenda } from './parts/Agenda'
import { ScheduleSheets, type Picking } from './parts/ScheduleSheets'
import { ScheduleBar } from './parts/ScheduleBar'
import { useKeyboardLift } from '../../ui/keyboard'

type Params = {
  roomId?: string
  meetingId?: string
  occurrence?: string
  date?: string
  seed?: string
  propose?: string
}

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

  const loadedFrom = useRef(!!editing)
  useEffect(() => {
    if (loadedFrom.current || !editing) return
    loadedFrom.current = true
    setState(initialState({ roomId: params.roomId ?? null, meeting: editing, item }))
  }, [editing, item, params.roomId])

  useEffect(() => {
    if (params.roomId && params.meetingId) bus.send({ type: 'get-meetings', roomId: params.roomId })
  }, [params.roomId, params.meetingId])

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
    try {
      if (proposing) {
        await ballots.proposeTimes(state.roomId!, proposalFrom(state, slots))
      } else if (!editing) {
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
      const reason = t(
        err?.message === 'The worker did not answer'
          ? 'The room did not answer'
          : err?.message || ''
      )
      setError(
        proposing
          ? t('Couldn’t propose: {reason}', { reason })
          : t("Couldn't save: {error}", { error: reason })
      )
    }
  }

  const roomLabel = state.roomId ? roomName(state.roomId) : t('a room')
  const subtitle = editing
    ? t('Everyone in {room} sees the change.', { room: roomLabel })
    : params.roomId
      ? t('In {room}: everyone in the room sees it and can answer.', { room: roomLabel })
      : t('In one of your rooms: everyone in it sees it and can answer.')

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
  const switchMode = (value: string) => {
    setError('')
    if (value === 'one' && mode === 'propose') {
      setDate(slots[0].date)
      set({ time: slots[0].time })
    }
    if (value === 'propose' && mode === 'one') {
      const first = { date: state.date, time: state.time }
      setSlots((now) => [first, ...now.slice(1)])
    }
    setMode(value as 'one' | 'propose')
  }

  const weekday = WEEKDAY_NAMES()[weekdayOfDate(state.date)]
  const repeatChoices: Choice[] = [
    { value: 'none', label: t("Doesn't repeat") },
    { value: 'daily', label: t('Every day') },
    { value: 'weekdays', label: t('Every weekday (Mon to Fri)') },
    { value: 'weekly', label: t('Weekly on {weekday}s', { weekday }) },
    { value: 'biweekly', label: t('Every 2 weeks') },
    { value: 'monthly', label: t('Monthly on day {day}', { day: Number(state.date.slice(8)) }) }
  ]
  const repeatShort =
    {
      weekdays: t('Every weekday'),
      biweekly: repeatLabel({ repeat: { freq: 'biweekly', days: state.days }, date: state.date })
    }[state.freq as 'weekdays' | 'biweekly'] ??
    repeatChoices.find((choice) => choice.value === state.freq)?.label

  const summary = useMemo(() => {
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

  const changeAgenda = (update: (agenda: AgendaItem[]) => AgendaItem[]) =>
    setState((now) => ({ ...now, agendaTouched: true, agenda: update(now.agenda) }))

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
      <ScheduleBar
        editing={!!editing}
        subtitle={subtitle}
        proposing={proposing}
        saving={saving}
        canSave={canSave}
        close={close}
        save={save}
      />
      <KeyboardAvoidingView
        style={{ flex: 1, paddingBottom: keyboardInset }}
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
            <Templates
              value={state.template}
              onPick={(id) => setState((now) => applyTemplate(now, id))}
            />
          ) : null}

          {!params.roomId && !editing ? (
            <FormGroup>
              <Row label={t('Room')} value={roomLabel} chevron onPress={() => setPicking('room')} />
            </FormGroup>
          ) : null}

          {!editing ? <WhenSwitch mode={mode} onChange={switchMode} /> : null}

          <Fields
            state={state}
            single={state.scope === 'this'}
            proposing={proposing}
            repeatShort={repeatShort || ''}
            set={set}
            openWhen={openWhen}
            setPicking={setPicking}
          />

          {proposing ? (
            <ProposeTimes
              slots={slots}
              setSlots={setSlots}
              same={slotCheck.same}
              past={slotCheck.past}
              setPicking={setPicking}
            />
          ) : null}

          {summary ? <Summary text={summary} /> : null}
          {proposing ? <ProposeNote /> : null}

          <Description value={state.description} onChange={(description) => set({ description })} />

          <Agenda
            agenda={state.agenda}
            minutes={state.minutes}
            roomId={state.roomId}
            editing={!!editing}
            carry={carry}
            setCarry={setCarry}
            ownerName={ownerName}
            setEditingItem={setEditingItem}
            onChange={changeAgenda}
          />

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

      <ScheduleSheets
        state={state}
        setState={setState}
        set={set}
        setDate={setDate}
        setError={setError}
        picking={picking}
        setPicking={setPicking}
        rooms={rooms}
        repeatChoices={repeatChoices}
        cancelling={cancelling}
        setCancelling={setCancelling}
        item={item}
        close={close}
        slots={slots}
        setSlots={setSlots}
        editingItem={editingItem}
        setEditingItem={setEditingItem}
        members={members}
        ownerName={ownerName}
      />
    </Screen>
  )
}
