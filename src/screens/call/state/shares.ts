// What is shared in the call, as chips (the phone's M9·a; the desktop's 1.0.12 shelf): each
// person's screen, a presented PDF, the canvas while someone is on it. One of them is on the stage:
// the one you picked from its chip; else the one that was there (a new share lights its chip and
// never takes the stage from what you look at); else the first there is. A chip keeps a dot until
// what it shows has been on the stage once ("new, not yet looked at"). Minimize folds the stage's
// share back into its chip. Nothing here is sent: it is what this phone looks at.
import * as i18n from '../../../i18n'
import { deckNow, presenterOf } from './deck'
import { nameOf } from './calls'
import * as canvas from './canvas'
import type { Person } from '../parts/people'

export type Share = { key: string; kind: 'screen' | 'deck' | 'canvas'; label: string; by: string }

let shownKey: string | null = null // what the stage showed last (kept while it is there)
const seen = new Set<string>() // shares that have been on the stage once

// A person's screen share as a chip: 'screen:<their key>', or 'screen:device:<n>' for the screen
// your other device shares (15.16, item 5: it is yours, and it shows as anyone else's does)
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

// The share on the stage now: `pinned` is the person's pick ('screen:<key>', 'deck', 'canvas',
// 'grid' for none, 'person:<key>' for a face, 'device:<n>' for your other device's); null lets the
// stage keep what it shows
export function onStage(shares: Share[], pinned: string | null): Share | null {
  const keys = new Set(shares.map((share) => share.key))
  let key: string | null = null
  if (pinned === 'grid' || pinned?.startsWith('person:') || pinned?.startsWith('device:')) {
    key = null
  } else if (pinned && keys.has(pinned)) key = pinned
  else if (shownKey && keys.has(shownKey)) key = shownKey
  else {
    // the first there is: a PDF, a screen, or a canvas someone leads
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

// A share that stopped: it's new again the next time it starts
export function forget(keys: Set<string>) {
  for (const key of [...seen]) if (!keys.has(key)) seen.delete(key)
}

// "2nd", the desktop's ordinal: English suffixes in English only, "2º" in Portuguese and Spanish,
// the number alone in Arabic
export function ordinal(n: number) {
  const lang = i18n.lang
  if (lang === 'ar') return String(n)
  if (lang !== 'en') return n + 'º'
  const tens = n % 100
  const suffix = tens >= 11 && tens <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'
  return n + suffix
}
