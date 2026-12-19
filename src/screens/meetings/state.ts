// What the phone knows of scheduled meetings (8.1), as the desktop's
// renderer/js/views/schedule/state.js keeps it: each room's meetings as the worker sends them
// ('meetings'), the occurrences coming up across rooms ('upcoming', whose dates the worker works
// out) and the rooms' daily check-ins (11.5). The rooms themselves, their members, calls and the
// call each has now come from the one rooms store (src/store/rooms.ts). It listens from the moment
// it is imported, so nothing the worker says at boot is missed; screens read it through
// useMeetings(), which redraws on every change. Everything a peer wrote is read as the type it
// should be (sane.ts) before a screen draws it.
import { useEffect, useState, useSyncExternalStore } from 'react'
import * as bus from '../../worker/bus'
import * as meStore from '../../store/me'
import * as roomsStore from '../../store/rooms'
import { t } from '../../i18n'
import { DAY, startOfDay } from './time'
import { saneItem, saneMeeting, saneEntry, type Item, type Meeting, type Entry } from './sane'

export const JOIN_EARLY = 10 * 60 * 1000 // Join turns on this long before a meeting starts
export const WINDOW = 42 * DAY // how far ahead the Upcoming list looks
const LATE = 25 * 1000 // after this long without an answer the list says so

export type Member = roomsStore.Member

const meetings = new Map<string, Meeting[]>()
const callIds = new Map<string, string | null>()
const checkins = new Map<string, { entries: Entry[]; closed: string[] }>()
let upcoming: Item[] = []
let loaded = false
let askedAt = 0 // when the list was first asked for and hasn't come
let version = 0
const listeners = new Set<() => void>()
let refreshTimer: ReturnType<typeof setTimeout> | null = null
let nextRef = 0

function records(list: unknown): any[] {
  return Array.isArray(list) ? list.filter((item) => item !== null && typeof item === 'object') : []
}

// Each record that is one, the others left out (a peer's broken record draws nothing here)
function each<T>(list: unknown, read: (raw: any) => T): T[] {
  const out: T[] = []
  for (const raw of records(list)) {
    try {
      out.push(read(raw))
    } catch {}
  }
  return out
}

function changed() {
  version++
  for (const fn of [...listeners]) {
    try {
      fn()
    } catch (err) {
      console.warn('meetings listener:', err)
    }
  }
}

export function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function getVersion() {
  return version
}

// A screen that calls it redraws when the meetings, the rooms or who's signed in change
export function useMeetings() {
  useSyncExternalStore(subscribe, getVersion)
  roomsStore.useRevision()
  useSyncExternalStore(meStore.subscribe, meStore.snapshot)
}

// A clock that ticks every `ms` while the screen is on: Join turns on, "in 5 min" counts down
export function useNow(ms = 20000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(timer)
  }, [ms])
  return now
}

bus.on((message) => {
  switch (message.type) {
    case 'identity':
      if (message.state !== 'ready') {
        meetings.clear()
        checkins.clear()
        callIds.clear()
        upcoming = []
        loaded = false
        askedAt = 0
        changed()
      } else {
        refresh()
      }
      break
    case 'rooms':
      refresh()
      break
    case 'room-left':
    case 'room-erased':
      meetings.delete(message.roomId)
      checkins.delete(message.roomId)
      refresh()
      break
    case 'meetings':
      if (typeof message.roomId !== 'string') return
      meetings.set(message.roomId, each(message.meetings, saneMeeting))
      changed()
      refresh()
      break
    case 'upcoming':
      if (message.ref !== 'upcoming') return
      upcoming = each(message.items, saneItem)
      loaded = true
      askedAt = 0
      changed()
      break
    case 'call': {
      // A call that starts or ends changes which occurrence is on
      const callId = typeof message.callId === 'string' ? message.callId : null
      if (callIds.get(message.roomId) === callId) return
      callIds.set(message.roomId, callId)
      refresh()
      break
    }
    case 'checkins':
      if (typeof message.roomId !== 'string') return
      checkins.set(message.roomId, {
        entries: each(message.entries, saneEntry).slice(0, 500),
        closed: (Array.isArray(message.closed) ? message.closed : [])
          .filter((ref: unknown) => typeof ref === 'string')
          .slice(0, 500)
      })
      changed()
      break
  }
})

// The window rolls on: today becomes yesterday, an occurrence ends
setInterval(() => {
  if (meStore.getMe()) refresh()
}, 60 * 1000)

// Asks the worker for what's coming up again (a few changes at once make one ask)
export function refresh() {
  if (refreshTimer) clearTimeout(refreshTimer)
  refreshTimer = setTimeout(() => {
    const from = startOfDay(Date.now())
    if (!loaded && !askedAt) askedAt = Date.now()
    bus.send({ type: 'get-upcoming', from, to: from + WINDOW, ref: 'upcoming' })
  }, 120)
}

// The list was asked for LATE ago and hasn't come
export function isLate(now = Date.now()) {
  return !loaded && askedAt > 0 && now - askedAt >= LATE
}

export function retry() {
  askedAt = Date.now()
  changed()
  refresh()
}

// The occurrences in [from, to), for a month the list doesn't reach
export async function fetchRange(from: number, to: number): Promise<Item[]> {
  const ref = 'range:' + ++nextRef
  const message = await bus.request(
    { type: 'get-upcoming', from, to, ref },
    (reply) => reply.type === 'upcoming' && reply.ref === ref,
    { timeout: 15000 }
  )
  return each(message.items, saneItem)
}

