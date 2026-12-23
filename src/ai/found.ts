import { useSyncExternalStore } from 'react'
import * as bus from '../worker/bus'
import * as settings from '../store/settings'
import { getMe } from '../store/me'
import { getRoom } from '../store/rooms'
import { t } from '../i18n'
import { detect } from './jobs'

const KEPT = 40
const STORE = 'aiFound'

export type Item = {
  id: string
  kind: 'decision' | 'task' | 'question'
  momentMs: number
  text?: string
  title?: string
  owner?: string | null
  due?: string | null
  day?: string | null
  question?: string
  quote?: string
  status?: 'added' | 'made' | 'kept' | 'present' | 'dismissed'
  pending?: 'decision' | 'task' | 'kept'
}

export type Found = {
  roomId: string
  decisions: Item[]
  tasks: Item[]
  questions: Item[] | null
  scanned: boolean
  scanning: boolean
  error: string
}

const states = new Map<string, Found>()
const jobs = new Map<string, { cancel: () => void }>()
const listeners = new Set<() => void>()
let rev = 0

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

export function useFound(callId: string) {
  useSyncExternalStore(subscribe, () => rev)
  return stateOf(callId)
}

export function enabled(kind: 'findings' | 'questions') {
  return settings.get(kind === 'findings' ? 'suggestFindings' : 'suggestQuestions') !== false
}

function fresh(): Found {
  return {
    roomId: '',
    decisions: [],
    tasks: [],
    questions: null,
    scanned: false,
    scanning: false,
    error: ''
  }
}

export function stateOf(callId: string): Found {
  let state = states.get(callId)
  if (!state) {
    state = restore(callId)
    states.set(callId, state)
  }
  return state
}

export type Entry = { key: string; name: string; startMs: number; text: string }

export function entriesOf(
  segments: { key: string; startMs: number; text?: string; name?: string | null }[],
  nameOf: (key: string) => string
): Entry[] {
  return (segments || [])
    .filter((segment) => segment.text)
    .sort((a, b) => a.startMs - b.startMs)
    .map((segment) => ({
      key: segment.key,
      name: segment.name || nameOf(segment.key),
      startMs: segment.startMs,
      text: segment.text as string
    }))
}

export function peopleOf(entries: Entry[], extra: string[] = []) {
  return [...new Set([...extra, ...entries.map((entry) => entry.name)].filter(Boolean))]
}

function norm(text: unknown) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

