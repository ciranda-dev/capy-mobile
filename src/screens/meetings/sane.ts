// What a peer's meeting may look like, as the desktop's schedule/detail.js and checkin.js read it.
// The worker's occurrences, meetings and check-ins come from signed records of other people's
// apps: every field is read as the type it should be, and one that isn't a meeting at all throws,
// so the store leaves it out instead of drawing something broken.

export type Answer = 'yes' | 'maybe' | 'no'

export type AgendaEntry = {
  id?: string
  title: string
  notes: string
  owner: string
  minutes: number
}

export type Repeat = { freq: string; days: number[]; until: string }

// One occurrence, as the worker's 'upcoming' lists them
export type Item = {
  roomId: string
  meetingId: string
  occurrence: string // YYYY-MM-DD, the date it was scheduled on
  start: number
  end: number
  date: string
  time: string
  minutes: number
  title: string
  description: string
  agenda: AgendaEntry[]
  tz: string
  repeat: Repeat
  template: string
  organizer: string
  canEdit: boolean
  cancelled: boolean
  changed: boolean
  rsvps: Record<string, Answer>
  answer: Answer | null
  callId: string | null
}

// A meeting (the series), as the worker's 'meetings' lists them
export type Meeting = {
  id: string
  title: string
  description: string
  date: string
  time: string
  tz: string
  minutes: number
  repeat: Repeat
  agenda: AgendaEntry[]
  template: string
  organizer: string
  canEdit: boolean
  cancelled: boolean
  changes: Record<string, any>
  rsvps: Record<string, Record<string, Answer>>
}

// A daily check-in (11.5)
export type Entry = {
  meetingId: string
  occurrence: string
  key: string
  yesterday: string
  today: string
  blockers: string
  at: number
  made: boolean[]
}

const LAST_TIME = 253402300799000 // the end of 9999: the times a date can say
const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

export function textOf(value: unknown, max: number) {
  return typeof value === 'string' ? value.slice(0, max) : ''
}

export function numberOf(value: unknown, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function listOf(value: unknown): any[] {
  return Array.isArray(value) ? value : []
}

function validTime(value: unknown) {
  if (typeof value !== 'number' || !(value >= 0 && value <= LAST_TIME)) {
    throw new RangeError('a meeting has no valid time')
  }
  return value
}

function isAnswer(value: unknown): value is Answer {
  return value === 'yes' || value === 'maybe' || value === 'no'
}

export function agendaEntries(raw: unknown): AgendaEntry[] {
  const out: AgendaEntry[] = []
  for (const entry of listOf(raw).slice(0, 100)) {
    if (!entry || typeof entry !== 'object') continue
    out.push({
      id: textOf(entry.id, 40) || undefined,
      title: textOf(entry.title, 300),
      notes: textOf(entry.notes, 2000),
      owner: textOf(entry.owner, 300),
      minutes: Math.max(0, numberOf(entry.minutes, 0))
    })
  }
  return out
}

function answers(raw: unknown) {
  const out: Record<string, Answer> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [key, value] of Object.entries(raw).slice(0, 1000)) {
    // an answer this app doesn't know is no answer
    if (isAnswer(value)) {
      Object.defineProperty(out, key.slice(0, 300), {
        value,
        enumerable: true,
        configurable: true,
        writable: true
      })
    }
  }
  return out
}

function repeatOf(raw: any): Repeat {
  const repeat = raw && typeof raw === 'object' ? raw : {}
  const until = typeof repeat.until === 'string' && DATE.test(repeat.until) ? repeat.until : ''
  return {
    freq: textOf(repeat.freq, 40) || 'none',
    days: listOf(repeat.days).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6),
    until
  }
}

export function saneItem(raw: any): Item {
  if (!raw || typeof raw !== 'object') throw new TypeError('a meeting is not an object')
  return {
    roomId: textOf(raw.roomId, 300),
    meetingId: textOf(raw.meetingId, 300),
    occurrence: textOf(raw.occurrence, 300),
    start: validTime(raw.start),
    end: validTime(raw.end),
    date: DATE.test(raw.date) ? raw.date : textOf(raw.occurrence, 10),
    time: TIME.test(raw.time) ? raw.time : '00:00',
    minutes: Math.max(0, numberOf(raw.minutes, 0)),
    title: textOf(raw.title, 300),
    description: textOf(raw.description, 5000),
    agenda: agendaEntries(raw.agenda),
    tz: textOf(raw.tz, 100),
    repeat: repeatOf(raw.repeat),
    template: textOf(raw.template, 40),
    organizer: textOf(raw.organizer, 300),
    canEdit: !!raw.canEdit,
    cancelled: !!raw.cancelled,
    changed: !!raw.changed,
    rsvps: answers(raw.rsvps),
    answer: isAnswer(raw.answer) ? raw.answer : null,
    callId: textOf(raw.callId, 300) || null
  }
}

export function saneMeeting(raw: any): Meeting {
  if (!raw || typeof raw !== 'object') throw new TypeError('a meeting is not an object')
  const rsvps: Record<string, Record<string, Answer>> = {}
  if (raw.rsvps && typeof raw.rsvps === 'object' && !Array.isArray(raw.rsvps)) {
    for (const [occurrence, some] of Object.entries(raw.rsvps).slice(0, 2000)) {
      if (DATE.test(occurrence)) rsvps[occurrence] = answers(some)
    }
  }
  const changes: Record<string, any> = {}
  if (raw.changes && typeof raw.changes === 'object' && !Array.isArray(raw.changes)) {
    for (const [occurrence, change] of Object.entries(raw.changes).slice(0, 2000)) {
      if (DATE.test(occurrence) && change && typeof change === 'object') {
        changes[occurrence] = change
      }
    }
  }
  return {
    id: textOf(raw.id, 300),
    title: textOf(raw.title, 300),
    description: textOf(raw.description, 5000),
    date: DATE.test(raw.date) ? raw.date : '1970-01-01',
    time: TIME.test(raw.time) ? raw.time : '09:00',
    tz: textOf(raw.tz, 100),
    minutes: Math.max(0, numberOf(raw.minutes, 30)),
    repeat: repeatOf(raw.repeat),
    agenda: agendaEntries(raw.agenda),
    template: textOf(raw.template, 40),
    organizer: textOf(raw.organizer, 300),
    canEdit: !!raw.canEdit,
    cancelled: !!raw.cancelled,
    changes,
    rsvps
  }
}

const MAX_TEXT = 4 * 600 // a field of a check-in as the phone holds it, longer is cut

export function saneEntry(raw: any): Entry {
  if (!raw || typeof raw !== 'object') throw new TypeError('a check-in is not an object')
  return {
    meetingId: textOf(raw.meetingId, 300),
    occurrence: textOf(raw.occurrence, 300),
    key: textOf(raw.key, 300),
    yesterday: textOf(raw.yesterday, MAX_TEXT),
    today: textOf(raw.today, MAX_TEXT),
    blockers: textOf(raw.blockers, MAX_TEXT),
    at: numberOf(raw.at, 0),
    made: listOf(raw.made)
      .slice(0, 50)
      .map((one) => one === true)
  }
}
