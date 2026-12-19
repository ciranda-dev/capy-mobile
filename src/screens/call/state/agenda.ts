// The call's agenda (8.1, 11.15), the desktop's renderer/js/views/call/agenda.js without its DOM:
// the state of each call's agenda as the worker sends it ('agenda', while you're in the call), the
// votes to move on (each person's call state), this phone's clock for the item on, and the moves,
// each saved whole to the room ('set-agenda', signed). Nobody runs it: anyone moves it, and when
// more than half of the people in the call voted to move on, every device writes the same move.
import * as bus from '../../../worker/bus'
import { getMe } from '../../../store/me'
import { createSignal } from './store'
import { onCall, peopleIn, callIdOf, type InCall } from './calls'
import { setSuggested } from './sharedNotes'
import {
  cleanAgenda,
  timerOf,
  voteFor,
  tallyOf,
  movedOn,
  sendable,
  type Agenda
} from '../lib/agendaModel'
import { isObject, numberOf, textOf } from '../lib/safe'

export type MeetingOfCall = {
  id: string
  occurrence: string
  date: string
  title: string
  template: string
  minutes: number
  repeats?: boolean
  start?: number | null
}

type CallAgenda = {
  roomId: string
  callId: string
  meeting: MeetingOfCall | null
  agenda: Agenda | null
}

const states = new Map<string, CallAgenda>() // call id -> its agenda
const pending = new Map<string, ReturnType<typeof setTimeout>>()
const clocks = new Map<string, { since: number; local: number; exact: boolean }>()
const JITTER = 400 // ms: devices that all see the vote pass write the move at slightly different times
export const signal = createSignal('agenda')

let wired = false
export function init() {
  if (wired) return
  wired = true
  setSuggested((callId) => states.get(callId)?.meeting?.template || null)
  bus.on((message) => {
    if (message.type !== 'agenda' || typeof message.callId !== 'string' || !message.callId) return
    const agenda = cleanAgenda(message.agenda)
    noteClock(message.callId, agenda, states.has(message.callId))
    states.set(message.callId, {
      roomId: message.roomId,
      callId: message.callId,
      meeting: cleanMeeting(message.meeting),
      agenda
    })
    tidyVote(message.callId)
    consider(message.callId)
    signal.changed()
  })
  onCall((roomId) => {
    const callId = callIdOf(roomId)
    if (!callId || !states.has(callId)) return
    consider(callId)
    signal.changed()
  })
}

function cleanMeeting(raw: any): MeetingOfCall | null {
  if (!isObject(raw)) return null
  return {
    ...(raw as any),
    id: textOf(raw.id, 200),
    occurrence: textOf(raw.occurrence, 300),
    title: textOf(raw.title, 300),
    date: textOf(raw.date, 40),
    template: textOf(raw.template, 40),
    minutes: numberOf(raw.minutes, 0)
  }
}

export function agendaOf(callId: string | null | undefined) {
  return callId ? states.get(callId) || null : null
}

export function meetingOfCall(callId: string | null | undefined) {
  return callId ? states.get(callId)?.meeting || null : null
}

// 1.0.8: an item's `since` is on the clock of the device that moved the agenda; the time on an
// item is read on this phone's clock only, and an item already on when this phone joined shows
// as approximate ("about 4 min")
function noteClock(callId: string, agenda: Agenda | null, live: boolean) {
  if (!agenda || agenda.current < 0) {
    clocks.delete(callId)
    return
  }
  const known = clocks.get(callId)
  if (known && known.since === agenda.since) return
  const mine = agenda.by !== null && agenda.by === getMe()?.key
  const exact = live || mine
  const ran = Math.max(0, numberOf((agenda.at || agenda.since) - agenda.since, 0))
  clocks.set(callId, {
    since: agenda.since,
    local: exact && !mine ? Date.now() - ran : agenda.since,
    exact
  })
}

export function nowOf(callId: string) {
  const clock = clocks.get(callId)
  return clock ? Date.now() - clock.local + clock.since : Date.now()
}

export function approximate(callId: string) {
  return clocks.get(callId)?.exact === false
}

export function currentTimer(callId: string) {
  return timerOf(states.get(callId)?.agenda, nowOf(callId))
}

// ---- Votes to move on

function peopleOf(callId: string): InCall[] {
  const state = states.get(callId)
  return state ? peopleIn(state.roomId) : []
}

function iAm(callId: string) {
  return peopleOf(callId).some((person) => person.me)
}

function tidyVote(callId: string) {
  const state = states.get(callId)
  const mine = peopleOf(callId).find((person) => person.me)
  if (!state || !mine?.moveOn) return
  const vote = voteFor(state.agenda)
  if (vote && mine.moveOn.item === vote.item && mine.moveOn.since === vote.since) return
  bus.send({ type: 'move-on', roomId: state.roomId, vote: null })
}

function consider(callId: string) {
  const state = states.get(callId)
  if (!state?.agenda || !iAm(callId)) return
  const tally = tallyOf(state.agenda, peopleOf(callId))
  const stint = voteFor(state.agenda)
  if (!tally.reached || !stint) {
    const timer = pending.get(callId)
    if (timer) clearTimeout(timer)
    pending.delete(callId)
    return
  }
  if (pending.has(callId)) return
  const timer = setTimeout(
    () => {
      pending.delete(callId)
      const now = states.get(callId)
      if (!now?.agenda || !iAm(callId)) return
      const again = voteFor(now.agenda)
      const still = tallyOf(now.agenda, peopleOf(callId))
      if (!again || again.item !== stint.item || again.since !== stint.since || !still.reached) {
        return
      }
      save(callId, movedOn(now.agenda, nowOf(callId)))
    },
    Math.floor(Math.random() * JITTER)
  )
  pending.set(callId, timer)
}

// Your vote to move on from the item on, or taking it back
export function vote(callId: string) {
  const state = states.get(callId)
  if (!state?.agenda) return
  const mine = peopleOf(callId).find((person) => person.me)
  const stint = voteFor(state.agenda)
  if (!stint) return
  const voted = mine?.moveOn?.item === stint.item && mine?.moveOn?.since === stint.since
  bus.send({ type: 'move-on', roomId: state.roomId, vote: voted ? null : stint })
}

export function tally(callId: string) {
  return tallyOf(states.get(callId)?.agenda, peopleOf(callId))
}

export function myVote(callId: string) {
  const state = states.get(callId)
  const mine = peopleOf(callId).find((person) => person.me)
  const stint = voteFor(state?.agenda)
  return !!stint && mine?.moveOn?.item === stint.item && mine?.moveOn?.since === stint.since
}

// ---- Moving the agenda along: the whole state goes to the room, signed

export function save(callId: string, given: Agenda) {
  const current = states.get(callId)
  if (!current) return
  // Only rows the room takes go (sendable)
  const agenda = sendable(given)
  if (agenda.current >= 0) {
    clocks.set(callId, { since: agenda.since, local: Date.now(), exact: true })
  } else {
    clocks.delete(callId)
  }
  states.set(callId, { ...current, agenda: { ...agenda, by: null, at: Date.now() } })
  tidyVote(callId)
  signal.changed()
  bus.send({ type: 'set-agenda', roomId: current.roomId, callId, agenda })
}

// A call with no agenda record yet (no meeting): the first item makes one
export function ensure(roomId: string, callId: string) {
  if (!states.has(callId)) states.set(callId, { roomId, callId, meeting: null, agenda: null })
}

// The timers redraw every second
export function tick() {
  if (states.size > 0) signal.changed()
}
