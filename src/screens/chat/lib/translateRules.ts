export const KEPT = 200
export const WAITING = 20

type RoomLike = { secure?: unknown }
type MessageLike = {
  text?: unknown
  mine?: boolean
  files?: unknown
  pending?: boolean
  deleted?: boolean
  locked?: boolean
  refused?: unknown
  sticker?: unknown
  voice?: unknown
  clip?: unknown
  poll?: unknown
  proposal?: unknown
  meeting?: unknown
  left?: unknown
  joined?: unknown
  removed?: unknown
  renamed?: unknown
  pictured?: unknown
}

export function translatable(
  room: RoomLike,
  message: MessageLike | null | undefined,
  available: boolean
) {
  if (!available || !message || room.secure) return false
  if (message.pending || message.deleted || message.locked || message.refused) return false
  if (message.sticker || message.voice || message.clip) return false
  for (const field of ['poll', 'proposal', 'meeting'] as const) {
    if (message[field] !== undefined && message[field] !== null) return false
  }
  if (message.left || message.renamed !== undefined || message.pictured !== undefined) return false
  if (message.joined || message.removed) return false
  return typeof message.text === 'string' && message.text.trim() !== ''
}

export function targetOf(picked: unknown, app: string, ids: string[]) {
  if (typeof picked === 'string' && ids.includes(picked)) return picked
  const base = String(app || '')
    .toLowerCase()
    .split(/[-_]/)[0]
  return ids.includes(base) ? base : 'en'
}

export function pairOf(model: unknown) {
  const found = /^BERGAMOT_([A-Z]{2})_([A-Z]{2})$/.exec(typeof model === 'string' ? model : '')
  return found ? { from: found[1].toLowerCase(), to: found[2].toLowerCase() } : null
}

export function missingOf(
  models: unknown
): { side: 'from' | 'to'; code: string; model: string } | null {
  const list = Array.isArray(models) ? models : []
  for (const model of list) {
    const pair = pairOf(model)
    if (pair && pair.to === 'en' && pair.from !== 'en') {
      return { side: 'from', code: pair.from, model }
    }
  }
  for (const model of list) {
    const pair = pairOf(model)
    if (pair && pair.from === 'en' && pair.to !== 'en') return { side: 'to', code: pair.to, model }
  }
  return null
}

export type Outcome =
  | { state: 'done'; text: string; from: string; to: string }
  | { state: 'same'; from: string; to: string }
  | { state: 'empty' }
  | { state: 'language' }
  | { state: 'no-model'; models: string[] }
  | { state: 'error'; reason: string }

export function outcomeOf(answer: any, failure?: any): Outcome | null {
  if (failure) {
    if (failure.cancelled) return null
    if (failure.code === 'empty') return { state: 'empty' }
    if (failure.code === 'language') return { state: 'language' }
    if (failure.code === 'no-model') {
      const models = Array.isArray(failure.models)
        ? failure.models.filter((model: unknown) => typeof model === 'string').slice(0, 4)
        : []
      if (models.length > 0) return { state: 'no-model', models }
    }
    const reason = typeof failure.message === 'string' ? failure.message : String(failure ?? '')
    return { state: 'error', reason }
  }
  const from = typeof answer?.from === 'string' ? answer.from : ''
  const to = typeof answer?.to === 'string' ? answer.to : ''
  if (answer?.via === null) return { state: 'same', from, to }
  if (typeof answer?.text !== 'string' || answer.text === '') {
    return { state: 'error', reason: 'The AI stopped answering.' }
  }
  return { state: 'done', text: answer.text, from, to }
}

export type ModelRow =
  { model: string; side: 'to'; code: string } | { model: string; side: 'from'; code: string }

export function modelRows(targets: string[], languages: string[], need?: string | null) {
  const up = (code: string) => code.toUpperCase()
  const into = [...new Set(targets.filter((code) => code && code !== 'en'))]
  const rows: ModelRow[] = into.map((code) => ({
    model: 'BERGAMOT_EN_' + up(code),
    side: 'to',
    code
  }))
  const all = [...new Set(targets.filter(Boolean))]
  for (const code of languages) {
    if (code === 'en') continue
    if (all.length > 0 && all.every((target) => target === code)) continue
    rows.push({ model: 'BERGAMOT_' + up(code) + '_EN', side: 'from', code })
  }
  const pair = pairOf(need)
  if (need && pair && !rows.some((row) => row.model === need)) {
    rows.unshift(
      pair.from === 'en'
        ? { model: need, side: 'to', code: pair.to }
        : { model: need, side: 'from', code: pair.from }
    )
  }
  return rows
}
