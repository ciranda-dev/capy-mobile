import * as bus from '../../../worker/bus'
import { navigate } from '../../../navigation'
import { t, lang, capital } from '../../../i18n'
import { meetingOf, repeats, upcomingItems } from '../../meetings/state'
import { toast } from '../state/toast'

const MAX_AGENDA = 30
const DAY = 24 * 60 * 60 * 1000

type Item = { title: string; minutes?: number; owner?: string | null; notes?: string }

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

export function plainItems(items: Item[]) {
  return items.map((item) => ({
    id: Math.random().toString(36).slice(2, 10),
    title: item.title,
    minutes: item.minutes || 0,
    owner: item.owner || null,
    notes: item.notes || ''
  }))
}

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
