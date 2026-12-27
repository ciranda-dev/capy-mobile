import * as i18n from '../../../i18n'
import { deckNow, presenterOf } from './deck'
import { nameOf } from './calls'
import * as canvas from './canvas'
import type { Person } from '../parts/people'

export type Share = { key: string; kind: 'screen' | 'deck' | 'canvas'; label: string; by: string }

let shownKey: string | null = null
const seen = new Set<string>()

export function screenKeyOf(person: { key: string; device?: number | null }) {
  return 'screen:' + (person.device ? 'device:' + person.device : person.key)
}

export function sharesOf(roomId: string, people: Person[]): Share[] {
  const out: Share[] = []
  for (const person of people) {
    if (!person.screen || person.me) continue
    out.push({
      key: screenKeyOf(person),
      kind: 'screen',
      by: person.key,
      label: i18n.t('Screen · {name}', {
        name: person.device ? i18n.t('You (other device)') : nameOf(roomId, person.key)
      })
    })
  }
  const deck = deckNow()
  if (deck) {
    out.push({
      key: 'deck',
      kind: 'deck',
      by: deck.view.by,
      label: i18n.t('PDF · {name}', { name: presenterOf(roomId, deck.view.by, deck.view.mine) })
    })
  }
  const on = canvas.onIt()
  const lead = canvas.leader()
  if (on.length > 0 || lead) {
    const first = lead?.key ?? on[0]
    const more = new Set([...on, first]).size - 1
    out.push({
      key: 'canvas',
      kind: 'canvas',
      by: first,
      label:
        more > 0
          ? i18n.t('Canvas · {name} +{count}', { name: nameOf(roomId, first), count: more })
          : i18n.t('Canvas · {name}', { name: nameOf(roomId, first) })
    })
  }
  return out
}

export function onStage(shares: Share[], pinned: string | null): Share | null {
  const keys = new Set(shares.map((share) => share.key))
  let key: string | null = null
  if (pinned === 'grid' || pinned?.startsWith('person:') || pinned?.startsWith('device:')) {
    key = null
  } else if (pinned && keys.has(pinned)) key = pinned
  else if (shownKey && keys.has(shownKey)) key = shownKey
  else {
    const first =
      shares.find((share) => share.kind === 'deck') ||
      shares.find((share) => share.kind === 'screen') ||
      (canvas.leader() ? shares.find((share) => share.kind === 'canvas') : undefined)
    key = first?.key ?? null
  }
  shownKey = key
  if (key) seen.add(key)
  return shares.find((share) => share.key === key) ?? null
}

export function isNew(share: Share) {
  return !seen.has(share.key)
}

export function forget(keys: Set<string>) {
  for (const key of [...seen]) if (!keys.has(key)) seen.delete(key)
}

export function ordinal(n: number) {
  const lang = i18n.lang
  if (['pt-BR', 'es', 'it'].includes(lang)) return n + 'º'
  if (lang !== 'en') return String(n)
  const tens = n % 100
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'
  return n + suffix
}
