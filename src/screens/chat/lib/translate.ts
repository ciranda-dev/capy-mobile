import * as ai from '../../../ai'
import * as bus from '../../../worker/bus'
import { lang } from '../../../i18n'
import * as settings from '../../../store/settings'
import { CAPTION_LANGUAGES } from '../../../ai/captions'
import { KEPT, WAITING, outcomeOf, targetOf, type Outcome } from './translateRules'
import { cell, keyed } from './live'

export type Translation = {
  base: string
  to: string
  from: string
  folded: boolean
  outcome: Outcome | { state: 'working' }
}

export const translations = keyed<Translation>()
const order: string[] = []

export const picking = cell<{ roomId: string; messageId: string; side: 'to' | 'from' } | null>(null)

type Mention = { start: number; end: number }
type Job = { key: string; text: string; to: string; from: string; mentions: Mention[] }
const waiting: Job[] = []
let running: { key: string; cancel: () => void } | null = null

export const keyOf = (roomId: string, messageId: string) => roomId + '/' + messageId

const IDS = CAPTION_LANGUAGES.map((language) => language.id)

export function target() {
  return targetOf(settings.get('translateTo'), lang, IDS)
}

export function translationOf(roomId: string, message: { id: string; text?: unknown }) {
  const found = translations.get(keyOf(roomId, message.id))
  return found && found.base === message.text ? found : null
}

function keep(key: string, value: Translation) {
  const at = order.indexOf(key)
  if (at !== -1) order.splice(at, 1)
  order.push(key)
  translations.set(key, value)
  while (order.length > KEPT) {
    const oldest = order.shift()!
    const at = waiting.findIndex((job) => job.key === oldest)
    if (at !== -1) waiting.splice(at, 1)
    translations.delete(oldest)
  }
}

function forget(key: string) {
  const at = order.indexOf(key)
  if (at !== -1) order.splice(at, 1)
  translations.delete(key)
}

export function translate(
  room: { id: string; secure?: unknown },
  message: { id: string; text?: unknown; mentions?: unknown },
  { to = target(), from = '' }: { to?: string; from?: string } = {}
) {
  if (room.secure || typeof message.text !== 'string' || !message.text.trim()) return
  const key = keyOf(room.id, message.id)
  drop(key)
  keep(key, { base: message.text, to, from, folded: false, outcome: { state: 'working' } })
  waiting.push({ key, text: message.text, to, from, mentions: mentionsOf(message.mentions) })
  while (waiting.length > WAITING) forget(waiting.shift()!.key)
  next()
}

export function hide(roomId: string, messageId: string) {
  const key = keyOf(roomId, messageId)
  drop(key)
  forget(key)
}

export function fold(roomId: string, messageId: string, folded: boolean) {
  const key = keyOf(roomId, messageId)
  const found = translations.get(key)
  if (found) translations.set(key, { ...found, folded })
}

function drop(key: string) {
  const at = waiting.findIndex((job) => job.key === key)
  if (at !== -1) waiting.splice(at, 1)
  if (running?.key === key) {
    running.cancel()
    running = null
    next()
  }
}

function next() {
  if (running || waiting.length === 0) return
  const job = waiting.shift()!
  const asked = ai.translateMessage(job.text, {
    to: job.to,
    from: job.from,
    secure: false,
    mentions: job.mentions
  })
  const mine = { key: job.key, cancel: asked.cancel }
  running = mine
  asked.promise
    .then(
      (answer) => outcomeOf(answer),
      (err) => outcomeOf(null, err)
    )
    .then((outcome) => {
      if (running !== mine) return
      const found = translations.get(job.key)
      if (!found || found.base !== job.text) return
      if (outcome) keep(job.key, { ...found, outcome })
      else forget(job.key)
    })
    .finally(() => {
      if (running === mine) running = null
      next()
    })
}

function forgetRoom(roomId: string) {
  for (const key of [...order]) {
    if (key.startsWith(roomId + '/')) hide(roomId, key.slice(roomId.length + 1))
  }
}

function forgetAll() {
  waiting.length = 0
  running?.cancel()
  running = null
  for (const key of [...order]) forget(key)
  picking.set(null)
}

let wired = false
export function wire() {
  if (wired) return
  wired = true
  bus.on((message) => {
    if (message.type === 'identity' && message.state !== 'ready') forgetAll()
    else if (message.type === 'messages-changed' && typeof message.roomId === 'string') {
      for (const item of Array.isArray(message.messages) ? message.messages : []) {
        if (!item || typeof item.id !== 'string') continue
        const found = translations.get(keyOf(message.roomId, item.id))
        if (found && (item.deleted || item.text !== found.base)) hide(message.roomId, item.id)
      }
    } else if (
      (message.type === 'room-left' || message.type === 'room-erased') &&
      typeof message.roomId === 'string'
    ) {
      forgetRoom(message.roomId)
    }
  })
}

function mentionsOf(mentions: unknown): Mention[] {
  if (!Array.isArray(mentions)) return []
  return mentions.filter(
    (m): m is Mention =>
      !!m && typeof m === 'object' && Number.isInteger(m.start) && Number.isInteger(m.end)
  )
}
