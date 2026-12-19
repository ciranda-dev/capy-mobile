// Who is in each room's call, as the worker's 'call' events say it (desktop call.js's `calls`,
// `callIds`, `callBegan` and call/limit.js): the people with when each joined and raised a hand on
// this phone's clock, the call's id and its own clock, and how many it takes. src/store/rooms.ts
// keeps the plain list for the room list's chip; this keeps what only the call needs.
import * as bus from '../../../worker/bus'
import { getMe, tagOf } from '../../../store/me'
import { getRoom } from '../../../store/rooms'
import { createSignal } from './store'
import { listOf, isObject } from '../lib/safe'

export type Quality = {
  level?: string
  rtt?: number
  lost?: number
  relayed?: boolean
  reasons?: string[]
  frames?: number
}

export type InCall = {
  key: string
  ms: number
  speaking: boolean
  video: boolean
  screen: boolean
  hand: number | null
  moveOn: { item: string; since: number } | null
  me: boolean
  quality: Quality | null
  group: number | null
  lag?: number
  at: number // when they joined, on this phone's clock
  handAt: number | null // when they raised their hand, on this phone's clock
}

// 15.16: one of your other devices in a room's call, as the worker sees it. They are you: the
// worker leaves them out of `people`, so they ring nothing here and are no second person; the stage
// draws each as a tile of yours, "You (other device)" (parts/people.ts), counted once
export type MineInCall = {
  since: number
  speaking: boolean
  video: boolean
  screen: boolean
  callId: string | null
}

const people = new Map<string, InCall[]>() // room id -> who is in its call
const mines = new Map<string, MineInCall[]>() // room id -> your other devices in its call
const callIds = new Map<string, string>() // room id -> the id of its call now, or the last one
const began = new Map<string, number>() // room id -> when its call began, on this phone's clock
const limits = new Map<string, number>() // room id -> how many its call takes (1.0.10)
// changed: whether what the screens show of it changed (see lookOf)
type Listener = (roomId: string, list: InCall[], before: InCall[], changed: boolean) => void
const listeners = new Set<Listener>()

// Changes when what the screens show of a call changed (who is in it, talking, cameras, hands,
// the link's level and reasons): the worker says the whole list every second, and most seconds
// nothing of that changed, so the call's screen isn't drawn again for nothing
export const signal = createSignal('calls')
// Changes with every 'call' (the links' numbers, the times): only what shows those listens
export const detailSignal = createSignal()
const shown = new Map<string, string>() // room id -> what its list showed last

let wired = false
export function init() {
  if (wired) return
  wired = true
  bus.on((message) => {
    if (message.type === 'call') take(message)
    else if (message.type === 'identity' && message.state !== 'ready') reset()
  })
}

function take({ roomId, people: sent, callId = null, callMs = null, limit, mine }: any) {
  if (typeof roomId !== 'string') return
  // a list of people that isn't one (a bug's, or a modified app's) is nobody, not a dead call
  const list = listOf(sent).filter(isObject)
  mines.set(
    roomId,
    listOf(mine)
      .filter(isObject)
      .map((device: any) => ({
        // the worker says how long each has been in (`ms`), as it does for the people
        since: Number.isFinite(device.ms)
          ? Date.now() - device.ms
          : Number.isFinite(device.since)
            ? device.since
            : Date.now(),
        speaking: device.speaking === true,
        video: device.video === true,
        screen: device.screen === true,
        callId: typeof device.callId === 'string' ? device.callId : null
      }))
  )
  if (typeof callId === 'string' && callId) callIds.set(roomId, callId)
  // the call's own clock, which stays put when whoever started it leaves
  if (typeof callMs === 'number' && Number.isFinite(callMs)) began.set(roomId, Date.now() - callMs)
  if (Number.isInteger(limit) && limit > 0) limits.set(roomId, limit)
  const now = Date.now()
  const before = people.get(roomId) || []
  const next: InCall[] = list.map((person: any) => ({
    key: String(person.key || ''),
    ms: Number.isFinite(person.ms) ? person.ms : 0,
    speaking: person.speaking === true,
    video: person.video === true,
    screen: person.screen === true,
    hand: Number.isFinite(person.hand) ? person.hand : null,
    moveOn: isObject(person.moveOn) ? (person.moveOn as any) : null,
    me: person.me === true,
    quality: isObject(person.quality) ? (person.quality as Quality) : null,
    group: Number.isInteger(person.group) ? person.group : null,
    lag: Number.isFinite(person.lag) ? person.lag : undefined,
    at: now - (Number.isFinite(person.ms) ? person.ms : 0),
    handAt: Number.isFinite(person.hand) ? now - person.hand : null
  }))
  people.set(roomId, next)
  const look = lookOf(next, callIds.get(roomId), limits.get(roomId), mines.get(roomId) || [])
  const changed = shown.get(roomId) !== look
  if (changed) shown.set(roomId, look)
  for (const fn of [...listeners]) {
    try {
      fn(roomId, next, before, changed)
    } catch (err) {
      console.error('call listener', err)
    }
  }
  detailSignal.changed()
  if (changed) signal.changed()
}

