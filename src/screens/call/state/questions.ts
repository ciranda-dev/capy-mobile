import * as bus from '../../../worker/bus'
import { t } from '../../../i18n'
import { createSignal } from './store'
import { toast } from './toast'
import { callIdOf, onCall } from './calls'
import { textOf } from '../lib/safe'
import {
  cleanView,
  newOnes,
  questionText,
  type Question,
  type QuestionsView
} from '../lib/questions'

const REQUESTS = ['question-ask', 'question-vote', 'question-mark']
export const MAY_LAND = 'Nobody in the call took the question yet. It may still show up'

const views = new Map<string, QuestionsView>()
const watched = new Map<string, { roomId: string; count: number }>()
const seen = new Map<string, Set<string>>()
const asks = new Map<string, (error: string | null) => void>()
export const signal = createSignal('questions')
let live: string | null = null
let watching = false
let activity = false
let asked = 0

const send = (roomId: string, callId: string) => bus.send({ type: 'get-questions', roomId, callId })

let wired = false
export function init() {
  if (wired) return
  wired = true
  onCall((roomId) => {
    const callId = roomId === live ? callIdOf(live) : null
    if (callId && !seen.has(callId)) send(roomId, callId)
  })
  bus.on((message) => {
    if (message.type === 'questions') {
      const { roomId, callId } = message
      const current = roomId === live && callId === callIdOf(live)
      if (!current && !watched.has(callId)) return
      const view = cleanView(message)
      if (current) {
        const before = seen.get(callId)
        if (before && !watching && newOnes(view.questions, before).length) activity = true
        seen.set(callId, new Set([...(before || []), ...view.questions.map((one) => one.id)]))
      }
      views.set(callId, view)
      signal.changed()
    } else if (message.type === 'questions-changed') {
      const callId = message.roomId === live ? callIdOf(live) : null
      if (callId) send(message.roomId, callId)
      for (const [id, entry] of watched) {
        if (entry.roomId === message.roomId && id !== callId) send(entry.roomId, id)
      }
    } else if (message.type === 'question-asked') {
      asks.get(message.request)?.(null)
    } else if (message.type === 'error' && REQUESTS.includes(message.request)) {
      const said = t(textOf(message.message, 300)) || t('Couldn’t do that. Try again.')
      asks.get(message.ask)?.(said)
      toast(said)
    }
  })
}

export function follow(roomId: string | null) {
  if (live === roomId) return
  live = roomId
  activity = false
  seen.clear()
  for (const callId of views.keys()) if (!watched.has(callId)) views.delete(callId)
  signal.changed()
}

export function watch(roomId: string, callId: string) {
  const entry = watched.get(callId) || { roomId, count: 0 }
  entry.count++
  watched.set(callId, entry)
  send(roomId, callId)
  return () => {
    if (--entry.count > 0) return
    watched.delete(callId)
    if (!(roomId === live && callId === callIdOf(live))) views.delete(callId)
  }
}

export function setWatching(on: boolean) {
  watching = on
  if (on) activity = false
  signal.changed()
}

export function hasActivity() {
  return activity
}

export function viewOf(callId: string | null | undefined) {
  return callId ? views.get(callId) || null : null
}

export function ask(roomId: string, callId: string, text: string, anon: boolean) {
  const request = 'question-' + ++asked
  return new Promise<string | null>((resolve) => {
    const timer = setTimeout(() => {
      toast(t('Couldn’t do that. Try again.'))
      done(t('Couldn’t do that. Try again.'))
    }, 60000)
    const done = (error: string | null) => {
      clearTimeout(timer)
      asks.delete(request)
      resolve(error)
    }
    asks.set(request, done)
    bus.send({ type: 'question-ask', roomId, request, callId, text: questionText(text), anon })
  })
}

export function vote(roomId: string, callId: string, question: Question) {
  bus.send({ type: 'question-vote', roomId, callId, id: question.id, up: !question.voted })
}

export function mark(
  roomId: string,
  callId: string,
  id: string,
  change: { answered?: boolean; hidden?: boolean; pinned?: boolean }
) {
  bus.send({ type: 'question-mark', roomId, callId, id, ...change })
}
