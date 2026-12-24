import { AppState } from 'react-native'
import { useSyncExternalStore } from 'react'
import * as bus from '../worker/bus'
import * as settings from '../store/settings'
import * as rooms from '../store/rooms'
import { getMe, subscribe as onMe } from '../store/me'
import { mayHave, picked, verdictNow } from './state'
import { present, setInCall, smallerContext, unload } from './worklet'
import { chapters, writeMinutes } from './jobs'
import * as found from './found'
import { stop as stopReading } from './readAloud'
import { holdOf, mayRun, modelById, roomNow } from './models'
import { CLOSED, NO_ROOM, NO_ROOM_REST } from './errors'
import * as device from './device'
import {
  foundKinds,
  missedOf,
  paused,
  remember,
  ROW_STEP,
  rowsAgain,
  stepsLeft,
  stepsOf,
  worthPreparing,
  type RowName,
  type Rows,
  type Row,
  type Step,
  type Joined
} from './after-plan'

const SETTLE = 3000
const RECHECK = 60 * 1000
const STORE = 'afterCalls'
const RUNNING = 'afterCallRunning'

export type CallState = {
  roomId: string
  step: Step | 'waiting' | null
  error: string
  noModel: boolean
  rows: Rows | null
  hold: string | null
}

type Entry = {
  roomId: string
  callId: string
  only: Step[] | null
  force: boolean
  everything: boolean
}
type Running = Entry & { cancel: (() => void) | null; cancelled: boolean }

const states = new Map<string, CallState>()
const listeners = new Set<() => void>()
const queue: Entry[] = []
let running: Running | null = null
let inCall = false
let rev = 0
let timer: ReturnType<typeof setTimeout> | null = null
let recheck: ReturnType<typeof setTimeout> | null = null
let mounted = false

function changed() {
  rev++
  for (const fn of [...listeners]) fn()
}

export function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function useAfterCall(callId: string) {
  useSyncExternalStore(subscribe, () => rev)
  return states.get(callId) || null
}

export function stateOf(callId: string) {
  return states.get(callId) || null
}

export function inACall() {
  return inCall
}

export function afterCallBusy() {
  return running !== null || queue.length > 0
}

const starts = new Set<() => void>()
export function onCallStarted(fn: () => void) {
  starts.add(fn)
  return () => {
    starts.delete(fn)
  }
}

const ends = new Set<() => void>()
export function onCallEnded(fn: () => void) {
  ends.add(fn)
  return () => {
    ends.delete(fn)
  }
}

function setState(callId: string, fields: Partial<CallState>) {
  states.set(callId, {
    roomId: '',
    step: null,
    error: '',
    noModel: false,
    rows: null,
    hold: null,
    ...states.get(callId),
    ...fields
  })
  changed()
}

function setRow(callId: string, row: RowName, fields: Row) {
  const state = states.get(callId)
  if (!state?.rows) return
  setState(callId, { rows: { ...state.rows, [row]: fields } })
}

function wantsNow() {
  return {
    minutes: settings.get('autoMinutes') !== false,
    findings: found.enabled('findings'),
    questions: found.enabled('questions')
  }
}

const secure = (roomId: string) => !!rooms.getRoom(roomId)?.secure

