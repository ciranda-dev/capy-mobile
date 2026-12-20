// capy-worker keeps the busy times on this device; the app only sees each calendar's name and counts

export type Calendar = { id: string; name: string; at: number; events: number; partial: number }
export type CalendarList = { locked: boolean; calendars: Calendar[] }

export const MAX_CALENDARS = 10
export const NO_CALENDARS: CalendarList = { locked: false, calendars: [] }

const count = (value: unknown) => Number.isInteger(value) && (value as number) >= 0

function isCalendar(item: unknown): item is Calendar {
  const calendar = item as Partial<Calendar> | null
  return (
    !!calendar &&
    typeof calendar.id === 'string' &&
    calendar.id.length > 0 &&
    calendar.id.length <= 64 &&
    typeof calendar.name === 'string' &&
    calendar.name.length <= 100 &&
    Number.isFinite(calendar.at) &&
    count(calendar.events) &&
    count(calendar.partial)
  )
}

export function calendarsOf(message: unknown): CalendarList | null {
  const reply = message as { type?: unknown; locked?: unknown; calendars?: unknown }
  if (!reply || reply.type !== 'calendars' || !Array.isArray(reply.calendars)) return null
  return {
    locked: reply.locked === true,
    calendars: reply.calendars.filter(isCalendar).slice(0, MAX_CALENDARS)
  }
}

export function lastImported(list: CalendarList) {
  return list.calendars.length ? Math.max(...list.calendars.map((calendar) => calendar.at)) : null
}

export function mayAnswerFromCalendar({
  open,
  blocked,
  answered,
  list
}: {
  open: boolean
  blocked: boolean
  answered: boolean
  list: CalendarList
}) {
  return open && !blocked && !answered && list.calendars.length > 0
}
