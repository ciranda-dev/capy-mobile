// The schedule form's state, as the desktop's schedule/editor.js builds it: the templates (Meeting,
// Standup, 1:1, Interview), the state a new meeting starts from (the next half hour, this phone's
// zone, or a seed: D1's "Schedule the next one"), the one an edit starts from (this occurrence, or
// the series), and what is sent (`schedule-meeting`, `edit-meeting`, or `edit-occurrence` with only
// what differs from the series). What a peer's record says is read as the type it should be, and
// what doesn't fit is the default, never a throw.
import { t } from '../../i18n'
import type { Item, Meeting } from './sane'
import { isZone, localTime, isoDate, myZone, weekdayOfDate, zones } from './time'

export type TemplateId = 'meeting' | 'standup' | 'one-on-one' | 'interview'

export const TEMPLATES: Record<
  TemplateId,
  { label: () => string; minutes: number; freq: string; agenda: [() => string, number][] }
> = {
  meeting: { label: () => t('Meeting'), minutes: 30, freq: 'none', agenda: [] },
  standup: {
    label: () => t('Standup'),
    minutes: 15,
    freq: 'weekdays',
    agenda: [
      [() => t('Yesterday'), 5],
      [() => t('Today'), 5],
      [() => t('Blockers'), 5]
    ]
  },
  'one-on-one': {
    label: () => t('1:1'),
    minutes: 30,
    freq: 'weekly',
    agenda: [
      [() => t('Wins'), 5],
      [() => t('Challenges'), 10],
      [() => t('Feedback'), 10],
      [() => t('Next steps'), 5]
    ]
  },
  interview: {
    label: () => t('Interview'),
    minutes: 60,
    freq: 'none',
    agenda: [
      [() => t('Introductions'), 5],
      [() => t('Their experience'), 15],
      [() => t('System design'), 30],
      [() => t('Their questions'), 10]
    ]
  }
}

export const LENGTHS = [15, 30, 45, 60, 90, 120]
export const MAX_AGENDA = 30
export const MAX_TITLE = 120
export const MAX_DESCRIPTION = 2000
const MIN_LENGTH = 5
const MAX_LENGTH = 12 * 60
export const MAX_ITEM_MINUTES = 240
export const MAX_ITEM_NOTES = 500
const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const FREQS = ['none', 'daily', 'weekdays', 'weekly', 'biweekly', 'monthly']

export type AgendaItem = {
  id: string
  title: string
  minutes: number
  owner: string | null
  notes: string
}

export type FormState = {
  roomId: string | null
  scope: 'this' | 'all'
  template: TemplateId
  title: string
  titleTouched: boolean
  date: string
  time: string
  tz: string
  minutes: number
  freq: string
  days: number[]
  until: string | null
  description: string
  agenda: AgendaItem[]
  agendaTouched: boolean
}

export function templateOf(id: unknown): TemplateId {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(TEMPLATES, id)
    ? (id as TemplateId)
    : 'meeting'
}

export function dateOr<T>(value: unknown, fallback: T): string | T {
  if (typeof value !== 'string' || !DATE.test(value)) return fallback
  const [, month, day] = value.split('-').map(Number)
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? value : fallback
}

function timeOr(value: unknown, fallback: string) {
  return typeof value === 'string' && TIME.test(value) ? value : fallback
}

export function zoneOr(value: unknown, fallback: string) {
  return isZone(value) ? value : fallback
}

export function minutesOf(value: unknown, fallback: number) {
  const minutes = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN
  if (!Number.isFinite(minutes)) return fallback
  return Math.max(MIN_LENGTH, Math.min(MAX_LENGTH, Math.round(minutes)))
}

function freqOf(value: unknown) {
  return typeof value === 'string' && FREQS.includes(value) ? value : 'none'
}

function daysOf(value: unknown) {
  const days = (Array.isArray(value) ? value : []).filter(
    (day) => Number.isInteger(day) && day >= 0 && day <= 6
  )
  return [...new Set(days as number[])]
}

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '')

export function newItem(title: string, minutes: number): AgendaItem {
  return { id: Math.random().toString(36).slice(2, 10), title, minutes, owner: null, notes: '' }
}

function agendaOf(list: unknown): AgendaItem[] {
  const out: AgendaItem[] = []
  for (const raw of (Array.isArray(list) ? list : []).slice(0, MAX_AGENDA)) {
    if (!raw || typeof raw !== 'object') continue
    out.push({
      id: text(raw.id, 40) || Math.random().toString(36).slice(2, 10),
      title: text(raw.title, MAX_TITLE),
      minutes: Math.max(0, Math.min(MAX_ITEM_MINUTES, Math.round(Number(raw.minutes) || 0))),
      owner: text(raw.owner, 130) || null,
      notes: text(raw.notes, MAX_ITEM_NOTES)
    })
  }
  return out
}

// The next half hour from now
function nextSlot() {
  const at = new Date(Date.now() + 5 * 60000)
  at.setSeconds(0, 0)
  at.setMinutes(at.getMinutes() < 30 ? 30 : 60)
  return at
}