function allKept(): Record<string, { joined: Joined[]; done: string[] }> {
  const value = settings.get(STORE)
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

function kept() {
  const me = getMe()
  if (!me) return null
  const value = allKept()[me.key]
  return {
    joined: Array.isArray(value?.joined) ? value.joined : [],
    done: Array.isArray(value?.done) ? value.done : []
  }
}

function keep(next: { joined: Joined[]; done: string[] }) {
  const me = getMe()
  if (!me) return
  settings.set(STORE, { ...allKept(), [me.key]: next }, { quiet: true })
}

export function joined(roomId: string, callId: string) {
  if (!callId || secure(roomId)) return
  const saved = kept()
  if (!saved || saved.joined.some((entry) => entry.callId === callId)) return
  const ids = remember(
    saved.joined.map((entry) => entry.callId),
    callId
  )
  const entries = [...saved.joined, { roomId, callId }]
  keep({ ...saved, joined: entries.filter((entry) => ids.includes(entry.callId)) })
}

function markDone(callId: string) {
  const saved = kept()
  if (saved) keep({ ...saved, done: remember(saved.done, callId) })
}

export function forgetIdentity(key: string) {
  const rest = { ...allKept() }
  delete rest[key]
  settings.set(STORE, rest, { quiet: true })
  found.forgetIdentity(key)
}

export function ended(roomId: string, callId: string) {
  if (!callId || secure(roomId)) return
  joined(roomId, callId)
  const busy = running?.callId === callId || queue.some((entry) => entry.callId === callId)
  const state = states.get(callId)
  if (!busy && state) states.set(callId, { ...state, rows: null })
  enqueue({ roomId, callId, only: null, force: false, everything: false })
}

export function retry(roomId: string, callId: string, step: Step | null = null) {
  if (secure(roomId)) return
  enqueue({ roomId, callId, only: step ? [step] : null, force: true, everything: false }, true)
}

export function writeNow(roomId: string, callId: string) {
  if (secure(roomId)) return
  const busy = running?.callId === callId
  if (busy) return
  const index = queue.findIndex((entry) => entry.callId === callId)
  if (index >= 0) queue.splice(index, 1)
  enqueue({ roomId, callId, only: null, force: true, everything: true }, true)
}

function enqueue(entry: Entry, first = false) {
  if (running?.callId === entry.callId || queue.some((one) => one.callId === entry.callId)) return
  if (first) queue.unshift(entry)
  else queue.push(entry)
  const was = states.get(entry.callId)?.rows
  const wants = entry.everything ? { ...wantsNow(), minutes: true } : wantsNow()
  setState(entry.callId, {
    roomId: entry.roomId,
    step: 'waiting',
    error: '',
    noModel: false,
    hold: null,
    rows: rowsAgain(was, wants, entry.only)
  })
  later()
}

function catchUp(roomId: string, calls: any[]) {
  const saved = kept()
  if (!saved || secure(roomId)) return
  const mine = saved.joined.filter((entry) => entry.roomId === roomId)
  const list = new Map([[roomId, Array.isArray(calls) ? calls : []]])
  for (const entry of missedOf(mine, saved.done, list, Date.now())) {
    enqueue({
      roomId: entry.roomId,
      callId: entry.callId,
      only: null,
      force: false,
      everything: false
    })
  }
}

function forgetRoom(roomId: string) {
  for (let i = queue.length - 1; i >= 0; i--) if (queue[i].roomId === roomId) queue.splice(i, 1)
  if (running?.roomId === roomId) stopRunning(false)
  for (const [callId, state] of states) if (state.roomId === roomId) states.delete(callId)
  found.forgetRoom(roomId)
  changed()
}

function later(ms = SETTLE) {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    next().catch((err) => console.error('after-call:', err?.message))
  }, ms)
}

function stopRunning(again = true) {
  const current = running
  if (!current) return
  current.cancelled = true
  if (settings.get(RUNNING)) settings.set(RUNNING, null, { quiet: true })
  current.cancel?.()
  if (again) {
    queue.unshift({
      roomId: current.roomId,
      callId: current.callId,
      only: current.only,
      force: current.force,
      everything: current.everything
    })
    giveWay(current.callId)
  }
}

function giveWay(callId: string) {
  const rows = states.get(callId)?.rows
  setState(callId, { step: 'waiting', ...(rows && { rows: paused(rows) }) })
}

const onScreen = () => AppState.currentState === 'active'

async function next() {
  if (running || inCall || queue.length === 0 || !getMe() || !onScreen()) return
  const head = queue[0]
  if (!head.force) {
    const hold = holdOf(await device.power())
    if (hold) {
      setState(head.callId, { hold })
      if (recheck) clearTimeout(recheck)
      recheck = setTimeout(() => {
        recheck = null
        later(0)
      }, RECHECK)
      return
    }
  }
  if (running || inCall || queue[0] !== head || !onScreen()) return
  queue.shift()
  const current: Running = { ...head, cancel: null, cancelled: false }
  running = current
  setState(head.callId, { hold: null })
  const me = getMe()
  if (me) {
    settings.set(
      RUNNING,
      { key: me.key, roomId: head.roomId, callId: head.callId },
      { quiet: true }
    )
  }
  try {
    await prepare(current)
    if (!current.cancelled) markDone(head.callId)
  } catch (err: any) {
    if (current.cancelled) {
      // stopRunning already said what comes next
    } else if (err?.cancelled) {
      queue.unshift(head)
      giveWay(head.callId)
    } else setState(head.callId, { step: null, error: String(err?.message || '') })
  } finally {
    running = null
    if (settings.get(RUNNING)) settings.set(RUNNING, null, { quiet: true })
    if (!current.cancelled || !inCall) later()
    changed()
  }
}

function closedIn() {
  const was = settings.get(RUNNING)
  if (!was || typeof was !== 'object') return
  settings.set(RUNNING, null, { quiet: true })
  const me = getMe()
  if (!me || was.key !== me.key || typeof was.callId !== 'string') return
  markDone(was.callId)
  if (typeof was.roomId === 'string') {
    setState(was.callId, { roomId: was.roomId, step: null, rows: null, error: CLOSED })
  }
}