function hash(text: string) {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

function callDay(callId: string) {
  const ms = Number(String(callId).slice(0, 15))
  if (!Number.isFinite(ms) || ms <= 0) return ''
  const date = new Date(ms)
  const pad = (number: number) => String(number).padStart(2, '0')
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
}

function stamp(kind: Item['kind'], item: any, words: unknown): Item {
  return { ...item, id: kind + ':' + item.momentMs + ':' + hash(norm(words)), kind }
}

function knownOf(state: Found, { marks = [], tasks = [] }: { marks?: any[]; tasks?: any[] }) {
  return {
    decisions: [
      ...marks.filter((mark) => mark.kind === 'decision' && mark.text).map((mark) => mark.text),
      ...state.decisions.map((item) => item.text)
    ],
    tasks: [
      ...tasks.map((task) => task.title),
      ...marks.filter((mark) => mark.kind === 'task').map((mark) => mark.text),
      ...state.tasks.map((item) => item.title)
    ]
  }
}

function take(state: Found, result: any) {
  for (const item of result?.decisions || []) {
    const next = stamp('decision', item, item.text)
    if (!state.decisions.some((other) => other.id === next.id)) state.decisions.push(next)
  }
  for (const item of result?.tasks || []) {
    const next = stamp('task', item, item.title)
    if (!state.tasks.some((other) => other.id === next.id)) state.tasks.push(next)
  }
}

export type KindEvent = {
  kind: 'findings' | 'questions'
  phase: 'start' | 'progress' | 'done'
  counts: { done: number; total: number } | null
}

export async function scan(
  roomId: string,
  callId: string,
  {
    entries,
    people = [],
    marks = [],
    tasks = [],
    kinds = ['findings', 'questions'],
    onKind
  }: {
    entries: Entry[]
    people?: string[]
    marks?: any[]
    tasks?: any[]
    kinds?: ('findings' | 'questions')[]
    onKind?: (event: KindEvent) => void
  }
): Promise<boolean | 'cancelled'> {
  if (getRoom(roomId)?.secure) return false
  const state = stateOf(callId)
  if (state.scanning) return false
  state.roomId = roomId
  state.error = ''
  state.scanning = true
  changed()
  let outcome: 'cancelled' | null = null
  try {
    if (entries.length === 0) throw new Error('Nothing in this call was transcribed')
    for (const kind of kinds) {
      onKind?.({ kind, phase: 'start', counts: null })
      const job = detect(
        kind,
        { entries, people, known: knownOf(state, { marks, tasks }), day: callDay(callId) },
        { onProgress: (_, counts) => onKind?.({ kind, phase: 'progress', counts }) }
      )
      jobs.set(callId, job)
      const { result } = await job.promise
      if (kind === 'findings') take(state, result)
      else {
        const before = new Map((state.questions || []).map((item) => [item.id, item]))
        state.questions = (result?.questions || []).map((item: any) => {
          const next = stamp('question', item, item.question)
          const was = before.get(next.id)
          return was ? { ...next, status: was.status } : next
        })
      }
      onKind?.({ kind, phase: 'done', counts: null })
    }
    state.scanned = true
  } catch (err: any) {
    if (err?.cancelled) outcome = 'cancelled'
    else state.error = String(err?.message || 'Something went wrong. Try again.')
  } finally {
    jobs.delete(callId)
    state.scanning = false
    persist(callId)
    changed()
  }
  return outcome === 'cancelled' ? outcome : !state.error
}

export function cancelScan(callId: string) {
  jobs.get(callId)?.cancel()
}

export function countOf(callId: string) {
  const state = states.get(callId)
  const kept = (list: Item[] | null | undefined) =>
    (list || []).filter((item) => item.status !== 'dismissed').length
  return {
    decisions: kept(state?.decisions),
    tasks: kept(state?.tasks),
    questions: kept(state?.questions)
  }
}

export function suggestions(
  callId: string,
  { marks = [], tasks = [] }: { marks?: any[]; tasks?: any[] }
) {
  const state = stateOf(callId)
  const decided = new Set(
    marks.filter((mark) => mark.kind === 'decision').map((mark) => norm(mark.text))
  )
  const owned = new Set([
    ...tasks.map((task) => norm(task.title)),
    ...marks.filter((mark) => mark.kind === 'task').map((mark) => norm(mark.text))
  ])
  const seen = (list: Item[], known: Set<string>, words: (item: Item) => unknown) =>
    list
      .filter((item) => item.status !== 'dismissed')
      .map((item) =>
        item.status || !known.has(norm(words(item)))
          ? item
          : { ...item, status: 'present' as const }
      )
  return {
    decisions: seen(state.decisions, decided, (item) => item.text),
    tasks: seen(state.tasks, owned, (item) => item.title),
    questions: state.questions
      ? state.questions
          .filter((item) => item.status !== 'dismissed')
          .map((item) =>
            item.status || !owned.has(norm(item.question))
              ? item
              : { ...item, status: 'made' as const }
          )
      : null
  }
}

function ask(callId: string, item: Item, pending: Item['pending'], type: string, fields: object) {
  const state = stateOf(callId)
  const found = [...state.decisions, ...state.tasks, ...(state.questions || [])].find(
    (one) => one.id === item.id
  )
  if (found) found.pending = pending
  persist(callId)
  changed()
  bus.send({ type, ...fields })
}

export function addDecision(roomId: string, callId: string, item: Item) {
  ask(callId, item, 'decision', 'add-found-decision', {
    roomId,
    callId,
    text: item.text,
    momentMs: item.momentMs
  })
}

export function addTask(roomId: string, callId: string, item: Item) {
  ask(callId, item, 'task', 'add-found-task', {
    roomId,
    callId,
    title: item.title,
    owner: item.owner,
    due: item.due,
    day: item.day,
    momentMs: Math.max(1, item.momentMs)
  })
}

export function questionToTask(roomId: string, callId: string, item: Item) {
  ask(callId, item, 'task', 'add-found-task', {
    roomId,
    callId,
    title: item.question,
    momentMs: Math.max(1, item.momentMs)
  })
}

export function dismiss(callId: string, item: Item) {
  const state = stateOf(callId)
  for (const one of [...state.decisions, ...state.tasks, ...(state.questions || [])]) {
    if (one.id === item.id) one.status = 'dismissed'
  }
  persist(callId)
  changed()
}

const SETTLED = { decision: 'added', task: 'made', kept: 'kept' } as const
const ADDS: Record<string, Item['pending']> = {
  'add-found-decision': 'decision',
  'add-found-task': 'task',
  'keep-question': 'kept'
}

bus.on((message) => {
  if (message.type === 'found-added') {
    for (const [callId, state] of states) {
      if (state.roomId !== message.roomId) continue
      for (const item of [...state.decisions, ...state.tasks, ...(state.questions || [])]) {
        if (item.pending !== message.kind) continue
        item.status =
          message.existed === true && item.kind !== 'question'
            ? 'present'
            : SETTLED[message.kind as keyof typeof SETTLED]
        delete item.pending
      }
      persist(callId)
    }
    changed()
  } else if (message.type === 'error' && message.request in ADDS) {
    for (const [callId, state] of states) {
      if (state.roomId !== message.roomId) continue
      for (const item of [...state.decisions, ...state.tasks, ...(state.questions || [])]) {
        if (item.pending === ADDS[message.request]) delete item.pending
      }
      persist(callId)
    }
    changed()
  }
})

function all(): Record<string, Record<string, any>> {
  const value = settings.get(STORE)
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {}
}

function persist(callId: string) {
  const me = getMe()
  const state = states.get(callId)
  if (!me || !state || getRoom(state.roomId)?.secure) return
  const clean = (list: Item[]) => list.map(({ pending, ...item }) => item)
  const mine = { ...(all()[me.key] || {}) }
  delete mine[callId]
  mine[callId] = {
    roomId: state.roomId,
    decisions: clean(state.decisions),
    tasks: clean(state.tasks),
    questions: state.questions && clean(state.questions),
    scanned: state.scanned
  }
  const ids = Object.keys(mine)
  while (ids.length > KEPT) delete mine[ids.shift() as string]
  settings.set(STORE, { ...all(), [me.key]: mine }, { quiet: true })
}

function restore(callId: string): Found {
  const state = fresh()
  const me = getMe()
  const saved = me ? all()[me.key]?.[callId] : null
  if (saved && typeof saved === 'object') {
    state.roomId = String(saved.roomId || '')
    state.decisions = Array.isArray(saved.decisions) ? saved.decisions : []
    state.tasks = Array.isArray(saved.tasks) ? saved.tasks : []
    state.questions = Array.isArray(saved.questions) ? saved.questions : null
    state.scanned = !!saved.scanned
  }
  return state
}

export function forgetIdentity(key: string) {
  const rest = { ...all() }
  delete rest[key]
  settings.set(STORE, rest, { quiet: true })
  states.clear()
  changed()
}

export function forgetRoom(roomId: string) {
  for (const [callId, state] of states) if (state.roomId === roomId) states.delete(callId)
  changed()
}

export function errorText(state: Found) {
  return state.error ? t(state.error) : ''
}
