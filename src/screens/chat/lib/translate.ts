// A message translated on this phone (1.0.21, the design's translate-message.md §10): Translate
// in its actions asks the AI worklet (src/ai translateMessage) for its text in the language picked
// here, one at a time, and the answer shows under the text, marked as made on this phone. It is
// kept in this app's memory only, by message, the newest KEPT of them, and never sent, stored in the
// room, indexed or written to the disk; nobody in the room learns of it. A message edited since
// (1.0.21's Edit) loses it: the text it was made of is gone. A secure room has none of it.
import * as ai from '../../../ai'
import * as bus from '../../../worker/bus'
import { lang } from '../../../i18n'
import * as settings from '../../../store/settings'
import { CAPTION_LANGUAGES } from '../../../ai/captions'
import { KEPT, WAITING, outcomeOf, targetOf, type Outcome } from './translateRules'
import { cell, keyed } from './live'

export type Translation = {
  base: string // the text it was asked for: a message whose text changed drops it
  to: string
  from: string // the language it was asked from ('' to let the worklet tell)
  folded: boolean // Show original: the translation folded to its foot
  outcome: Outcome | { state: 'working' }
}

// `${roomId}/${messageId}` → its translation
export const translations = keyed<Translation>()
const order: string[] = [] // the keys kept, oldest first

// A language list asked for from a message: Translate to… (`to`), or the language it's in when the
// worklet couldn't tell (`from`). The chat screen on top shows it (parts/TranslatePick.tsx)
export const picking = cell<{ roomId: string; messageId: string; side: 'to' | 'from' } | null>(null)

type Mention = { start: number; end: number }
type Job = { key: string; text: string; to: string; from: string; mentions: Mention[] }
const waiting: Job[] = []
let running: { key: string; cancel: () => void } | null = null

export const keyOf = (roomId: string, messageId: string) => roomId + '/' + messageId

const IDS = CAPTION_LANGUAGES.map((language) => language.id)

// The language messages go to: Settings → Notes & AI's Translate messages to (Translate to… sets
// it too), else the app's language
export function target() {
  return targetOf(settings.get('translateTo'), lang, IDS)
}

// The translation of a message, while it is still of its text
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

// Translates a message's text into `to` (the picked language by default), from `from` when the
// person said which it is in. A secure room is never asked: it has no AI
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
  // the oldest one still waiting gives its place, and says nothing any more
  while (waiting.length > WAITING) forget(waiting.shift()!.key)
  next()
}

// Hide translation: it goes, and a request for it stops
export function hide(roomId: string, messageId: string) {
  const key = keyOf(roomId, messageId)
  drop(key)
  forget(key)
}

// Show original / Show translation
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
      if (running !== mine) return // hidden, or asked again, meanwhile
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

// Everything of a room goes with it (left, erased), and everything with the identity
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
      // edited (1.0.21) or deleted: what was translated of its old text goes with that text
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

// The ranges of the people a message mentions, kept out of the translation
function mentionsOf(mentions: unknown): Mention[] {
  if (!Array.isArray(mentions)) return []
  return mentions.filter(
    (m): m is Mention =>
      !!m && typeof m === 'object' && Number.isInteger(m.start) && Number.isInteger(m.end)
  )
}
