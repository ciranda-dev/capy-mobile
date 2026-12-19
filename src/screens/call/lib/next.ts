// The next meeting, from where a call ends (11.15, 11.20), the desktop's renderer/js/views/call/
// next-meeting.js: what was left undiscussed goes on the next occurrence of a repeating meeting
// (offered to its organizer or the room's owner: apply checks it), and "Schedule the next one"
// opens the meetings area's schedule (B10) with the same agenda and the people who came.
import * as bus from '../../../worker/bus'
import { navigate } from '../../../navigation'
import { t, lang, capital } from '../../../i18n'
import { meetingOf, repeats, upcomingItems } from '../../meetings/state'
import { toast } from '../state/toast'

const MAX_AGENDA = 30
const DAY = 24 * 60 * 60 * 1000

type Item = { title: string; minutes?: number; owner?: string | null; notes?: string }

// The meeting's occurrence after `occurrence` that you can put items on, or null
export function nextToEdit(
  roomId: string,
  meetingId: string | null | undefined,
  occurrence: string
) {
  const meeting: any = meetingId ? meetingOf(roomId, meetingId) : null
  if (!meeting || !repeats(meeting) || !meeting.canEdit) return null
  const next: any = (upcomingItems() as any[]).find(
    (item) =>
      item.roomId === roomId &&
      item.meetingId === meetingId &&
      !item.cancelled &&
      item.occurrence > occurrence
  )
  return next ? { meeting, next } : null
}

// Agenda items as the schedule keeps them: a fresh id each, no progress
export function plainItems(items: Item[]) {
  return items.map((item) => ({
    id: Math.random().toString(36).slice(2, 10),
    title: item.title,
    minutes: item.minutes || 0,
    owner: item.owner || null,
    notes: item.notes || ''
  }))
}

// Puts items on the agenda of the next occurrence, the ones whose title is not there already
export function putOnNext(roomId: string, meetingId: string, occurrence: string, items: Item[]) {
  const found = nextToEdit(roomId, meetingId, occurrence)
  if (!found) return false
  const { meeting, next } = found
  const current = ((next.agenda ?? meeting.agenda ?? []) as any[]).map(
    ({ id, title, minutes, owner, notes }) => ({
      id,
      title,
      minutes,
      owner,
      notes: notes || ''
    })
  )
  const taken = new Set(current.map((item) => String(item.title).trim().toLowerCase()))
  const fresh = plainItems(items.filter((item) => !taken.has(item.title.trim().toLowerCase())))
  if (fresh.length === 0) {
    toast(t('Already on the next meeting’s agenda'))
    return true
  }
  const agenda = [...current, ...fresh].slice(0, MAX_AGENDA)
  bus.send({
    type: 'edit-occurrence',
    roomId,
    meetingId,
    occurrence: next.occurrence,
    change: { agenda }
  })
  toast(t('Put on the agenda of {date}', { date: dayText(next.occurrence) }))
  return true
}

// Opens the schedule for the next one: the same title, length and kind, a week later at the same
// time, the same agenda and the people who came in its description
export function scheduleNext(
  roomId: string,
  seed: {
    title?: string
    minutes?: number
    template?: string
    date?: string
    time?: string
    tz?: string
    agenda?: Item[]
    people?: string[]
  }
) {
  const { people = [], ...rest } = seed
  const description = people.length > 0 ? t('With {names}', { names: list(people) }) : ''
  navigate('meetings.Schedule', {
    roomId,
    seed: JSON.stringify({ ...rest, agenda: plainItems(rest.agenda || []), description })
  })
}

// A date a week on from YYYY-MM-DD, or null
export function weekAfter(day: string | null | undefined) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return null
  const [y, m, d] = (day as string).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d) + 7 * DAY).toISOString().slice(0, 10)
}

function dayText(day: string) {
  const [y, m, d] = day.split('-').map(Number)
  return capital(
    new Date(y, m - 1, d).toLocaleDateString(lang === 'en' ? undefined : lang, {
      weekday: 'short',
      day: 'numeric',
      month: 'short'
    })
  )
}

export function list(names: string[]) {
  try {
    return new Intl.ListFormat(lang === 'en' ? undefined : lang, {
      style: 'long',
      type: 'conjunction'
    }).format(names)
  } catch {
    return names.join(', ')
  }
}
