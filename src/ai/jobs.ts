import * as client from './client'
import * as settings from '../store/settings'
import { loadBegan, loadEnded, hasModel, picked, remember, snapshot } from './state'
import {
  ask,
  cancel,
  deltas,
  hold,
  modelJobs,
  starting,
  newId,
  noModelError,
  onSimulator,
  progress,
  ready,
  release,
  simulatorError,
  unavailableError,
  type Counts
} from './worklet'
import type { Kind } from './models'

type Job<T> = { promise: Promise<T>; cancel: () => void }

function job<T = client.Frame>(
  prefix: string,
  kind: Kind,
  frame: client.Frame,
  {
    onProgress,
    onDelta,
    needs = true
  }: {
    onProgress?: (percentage: number, counts: Counts | null) => void
    onDelta?: (text: string) => void
    needs?: boolean
  } = {}
): Job<T> {
  const id = newId(prefix)
  const promise = (async () => {
    if (!client.built()) throw unavailableError()
    // counted from before it gets ready, so the picture reader doesn't load in the gap
    if (needs) starting.add(id)
    let held = false
    try {
      if (needs && !(await ready(kind))) throw noModelError()
      if (needs && (await onSimulator())) throw simulatorError()
      hold()
      held = true
      if (onProgress) progress.set(id, onProgress)
      if (onDelta) deltas.set(id, onDelta)
      if (needs) modelJobs.add(id)
      starting.delete(id)
      const model = picked(kind)?.id
      if (needs && model && !snapshot().kinds[kind].loaded) loadBegan(model)
      const answer = (await ask(id, { ...frame, id })) as T
      if (needs && model) remember(model, { ran: true })
      return answer
    } finally {
      starting.delete(id)
      if (needs && held) loadEnded()
      modelJobs.delete(id)
      progress.delete(id)
      deltas.delete(id)
      if (held) release()
    }
  })()
  return { promise, cancel: () => cancel(id) }
}

export function writeMinutes(
  transcript: { name: string; startMs: number; endMs?: number; text: string }[],
  people: string[],
  {
    agenda = [],
    space,
    callId,
    onProgress
  }: {
    agenda?: any[]
    space?: string
    callId?: string
    onProgress?: (percentage: number, counts: Counts | null) => void
  } = {}
) {
  const frame: client.Frame = {
    t: 'minutes',
    transcript,
    people,
    agenda,
    language: settings.get('speechLanguage')
  }
  if (space && callId) Object.assign(frame, { space, callId })
  return job<{ minutes: any; model: string; at: number }>('llm', 'llm', frame, { onProgress })
}

export async function myMinutes(space: string, callId: string) {
  const answer = await job<{ kept: any }>(
    'mine',
    'llm',
    { t: 'my-minutes', space, callId },
    { needs: false }
  ).promise
  return answer?.kept || null
}

export function detect(
  kind: 'findings' | 'questions',
  payload: Record<string, unknown>,
  { onProgress }: { onProgress?: (percentage: number, counts: Counts | null) => void } = {}
) {
  return job<{ result: any; model: string }>(
    'detect',
    'llm',
    { t: 'detect', kind, ...payload },
    { onProgress }
  )
}

export function chapters(
  space: string,
  callId: string,
  transcript: { name: string; startMs: number; text: string }[],
  {
    mode = '',
    onProgress
  }: { mode?: string; onProgress?: (percentage: number, counts: Counts | null) => void } = {}
) {
  return job<{ chapters: { startMs: number; title: string }[] | null; model: string; at: number }>(
    'chapters',
    'llm',
    { t: 'chapters', space, callId, transcript, mode, language: settings.get('speechLanguage') },
    { onProgress, needs: mode !== 'cached' }
  )
}

export function index(space: string, docs: unknown[]) {
  return job<{ added: number; removed: number; total: number }>('index', 'embed', {
    t: 'index',
    space,
    docs
  })
}

export function askMeetings(
  space: string,
  question: string,
  { onDelta, today }: { onDelta?: (text: string) => void; today?: string } = {}
): Job<{ text: string; citations: any[] }> {
  const id = newId('ask')
  const promise = (async () => {
    if (!client.built()) throw unavailableError()
    starting.add(id)
    let held = false
    try {
      if (!(await ready('embed')) || !hasModel('llm')) throw noModelError()
      if (await onSimulator()) throw simulatorError()
      hold()
      held = true
      if (onDelta) deltas.set(id, onDelta)
      modelJobs.add(id)
      starting.delete(id)
      const frame: client.Frame = { t: 'ask', id, space, question }
      if (today) frame.today = today
      const answer = (await ask(id, frame)) as any
      const model = picked('llm')?.id
      if (model) remember(model, { ran: true })
      return answer
    } finally {
      starting.delete(id)
      modelJobs.delete(id)
      deltas.delete(id)
      if (held) release()
    }
  })()
  return { promise, cancel: () => cancel(id) }
}

export function writeMissed(facts: unknown) {
  return job<{ summary: string; model: string }>('missed', 'llm', {
    t: 'missed',
    facts,
    language: settings.get('speechLanguage')
  })
}

export function draftFollowUp(facts: unknown) {
  return job<{ text: string; model: string }>('follow-up', 'llm', {
    t: 'follow-up',
    facts,
    language: settings.get('speechLanguage')
  })
}

export function prepareSummary(facts: unknown) {
  return job<{ summary: string; model: string }>('prepare', 'llm', {
    t: 'prepare',
    facts,
    language: settings.get('speechLanguage')
  })
}