function readNotes(roomId: string, callId: string) {
  return bus.request(
    { type: 'get-notes', roomId, callId },
    (message) => message.type === 'notes' && message.roomId === roomId && message.callId === callId
  )
}

function agendaOf(notes: any) {
  const items = notes.agenda?.items || notes.meeting?.agenda || []
  return (Array.isArray(items) ? items : []).map(
    ({ title, minutes, spent = 0, done = false }: any) => ({ title, minutes, spent, done })
  )
}

function nameIn(roomId: string, key: string) {
  const room = rooms.getRoom(roomId)
  return room ? rooms.nameOf(room, key) : String(key).slice(0, 6)
}

async function prepare(current: Running) {
  const { roomId, callId, everything, force } = current
  const me = getMe()
  if (!me || secure(roomId)) return
  if (!mayHave('llm') || !(await present('llm'))) {
    setState(callId, { step: null, noModel: true, rows: null })
    return
  }
  if (!force) {
    const verdict = await verdictNow('llm')
    if (verdict && !mayRun(verdict)) {
      setState(callId, {
        step: null,
        rows: null,
        error: verdict === 'heavy' ? NO_ROOM : CLOSED
      })
      return
    }
  }
  const notes = await readNotes(roomId, callId)
  if (current.cancelled) return
  if (!worthPreparing(notes.segments)) {
    setState(callId, { step: null, rows: null })
    return
  }
  if (!force && notes.minutes) {
    setState(callId, { step: null, rows: null })
    return
  }
  await unload('asr').catch(() => {})
  await unload('embed').catch(() => {})
  if (current.cancelled) return
  const space = me.key + '/' + roomId
  const nameOf = (key: string) => nameIn(roomId, key)
  const segments: any[] = Array.isArray(notes.segments) ? notes.segments : []
  const spoken = segments.filter((segment) => segment.text)
  // a voice a computer named is a person of its own, not the owner of that computer
  const people = [
    ...new Map<string, string>([
      ...(notes.people || []).map((p: any) => [p.key, nameOf(p.key)] as [string, string]),
      ...spoken.map(
        (s) => [s.name ? s.key + ':' + s.voice : s.key, s.name || nameOf(s.key)] as [string, string]
      )
    ]).values()
  ]
  const transcript = spoken.map((segment) => ({
    name: segment.name || nameOf(segment.key),
    startMs: segment.startMs,
    endMs: segment.endMs,
    text: segment.text
  }))
  const wants = everything ? { ...wantsNow(), minutes: true } : wantsNow()
  const rows = rowsAgain(states.get(callId)?.rows, wants, [])
  setState(callId, { rows })
  const steps = stepsLeft(rows, stepsOf(wants)).filter(
    (step) => !current.only || current.only.includes(step)
  )
  const errors: string[] = []
  let smaller = false
  try {
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i]
      if (current.cancelled) return
      const model = modelById(picked('llm')?.id)
      if (model && !roomNow(model, await device.read())) {
        throw new Error('Not enough free memory right now. Close other apps and try again.')
      }
      setState(callId, { step, error: '' })
      try {
        if (step === 'minutes') await minutesStep(current, notes, { transcript, people, space })
        else if (step === 'found') await foundStep(current, notes, wants)
        else await chaptersStep(current, { transcript, space })
      } catch (err: any) {
        if (err?.cancelled || current.cancelled) throw err
        if (err?.noRoom && !smaller && smallerContext()) {
          smaller = true
          await unload('llm').catch(() => {})
          i--
          continue
        }
        const message = err?.noRoom ? NO_ROOM : String(err?.message || '')
        errors.push(message)
        failStep(callId, step, message)
        if (err?.noRoom) {
          for (const rest of steps.slice(i + 1)) failStep(callId, rest, NO_ROOM_REST)
          break
        }
      } finally {
        if (!current.cancelled) await unload('llm').catch(() => {})
      }
    }
    if (!current.cancelled) setState(callId, { step: null, error: errors[0] || '' })
  } finally {
    unload('llm').catch(() => {})
  }
}

function failStep(callId: string, step: Step, error: string) {
  const rows = states.get(callId)?.rows
  if (!rows) return
  const next = { ...rows }
  for (const [row, of] of Object.entries(ROW_STEP) as [RowName, Step][]) {
    if (of !== step || !next[row]) continue
    if (next[row].state === 'running') next[row] = { state: 'failed', error }
    else if (next[row].state === 'waiting') next[row] = { state: 'skipped' }
  }
  const rowsOf = (Object.keys(ROW_STEP) as RowName[]).filter((row) => ROW_STEP[row] === step)
  if (!rowsOf.some((row) => next[row]?.state === 'failed')) {
    const first = rowsOf.find((row) => next[row]?.state === 'skipped')
    if (first) next[first] = { state: 'failed', error }
  }
  setState(callId, { rows: next })
}

