import * as bus from '../../../worker/bus'
import * as settings from '../../../store/settings'
import { getMe, subscribe as onMe } from '../../../store/me'
import { getRoom } from '../../../store/rooms'
import { nameOf } from './calls'
import { isObject } from '../lib/safe'
import { factsOf, questionsOf, type Question } from '../lib/recapAi'

const STORE = 'missedRecaps'
const KEPT = 40

export type MissedState = {
  roomId: string
  phase: 'idle' | 'reading' | 'writing' | 'done' | 'nothing' | 'no-model' | 'failed'
  summary: string
  questions: Question[]
  error: string
}
type Saved = { roomId: string; summary: string; questions: Question[] }

const states = new Map<string, MissedState>()
const listeners = new Set<() => void>()
const drafts = new Map<string, { roomId: string; text: string }>()
let asking = 0

function all(): Record<string, Record<string, Saved>> {
  const value = settings.get(STORE)
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

function mine(key: string) {
  return all()[key] || {}
}

function keep(key: string, entries: Record<string, Saved>) {
  const ids = Object.keys(entries)
  while (ids.length > KEPT) delete entries[ids.shift() as string]
  settings.set(STORE, { ...all(), [key]: entries }, { quiet: true })
}

function changed() {
  for (const fn of listeners) fn()
}

export function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function stateOf(callId: string, roomId: string): MissedState {
  let state = states.get(callId)
  if (!state) {
    const me = getMe()?.key
    const saved = me ? mine(me)[callId] : null
    state = { roomId, phase: 'idle', summary: '', questions: [], error: '' }
    if (isObject(saved) && typeof saved.summary === 'string' && Array.isArray(saved.questions)) {
      state = { ...state, phase: 'done', summary: saved.summary, questions: saved.questions }
    }
    states.set(callId, state)
  }
  return state
}

export function setMissed(callId: string, roomId: string, fields: Partial<MissedState>) {
  const next = { ...stateOf(callId, roomId), ...fields }
  states.set(callId, next)
  changed()
  const me = getMe()?.key
  const room = getRoom(roomId)
  if (next.phase !== 'done' || !me || !room || room.secure) return
  const { [callId]: _old, ...rest } = mine(me)
  keep(me, { ...rest, [callId]: { roomId, summary: next.summary, questions: next.questions } })
}

export function draftOf(callId: string) {
  return drafts.get(callId)?.text || ''
}

export function setDraft(callId: string, roomId: string, text: string) {
  if (text) drafts.set(callId, { roomId, text })
  else drafts.delete(callId)
}

export async function factsFor(roomId: string, call: any) {
  const notes = await bus.request(
    { type: 'get-notes', roomId, callId: call.id },
    (message) => message.type === 'notes' && message.roomId === roomId && message.callId === call.id
  )
  const minutes = isObject(notes.minutes) ? notes.minutes : null
  const facts = factsOf({
    recap: call.recap,
    minutes,
    me: getMe()?.key,
    nameOf: (key) => nameOf(roomId, key)
  })
  return { minutes, facts }
}

export async function questionsFor(roomId: string, callId: string, minutes: any) {
  if (!minutes) return []
  const ask = 'missed:' + ++asking
  const answer = await bus.request(
    { type: 'get-moments', roomId, callId, minutes: { openQuestions: minutes.openQuestions }, ask },
    (message) => message.type === 'moments' && message.callId === callId && message.ask === ask
  )
  return questionsOf(minutes, answer.moments)
}

function forgetRoom(roomId: string) {
  const me = getMe()?.key
  if (me) {
    const entries = Object.entries(mine(me)).filter(([, entry]) => entry.roomId !== roomId)
    keep(me, Object.fromEntries(entries))
  }
  for (const [callId, state] of states) if (state.roomId === roomId) states.delete(callId)
  for (const [callId, draft] of drafts) if (draft.roomId === roomId) drafts.delete(callId)
  changed()
}

function forgetHere() {
  states.clear()
  drafts.clear()
  changed()
}

export function forgetMissed(key: string) {
  const { [key]: _gone, ...rest } = all()
  settings.set(STORE, rest, { quiet: true })
  forgetHere()
}

let wired = false
export function init() {
  if (wired) return
  wired = true
  bus.on((message) => {
    if (message.type !== 'room-erased' && message.type !== 'room-left') return
    if (typeof message.roomId === 'string') forgetRoom(message.roomId)
  })
  onMe(() => {
    if (!getMe()) forgetHere()
  })
}