export function isLoaded() {
  return loaded
}

export function upcomingItems() {
  return upcoming
}

export function roomMeetings(roomId: string) {
  return meetings.get(roomId) || []
}

export function meetingOf(roomId: string, meetingId: string) {
  return roomMeetings(roomId).find((meeting) => meeting.id === meetingId) || null
}

export function roomName(roomId: string) {
  return roomsStore.getRoom(roomId)?.name || t('a room')
}

// The rooms a meeting can be scheduled in: every room on the list but the secure ones (6.3: they
// keep nothing but their chat)
export function listedRooms() {
  return roomsStore.listedRooms().filter((room) => !room.secure)
}

// Why this phone can't answer in a room now, in the desktop's words, or null
export function lockedOut(roomId: string) {
  const room = roomsStore.getRoom(roomId)
  if (room?.waiting) return t('Waiting for a member to let this device in')
  if (room?.banned) return t('You were removed from this room')
  return null
}

export function roomMembers(roomId: string): Member[] {
  const room = roomsStore.getRoom(roomId)
  return room ? [...room.members.values()] : []
}

// Someone in a room by identity key: { key, tag, name, look, photo, me }
export function person(roomId: string, key: string): Member {
  const me = meStore.getMe()
  if (me && key === me.key) return { ...me, me: true }
  const member = roomsStore.getRoom(roomId)?.members.get(key)
  return member || { key, tag: meStore.tagOf(key), name: null, look: 0 }
}

function named(who: Member, key: string) {
  return (
    (typeof who.name === 'string' && who.name.slice(0, 100)) ||
    '#' + (who.tag || meStore.tagOf(key))
  )
}

// "You", their name, or their #tag
export function whoName(roomId: string, key: string) {
  const who = person(roomId, key)
  return who.me ? t('You') : named(who, key)
}

// lower case "you" in the middle of a line, as the desktop's nameOf
export function nameOf(roomId: string, key: string) {
  const who = person(roomId, key)
  return who.me ? t('you') : named(who, key)
}

export function myKey() {
  return meStore.getMe()?.key ?? null
}

// ---- Occurrences

export function findItem(roomId: string, meetingId: string, occurrence: string) {
  return (
    upcoming.find(
      (item) =>
        item.roomId === roomId && item.meetingId === meetingId && item.occurrence === occurrence
    ) || null
  )
}

// The meeting's next occurrence that isn't over or cancelled (or the one whose call is on)
export function nextOfMeeting(roomId: string, meetingId: string, now = Date.now()) {
  return (
    upcoming.find(
      (item) =>
        item.roomId === roomId &&
        item.meetingId === meetingId &&
        !item.cancelled &&
        (item.end > now || item.callId)
    ) || null
  )
}

// From JOIN_EARLY before it starts until it ends, or while the call that is it goes on
export function joinable(item: Item | null, now = Date.now()) {
  if (!item || item.cancelled) return false
  return !!item.callId || (now >= item.start - JOIN_EARLY && now < item.end)
}

export function isOn(item: Item | null, now = Date.now()) {
  return !!item && !item.cancelled && ((now >= item.start && now < item.end) || !!item.callId)
}

export function repeats(meeting: { repeat?: { freq?: string } } | null) {
  return !!meeting?.repeat?.freq && meeting.repeat.freq !== 'none'
}

// Going, maybe or can't: for yourself, on this occurrence. The list shows it at once; the worker
// says when the room refused it
export function answer(item: Item, value: 'yes' | 'maybe' | 'no') {
  const me = meStore.getMe()
  const before = upcoming
  bus
    .command({
      type: 'rsvp',
      roomId: item.roomId,
      meetingId: item.meetingId,
      occurrence: item.occurrence,
      answer: value
    })
    .catch(() => {
      upcoming = before
      changed()
    })
  upcoming = upcoming.map((entry) =>
    entry.roomId === item.roomId &&
    entry.meetingId === item.meetingId &&
    entry.occurrence === item.occurrence
      ? { ...entry, answer: value, rsvps: me ? { ...entry.rsvps, [me.key]: value } : entry.rsvps }
      : entry
  )
  changed()
}

// Who answered what: { yes: [keys], maybe: [keys], no: [keys] }
export function answersOf(item: Item) {
  const out: Record<'yes' | 'maybe' | 'no', string[]> = { yes: [], maybe: [], no: [] }
  for (const [key, value] of Object.entries(item.rsvps || {})) out[value]?.push(key)
  return out
}

export function agendaMinutes(agenda: { minutes?: number }[] | undefined) {
  return (agenda || []).reduce((sum, item) => sum + (item.minutes || 0), 0)
}

// The call that was this occurrence, once it ended and left its recap (11.20): the row says its
// minutes are ready, and the details open its notes
export function callOf(item: Item) {
  const calls = roomsStore.getRoom(item.roomId)?.calls || []
  return (
    calls.find(
      (call: any) =>
        call?.recap?.meetingId === item.meetingId && call.recap.occurrence === item.occurrence
    ) || null
  )
}

// ---- Daily check-ins (11.5)

export function entriesOf(roomId: string, meetingId: string, occurrence: string) {
  return (checkins.get(roomId)?.entries || []).filter(
    (entry) => entry.meetingId === meetingId && entry.occurrence === occurrence
  )
}

export function isClosed(roomId: string, meetingId: string, occurrence: string) {
  return !!checkins.get(roomId)?.closed.includes(meetingId + '@' + occurrence)
}

export function askCheckins(roomId: string) {
  bus.send({ type: 'get-checkins', roomId })
}