// What a call's list shows, as one string to compare: everything but the numbers that move every
// second (how long each has been in, how long a hand has been up, the link's own figures); your
// other devices' tiles too (15.16: one joining, talking or turning its camera or its screen on)
function lookOf(
  list: InCall[],
  callId: string | undefined,
  limit: number | undefined,
  mine: MineInCall[]
) {
  return JSON.stringify([
    callId ?? null,
    limit ?? null,
    mine.map((device) => [device.speaking, device.video, device.screen]),
    list.map((person) => [
      person.key,
      person.me,
      person.speaking,
      person.video,
      person.screen,
      person.hand !== null,
      person.moveOn,
      person.group,
      person.quality?.level ?? null,
      person.quality?.relayed === true,
      person.quality?.reasons ?? null
    ])
  ])
}

function reset() {
  people.clear()
  mines.clear()
  callIds.clear()
  began.clear()
  limits.clear()
  shown.clear()
  detailSignal.changed()
  signal.changed()
}

// fn(roomId, people, before, changed) on every 'call' event, after the lists are updated
export function onCall(fn: Listener) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function peopleIn(roomId: string | null | undefined): InCall[] {
  return roomId ? people.get(roomId) || [] : []
}

// 15.16: your other devices in the room's call (an older worker sends none)
export function mineIn(roomId: string | null | undefined): MineInCall[] {
  return roomId ? mines.get(roomId) || [] : []
}

export function othersIn(roomId: string | null | undefined) {
  return peopleIn(roomId).filter((person) => !person.me)
}

export function callIdOf(roomId: string | null | undefined) {
  return roomId ? callIds.get(roomId) || null : null
}

export function beganOf(roomId: string | null | undefined) {
  return roomId ? (began.get(roomId) ?? null) : null
}

// { count, limit } when the room's call has no seat for you, else null (call/limit.js)
export function fullOf(roomId: string, list = peopleIn(roomId)) {
  const limit = limits.get(roomId)
  if (!limit || list.some((person) => person.me)) return null
  const count = new Set(list.map((person) => person.key)).size
  return count >= limit ? { count, limit } : null
}

// What we know of someone in a room: their profile if they published one (desktop call.js who)
export type Who = {
  key: string
  tag: string
  name: string | null
  look: number
  photo: string | null
  me: boolean
  role?: string
  runs?: boolean
  online?: boolean
}

export function who(roomId: string | null | undefined, key: string): Who {
  const me = getMe()
  if (me && key === me.key) {
    return {
      key,
      tag: me.tag,
      name: me.name,
      look: me.look ?? 0,
      photo: me.photo ?? null,
      me: true
    }
  }
  const member = roomId ? getRoom(roomId)?.members.get(key) : null
  if (member) {
    return {
      key,
      tag: member.tag || tagOf(key),
      name: member.name ?? null,
      look: Number.isInteger(member.look) ? (member.look as number) : 0,
      photo: member.photo ?? null,
      me: false,
      role: member.role,
      runs: member.runs === true,
      online: member.online === true
    }
  }
  return { key, tag: tagOf(key), name: null, look: 0, photo: null, me: false }
}

// A person's name as the call says it: their name, else their #tag
export function nameOf(roomId: string | null | undefined, key: string) {
  const person = who(roomId, key)
  return person.name || '#' + person.tag
}
