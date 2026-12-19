// What this phone prepares by itself once a call is over for it, as the desktop's
// renderer/js/after-call.js does: your own minutes, the decisions, tasks and unanswered questions to
// add with a tap (found.ts), and the chapters of the transcript, so they are waiting the first time
// the notes open. Every device that was in the call does it for itself, with the model on it; with
// none here nothing runs and the notes say so, with the way to Settings.
//
// The desktop's rules: one call at a time and one helper after the other, on the one model; never in
// a call (one that starts stops what was running, which goes on after it; the worklet also refuses
// any LLM job while index.ts says a call is on); never in a secure room; nothing for a call where
// nothing was transcribed; a log out, or leaving the room, stops it. The phone's own (research 4.4):
// only while Capy is on screen (leaving it stops the job, which goes on when Capy is back: iOS frees a
// big app in the background first), and not while the phone saves its battery, is low and
// unplugged, or is hot; "Write the notes now" (writeNow) goes past those three, never past a call.
// What it makes stays on this phone (your minutes and the chapters in the worklet's folders, the
// suggestions in found.ts), with one exception that is the minutes' own (4.3): when the room has no
// minutes of the call yet, yours are shared with it, so an older app and someone with no model have
// some. A call this phone was in and never got its notes for is prepared once at the next start.
// 0.0.4 item 18 (the iPhone closed by its memory): one model at a time, each let go of before the
// next (the transcription model and Search & ask's before the LLM, the LLM after each step); a
// context that couldn't get its memory is tried once with the smaller one, then the steps left say
// why they didn't run; nothing runs by itself with a model that closed Capy here, one heavier than
// it, or one this phone hasn't the memory for (a tap still can); a run Capy closed in is never
// started again by itself (a tap does); and when the room has minutes already (another device's),
// nothing runs by itself: "Write the notes now" offers it.
import { AppState } from 'react-native'
import { useSyncExternalStore } from 'react'
import * as bus from '../worker/bus'
import * as settings from '../store/settings'
import * as rooms from '../store/rooms'
import { getMe, subscribe as onMe } from '../store/me'
import * as ai from './index'
import * as found from './found'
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

const SETTLE = 3000 // ms after a call: the last segments land first
const RECHECK = 60 * 1000 // ms between looks at the battery and the heat while the queue waits
const STORE = 'afterCalls' // identity key -> { joined: [{ roomId, callId }], done: [callId] }
// The run under way, kept while it runs ({ key, roomId, callId }): found at a start, Capy closed in
// it (iOS ends an app that takes too much), and it is never started again by itself
const RUNNING = 'afterCallRunning'

export type CallState = {
  roomId: string
  step: Step | 'waiting' | null
  error: string
  noModel: boolean
  rows: Rows | null
  hold: string | null // why it waits (a t() key): the phone is hot, saving its battery, low
}

// force: past the battery and the heat; everything: the minutes too, with their switch off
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

// ---- Kept per identity: the calls this phone was in, and those it prepared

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

// You are in a room's call: remembered, so its notes are prepared even if Capy stops before it ends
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

// ---- The queue

// A call is over for you: its notes are prepared once it's their turn
export function ended(roomId: string, callId: string) {
  if (!callId || secure(roomId)) return
  joined(roomId, callId)
  const busy = running?.callId === callId || queue.some((entry) => entry.callId === callId)
  const state = states.get(callId)
  if (!busy && state) states.set(callId, { ...state, rows: null })
  enqueue({ roomId, callId, only: null, force: false, everything: false })
}

// Again, for a call whose preparing failed or was never done ("Try again" in its notes)
export function retry(roomId: string, callId: string, step: Step | null = null) {
  if (secure(roomId)) return
  enqueue({ roomId, callId, only: step ? [step] : null, force: true, everything: false }, true)
}

// "Write the notes now": everything that isn't done, past the battery and the heat (never a call)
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
  // writeNow: the minutes too, even with "Write notes after calls" off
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

// At a start: the calls of a room this phone was in, and never prepared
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

// Stops what runs; again: it goes back to the head of the queue, for after (what is done stays done)
function stopRunning(again = true) {
  const current = running
  if (!current) return
  current.cancelled = true
  // stopped on purpose (Capy left the front, a call began, a log out): a close after this one isn't
  // the run's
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
  // the battery and the heat, unless a person asked for it now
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
      // stopped here (a call began, Capy left the front, a log out): stopRunning said what next
    } else if (err?.cancelled) {
      // something went first (a question asked, the worklet in a call): this goes on after it
      queue.unshift(head)
      giveWay(head.callId)
    } else setState(head.callId, { step: null, error: String(err?.message || '') })
  } finally {
    running = null
    if (settings.get(RUNNING)) settings.set(RUNNING, null, { quiet: true })
    if (!current.cancelled || !inCall) later()
  }
}

