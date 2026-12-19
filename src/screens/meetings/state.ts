import { useEffect, useState, useSyncExternalStore } from 'react'
import * as bus from '../../worker/bus'
import * as meStore from '../../store/me'
import * as roomsStore from '../../store/rooms'
import { t } from '../../i18n'
import { DAY, startOfDay } from './time'
import { saneItem, saneMeeting, saneEntry, type Item, type Meeting, type Entry } from './sane'

export const JOIN_EARLY = 10 * 60 * 1000
export const WINDOW = 42 * DAY
const LATE = 25 * 1000

export type Member = roomsStore.Member

const meetings = new Map<string, Meeting[]>()
const callIds = new Map<string, string | null>()
const checkins = new Map<string, { entries: Entry[]; closed: string[] }>()
let upcoming: Item[] = []
let loaded = false
let askedAt = 0
let version = 0
const listeners = new Set<() => void>()
let refreshTimer: ReturnType<typeof setTimeout> | null = null
let nextRef = 0

function records(list: unknown): any[] {
  return Array.isArray(list) ? list.filter((item) => item !== null && typeof item === 'object') : []
}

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

export function useMeetings() {
  useSyncExternalStore(subscribe, getVersion)
  roomsStore.useRevision()
  useSyncExternalStore(meStore.subscribe, meStore.snapshot)
}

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

setInterval(() => {
  if (meStore.getMe()) refresh()
}, 60 * 1000)

export function refresh() {
  if (refreshTimer) clearTimeout(refreshTimer)
  refreshTimer = setTimeout(() => {
    const from = startOfDay(Date.now())
    if (!loaded && !askedAt) askedAt = performance.now()
    bus.send({ type: 'get-upcoming', from, to: from + WINDOW, ref: 'upcoming' })
  }, 120)
}

export function isLate(now = performance.now()) {
  return !loaded && askedAt > 0 && now - askedAt >= LATE
}

export function retry() {
  askedAt = performance.now()
  changed()
  refresh()
}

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

export function listedRooms() {
  return roomsStore.listedRooms().filter((room) => !room.secure)
}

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

export function whoName(roomId: string, key: string) {
  const who = person(roomId, key)
  return who.me ? t('You') : named(who, key)
}

export function nameOf(roomId: string, key: string) {
  const who = person(roomId, key)
  return who.me ? t('you') : named(who, key)
}

export function myKey() {
  return meStore.getMe()?.key ?? null
}

export function findItem(roomId: string, meetingId: string, occurrence: string) {
  return (
    upcoming.find(
      (item) =>
        item.roomId === roomId && item.meetingId === meetingId && item.occurrence === occurrence
    ) || null
  )
}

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

export function answersOf(item: Item) {
  const out: Record<'yes' | 'maybe' | 'no', string[]> = { yes: [], maybe: [], no: [] }
  for (const [key, value] of Object.entries(item.rsvps || {})) out[value]?.push(key)
  return out
}

export function agendaMinutes(agenda: { minutes?: number }[] | undefined) {
  return (agenda || []).reduce((sum, item) => sum + (item.minutes || 0), 0)
}

export function callOf(item: Item) {
  const calls = roomsStore.getRoom(item.roomId)?.calls || []
  return (
    calls.find(
      (call: any) =>
        call?.recap?.meetingId === item.meetingId && call.recap.occurrence === item.occurrence
    ) || null
  )
}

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
