import { useSyncExternalStore } from 'react'
import * as bus from '../worker/bus'
import {
  calendarsOf,
  NO_CALENDARS,
  type Calendar,
  type CalendarList
} from '../screens/settings/calendarRules'

const IMPORT_WAIT = 180000
const ANSWER_WAIT = 60000

let list: CalendarList = NO_CALENDARS
let nextRef = 0
const listeners = new Set<() => void>()

function changed(next: CalendarList) {
  list = next
  for (const fn of [...listeners]) fn()
}

bus.on((message) => {
  if (message.type === 'identity') {
    if (message.state === 'ready') askCalendars()
    else if (list !== NO_CALENDARS) changed(NO_CALENDARS)
    return
  }
  const next = calendarsOf(message)
  if (next) changed(next)
})

export function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function calendarsNow() {
  return list
}

export function useCalendars() {
  return useSyncExternalStore(subscribe, calendarsNow)
}

export function askCalendars() {
  bus.send({ type: 'get-calendars' })
}

export async function importCalendar(file: string, tz: string) {
  const ref = 'calendar:' + ++nextRef
  const reply = await bus.request(
    { type: 'import-calendar', file, tz, ref },
    (answer) => answer.type === 'calendar-imported' && answer.ref === ref,
    { timeout: IMPORT_WAIT }
  )
  return reply.calendar as Calendar & { replaced: boolean }
}

export async function removeCalendar(id: string) {
  await bus.request({ type: 'remove-calendar', id }, 'calendars')
}

export async function answerFromCalendar(roomId: string, proposalId: string) {
  const ref = 'calendar:' + ++nextRef
  await bus.request(
    { type: 'answer-from-calendar', roomId, proposalId, ref },
    (answer) => answer.type === 'calendar-answered' && answer.ref === ref,
    { timeout: ANSWER_WAIT }
  )
}