// At a start: a run Capy closed in (RUNNING still set). That call is done as far as running by
// itself goes, and its notes say why, with Try again (0.0.4 item 18: never a loop of closes)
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
  // With no model on this phone nothing runs, and nothing downloads by itself; a phone that never
  // had one doesn't even start the AI's engine to ask (0.0.4 item 19)
  if (!ai.mayHave('llm') || !(await ai.ready('llm'))) {
    setState(callId, { step: null, noModel: true, rows: null })
    return
  }
  // Nothing runs by itself with a model that closed Capy here, one heavier than it, or one this
  // phone hasn't the memory for: a tap still can (Write the notes now, Try again)
  if (!force) {
    const verdict = await ai.verdictNow('llm')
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
  // The room has minutes already (another device's): this phone's own run is offered, not forced
  if (!force && notes.minutes) {
    setState(callId, { step: null, rows: null })
    return
  }
  // One model at a time: what a call or a question left loaded goes before the LLM comes in
  await ai.unload('asr').catch(() => {})
  await ai.unload('embed').catch(() => {})
  if (current.cancelled) return
  const space = me.key + '/' + roomId
  const nameOf = (key: string) => nameIn(roomId, key)
  const segments: any[] = Array.isArray(notes.segments) ? notes.segments : []
  const spoken = segments.filter((segment) => segment.text)
  const people = [
    ...new Set([...(notes.people || []).map((p: any) => p.key), ...spoken.map((s) => s.key)])
  ].map(nameOf)
  const transcript = spoken.map((segment) => ({
    name: nameOf(segment.key),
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
  let smaller = false // the smaller context was tried for a step that ran out of memory
  try {
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i]
      if (current.cancelled) return
      // Android: the system has to have room for the model now, above where it starts killing apps
      const model = modelById(ai.picked('llm')?.id)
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
        // Its memory ran out: once with the smaller context (the worker reloads it so), then the
        // steps left aren't tried, and say why
        if (err?.noRoom && !smaller && ai.smallerContext()) {
          smaller = true
          await ai.unload('llm').catch(() => {})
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
        // each step lets the model go before the next one loads it again: nothing of one stays
        if (!current.cancelled) await ai.unload('llm').catch(() => {})
      }
    }
    if (!current.cancelled) setState(callId, { step: null, error: errors[0] || '' })
  } finally {
    ai.unload('llm').catch(() => {}) // the memory, back to the phone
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

// What the notes screens hear: your minutes of a call were written here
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
  const job = ai.writeMinutes(transcript, people, {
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
  // The room's minutes, if it has none yet (the desktop's rule): an older app and someone with no
  // model read them. They are the AI's words: nothing in them becomes a task or a decision by itself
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
    // the memory's sentence (errors.ts) keeps its meaning: the smaller context is tried once
    throw Object.assign(new Error(message), { noRoom: message === NO_ROOM })
  }
}

async function chaptersStep(
  current: Running,
  { transcript, space }: { transcript: any[]; space: string }
) {
  const { callId } = current
  setRow(callId, 'chapters', { state: 'running' })
  const job = ai.chapters(space, callId, transcript, {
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

// ---- Wiring, once an identity is here (settings' AfterCallHost mounts it)

export function mount() {
  if (mounted) return
  mounted = true
  closedIn()
  // The call you're in, as the call area's session says it: in a call nothing runs, and its end
  // queues its notes. Required here, not imported: the call area imports src/ai itself
  const session = require('../screens/call/state/session')
  const calls = require('../screens/call/state/calls')
  let room: string | null = null
  let call: string | null = null
  const follow = () => {
    const now = session.state.roomId as string | null
    if (now) {
      const id = (calls.callIdOf(now) as string | undefined) || null
      if (!room) {
        inCall = true
        ai.setInCall(true)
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
      ai.setInCall(false)
      if (was.call) ended(was.room, was.call)
      else later()
    }
  }
  session.signal.subscribe(follow)
  follow()
  bus.on((message) => {
    if (message.type === 'calls' && typeof message.roomId === 'string') {
      catchUp(message.roomId, message.calls)
    } else if (message.type === 'room-erased' || message.type === 'room-left') {
      if (typeof message.roomId === 'string') forgetRoom(message.roomId)
    }
  })
  // Capy leaves the front: what runs stops (index.ts lets the model go), and goes on when it's back
  AppState.addEventListener('change', (state) => {
    if (state === 'active') later()
    else if (running) stopRunning()
  })
  onMe(() => {
    if (getMe()) return
    // logged out: nothing goes on for an identity that isn't here any more
    queue.length = 0
    if (running) stopRunning(false)
    states.clear()
    changed()
  })
}