export function initialState({
  roomId = null,
  date = null,
  meeting = null,
  item = null,
  scope: asked,
  seed = null
}: {
  roomId?: string | null
  date?: string | null
  meeting?: Meeting | null
  item?: Item | null
  scope?: 'this' | 'all'
  seed?: any
}): FormState {
  if (meeting) {
    const repeating = meeting.repeat.freq !== 'none'
    const scope = repeating && item ? asked || 'this' : 'all'
    const source: any = scope === 'this' && item ? item : meeting
    const fallback = isoDate(nextSlot())
    const seriesDate = dateOr(meeting.date, fallback)
    const seriesTime = timeOr(meeting.time, localTime(nextSlot()))
    return {
      roomId,
      scope,
      template: templateOf(meeting.template),
      title: text(source.title, MAX_TITLE),
      titleTouched: true,
      date: scope === 'this' && item ? dateOr(item.date, seriesDate) : seriesDate,
      time: scope === 'this' && item ? timeOr(item.time, seriesTime) : seriesTime,
      tz: zoneOr(meeting.tz, myZone()),
      minutes: minutesOf(source.minutes, 30),
      freq: freqOf(meeting.repeat.freq),
      days: daysOf(meeting.repeat.days),
      until: dateOr(meeting.repeat.until, null),
      description: text(source.description, MAX_DESCRIPTION),
      agenda: agendaOf(source.agenda),
      agendaTouched: true
    }
  }
  const start = nextSlot()
  const state: FormState = {
    roomId,
    scope: 'all',
    template: 'meeting',
    title: '',
    titleTouched: false,
    date: dateOr(date, isoDate(start)),
    time: localTime(start),
    tz: myZone(),
    minutes: 30,
    freq: 'none',
    days: [],
    until: null,
    description: '',
    agenda: [],
    agendaTouched: false
  }
  // 11.20 "Schedule the next one": the call's title, length, kind, agenda and the people who came,
  // a week on at the same time. Nothing here is saved until Schedule is pressed
  if (seed && typeof seed === 'object') {
    const seedTitle = text(seed.title, MAX_TITLE)
    if (seedTitle) {
      state.title = seedTitle
      state.titleTouched = true
    }
    if (seed.minutes) state.minutes = minutesOf(seed.minutes, state.minutes)
    state.template = templateOf(seed.template)
    state.date = dateOr(seed.date, state.date)
    state.time = timeOr(seed.time, state.time)
    if (typeof seed.tz === 'string' && zones().includes(seed.tz)) state.tz = seed.tz
    const seedDescription = text(seed.description, MAX_DESCRIPTION)
    if (seedDescription) state.description = seedDescription
    const seedAgenda = agendaOf(seed.agenda)
    if (seedAgenda.length) {
      state.agenda = seedAgenda
      state.agendaTouched = true
    }
  }
  return state
}

// A template picked: its title (unless one was typed), length, repeat and agenda (unless one was
// written)
export function applyTemplate(state: FormState, id: TemplateId): FormState {
  const template = TEMPLATES[id]
  const previous = TEMPLATES[templateOf(state.template)]
  const next = { ...state, template: id }
  if (!state.titleTouched || !state.title.trim() || state.title === previous.label()) {
    next.title = template.label()
    next.titleTouched = false
  }
  next.minutes = template.minutes
  next.freq = template.freq
  next.days = template.freq === 'weekly' ? [weekdayOfDate(state.date)] : []
  if (!state.agendaTouched || state.agenda.length === 0) {
    next.agenda = template.agenda.map(([name, minutes]) => newItem(name(), minutes))
    next.agendaTouched = false
  }
  return next
}

export function ready(state: FormState) {
  return state.title.trim().length > 0 && !!state.date && !!state.time && !!state.roomId
}

// The meeting as the worker takes it (workers/lib/rules.js meetingOf)
export function meetingFrom(state: FormState) {
  const agenda = state.agenda
    .filter((entry) => entry.title.trim())
    .map(({ id, title, minutes, owner, notes }) => ({
      id,
      title: title.trim(),
      minutes,
      owner: owner || null,
      notes: notes.trim()
    }))
  return {
    title: state.title.trim(),
    description: state.description.trim(),
    date: state.date,
    time: state.time,
    tz: state.tz,
    minutes: state.minutes,
    repeat: {
      freq: state.freq,
      days: state.freq === 'weekly' || state.freq === 'biweekly' ? state.days : [],
      until: state.freq === 'none' ? null : state.until
    },
    agenda,
    template: state.template
  }
}

// Times proposed (1.0.21, find a time) as the worker takes them (`propose-times`, votes.proposalOf):
// the meeting's fields without a date or a time, never repeating (edit the meeting the pick makes
// for that), and the slots, each a date and a start in the meeting's own zone
export function proposalFrom(state: FormState, slots: { date: string; time: string }[]) {
  const meeting: Record<string, unknown> = { ...meetingFrom(state) }
  delete meeting.date
  delete meeting.time
  meeting.repeat = { freq: 'none', days: [], until: null }
  meeting.slots = slots.map(({ date, time }) => ({ date, time }))
  return meeting
}

// One occurrence changed alone: only what differs from the series goes in its change
export function changeFrom(state: FormState, editing: Meeting, item: Item) {
  const meeting = meetingFrom(state)
  const change: Record<string, unknown> = {}
  if (state.date !== item.occurrence || state.time !== editing.time) {
    change.date = state.date
    change.time = state.time
  }
  if (state.minutes !== editing.minutes) change.minutes = state.minutes
  if (meeting.title !== editing.title) change.title = meeting.title
  if (meeting.description !== editing.description) change.description = meeting.description
  if (JSON.stringify(meeting.agenda) !== JSON.stringify(editing.agenda)) {
    change.agenda = meeting.agenda
  }
  return change
}
