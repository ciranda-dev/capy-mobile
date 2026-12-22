import * as bus from '../../../worker/bus'
import { getMe, tagOf } from '../../../store/me'
import { getRoom } from '../../../store/rooms'
import { createSignal } from './store'
import { listOf, isObject } from '../lib/safe'
import { callNote } from '../lib/callNote'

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
  huddle: boolean
  recording: boolean
  studio: boolean
  voices: boolean
  quality: Quality | null
  group: number | null
  lag?: number
  at: number
  handAt: number | null
}

export type MineInCall = {
  since: number
  speaking: boolean
  video: boolean
  screen: boolean
  huddle: boolean
  callId: string | null
}

const people = new Map<string, InCall[]>()
const mines = new Map<string, MineInCall[]>()
const callIds = new Map<string, string>()
const began = new Map<string, number>()
const limits = new Map<string, number>()
type Listener = (roomId: string, list: InCall[], before: InCall[], changed: boolean) => void
const listeners = new Set<Listener>()

export const signal = createSignal('calls')
export const detailSignal = createSignal()
const shown = new Map<string, string>()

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
  const list = listOf(sent).filter(isObject)
  mines.set(
    roomId,
    listOf(mine)
      .filter(isObject)
      .map((device: any) => ({
        since: Number.isFinite(device.ms)
          ? Date.now() - device.ms
          : Number.isFinite(device.since)
            ? device.since
            : Date.now(),
        speaking: device.speaking === true,
        video: device.video === true,
        screen: device.screen === true,
        huddle: device.huddle === true,
        callId: typeof device.callId === 'string' ? device.callId : null
      }))
  )
  if (typeof callId === 'string' && callId) callIds.set(roomId, callId)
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
    huddle: person.huddle === true,
    recording: person.recording === true,
    studio: person.studio === true,
    voices: person.voices === true,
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
      person.huddle,
      person.recording,
      person.studio,
      person.voices,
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

export function onCall(fn: Listener) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function peopleIn(roomId: string | null | undefined): InCall[] {
  return roomId ? people.get(roomId) || [] : []
}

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

export function fullOf(roomId: string, list = peopleIn(roomId)) {
  const limit = limits.get(roomId)
  if (!limit || list.some((person) => person.me)) return null
  const count = new Set(list.map((person) => person.key)).size
  return count >= limit ? { count, limit } : null
}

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

export function nameOf(roomId: string | null | undefined, key: string) {
  const person = who(roomId, key)
  return person.name || '#' + person.tag
}

export function callNoteIn(roomId: string | null | undefined) {
  return callNote(
    peopleIn(roomId).map((person) => ({
      ...person,
      name: person.me ? '' : nameOf(roomId, person.key)
    }))
  )
}

export function recordingIn(roomId: string | null | undefined) {
  return peopleIn(roomId).some((person) => person.recording || person.studio)
}