const mineListeners = new Set<(callId: string) => void>()
export function onMine(fn: (callId: string) => void) {
  mineListeners.add(fn)
  return () => {
    mineListeners.delete(fn)
  }
}

async function minutesStep(
  current: Running,
  notes: any,
  { transcript, people, space }: { transcript: any[]; people: string[]; space: string }
) {
  const { roomId, callId } = current
  setRow(callId, 'minutes', { state: 'running' })
  const job = writeMinutes(transcript, people, {
    agenda: agendaOf(notes),
    space,
    callId,
    onProgress: (_, counts) => {
      if (!current.cancelled) setRow(callId, 'minutes', { state: 'running', ...counts })
    }
  })
  current.cancel = job.cancel
  const { minutes, model } = await job.promise
  current.cancel = null
  if (current.cancelled) return
  setRow(callId, 'minutes', { state: 'done' })
  for (const fn of [...mineListeners]) fn(callId)
  const now = await readNotes(roomId, callId)
  if (!now.minutes) bus.send({ type: 'set-minutes', roomId, callId, minutes, model })
}

async function foundStep(current: Running, notes: any, wants: ReturnType<typeof wantsNow>) {
  const { roomId, callId } = current
  const kinds = foundKinds(wants)
  const entries = found.entriesOf(notes.segments || [], (key) => nameIn(roomId, key))
  current.cancel = () => found.cancelScan(callId)
  const outcome = await found.scan(roomId, callId, {
    entries,
    people: found.peopleOf(
      entries,
      (notes.people || []).map((person: any) => nameIn(roomId, person.key))
    ),
    marks: notes.marks || [],
    tasks: (rooms.getRoom(roomId)?.tasks || []).filter((task) => task.callId === callId),
    kinds,
    onKind: ({ kind, phase, counts }) => {
      if (current.cancelled) return
      if (phase !== 'done') return setRow(callId, kind, { state: 'running', ...counts })
      const count = found.countOf(callId)
      setRow(
        callId,
        kind,
        kind === 'findings'
          ? { state: 'done', decisions: count.decisions, tasks: count.tasks }
          : { state: 'done', count: count.questions }
      )
    }
  })
  current.cancel = null
  if (outcome === 'cancelled') {
    throw Object.assign(new Error('Cancelled'), { cancelled: true })
  }
  if (outcome === false) {
    const message = found.stateOf(callId).error || 'Something went wrong. Try again.'
    throw Object.assign(new Error(message), { noRoom: message === NO_ROOM })
  }
}

async function chaptersStep(
  current: Running,
  { transcript, space }: { transcript: any[]; space: string }
) {
  const { callId } = current
  setRow(callId, 'chapters', { state: 'running' })
  const job = chapters(space, callId, transcript, {
    onProgress: (_, counts) => {
      if (!current.cancelled) setRow(callId, 'chapters', { state: 'running', ...counts })
    }
  })
  current.cancel = job.cancel
  const answer = await job.promise
  current.cancel = null
  if (current.cancelled) return
  const list = Array.isArray(answer?.chapters) ? answer.chapters : []
  setRow(callId, 'chapters', { state: 'done', count: list.length })
}

export function mount() {
  if (mounted) return
  mounted = true
  closedIn()
  // required, not imported: the call area imports src/ai itself
  const session = require('../screens/call/state/session')
  const calls = require('../screens/call/state/calls')
  const sessionSignal = require('../screens/call/state/sessionSignal')
  let room: string | null = null
  let call: string | null = null
  const follow = () => {
    const now = session.state.roomId as string | null
    if (now) {
      const id = (calls.callIdOf(now) as string | undefined) || null
      if (!room) {
        inCall = true
        setInCall(true)
        for (const fn of [...starts]) fn()
        stopReading()
        if (running) stopRunning()
      }
      room = now
      if (id && id !== call) {
        call = id
        joined(now, id)
      }
    } else if (room) {
      const was = { room, call }
      room = null
      call = null
      inCall = false
      setInCall(false)
      for (const fn of [...ends]) fn()
      if (was.call) ended(was.room, was.call)
      else later()
    }
  }
  sessionSignal.signal.subscribe(follow)
  follow()
  bus.on((message) => {
    if (message.type === 'calls' && typeof message.roomId === 'string') {
      catchUp(message.roomId, message.calls)
    } else if (message.type === 'room-erased' || message.type === 'room-left') {
      if (typeof message.roomId === 'string') forgetRoom(message.roomId)
    }
  })
  AppState.addEventListener('change', (state) => {
    if (state === 'active') later()
    else if (running) stopRunning()
  })
  onMe(() => {
    if (getMe()) return
    queue.length = 0
    if (running) stopRunning(false)
    states.clear()
    changed()
  })
}
