// The pure side of the call's agenda (8.1, 11.15), the desktop's renderer/js/views/call/
// agenda-model.js line for line: what an item has left, when it runs over, who voted to move on
// and whether that is enough, and the state each move leads to. Every device in the call works
// these out from the same record and the same votes, so they all land on the same answer, and any
// of them may press a button: nobody runs the agenda.

export type AgendaItem = {
  id: string
  title: string
  minutes: number
  owner: string | null
  notes: string
  done: boolean
  spent: number
  bad?: boolean
}

export type Agenda = {
  items: AgendaItem[]
  current: number
  since: number
  by?: string | null
  at?: number
}

export type Vote = { item: string; since: number }

const MAX_ITEMS = 60
const MAX_ITEM_MINUTES = 24 * 60
const MAX_SPENT = 1e9
const finite = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback
const words = (value: unknown, max: number) =>
  typeof value === 'string' ? (value.length > max ? value.slice(0, max) : value) : ''

// The agenda a peer's app sent, in a shape the rest of this file and the tab can use whatever it
// put in it. null when it isn't an agenda at all. A valid agenda comes out the same
export function cleanAgenda(raw: any): Agenda | null {
  if (!raw || typeof raw !== 'object') return null
  const sent: any[] = Array.isArray(raw.items) ? raw.items.slice(0, MAX_ITEMS) : []
  const items: AgendaItem[] = sent.map((item) => {
    if (!item || typeof item !== 'object') {
      return {
        id: '',
        title: '',
        minutes: 0,
        owner: null,
        notes: '',
        done: false,
        spent: 0,
        bad: true
      }
    }
    return {
      id: typeof item.id === 'number' ? String(item.id) : words(item.id, 100),
      title: words(item.title, 300),
      minutes: Math.min(MAX_ITEM_MINUTES, Math.max(0, finite(item.minutes, 0))),
      owner: typeof item.owner === 'string' && item.owner ? item.owner.slice(0, 200) : null,
      notes: words(item.notes, 2000),
      done: item.done === true,
      spent: Math.min(MAX_SPENT, Math.max(0, finite(item.spent, 0)))
    }
  })
  const current = Number.isInteger(raw.current) ? raw.current : -1
  return {
    items,
    current: current >= 0 && current < items.length ? current : -1,
    since: finite(raw.since, 0),
    by: typeof raw.by === 'string' ? raw.by : null,
    at: finite(raw.at, 0)
  }
}

export type Timer = {
  item: AgendaItem
  elapsed: number
  planned: number
  left: number
  over: boolean
  overBy: number
}

// An agenda's current item and how long it ran, or null when none is on
export function timerOf(agenda: Agenda | null | undefined, now: number): Timer | null {
  if (!agenda || agenda.current < 0 || !agenda.items[agenda.current]) return null
  const item = agenda.items[agenda.current]
  const elapsed = item.spent + Math.max(0, now - agenda.since)
  const planned = item.minutes * 60000
  return {
    item,
    elapsed,
    planned,
    left: planned > 0 ? Math.max(0, planned - elapsed) : 0,
    over: planned > 0 && elapsed > planned,
    overBy: planned > 0 ? Math.max(0, elapsed - planned) : 0
  }
}

export type ItemTime = {
  kind: 'over' | 'left' | 'over-done' | 'spent' | 'plan' | 'none'
  ms: number
  planned?: number
}

// How an item reads in the list
export function itemTime(agenda: Agenda, index: number, now: number): ItemTime {
  const item = agenda.items[index]
  const running = index === agenda.current ? Math.max(0, now - agenda.since) : 0
  const spent = item.spent + running
  const planned = item.minutes * 60000
  if (index === agenda.current && planned > 0) {
    return spent > planned
      ? { kind: 'over', ms: spent - planned }
      : { kind: 'left', ms: planned - spent }
  }
  if (spent > 0) {
    return { kind: planned > 0 && spent > planned ? 'over-done' : 'spent', ms: spent, planned }
  }
  return planned > 0 ? { kind: 'plan', ms: planned } : { kind: 'none', ms: 0 }
}

export function started(agenda: Agenda | null) {
  return !!agenda && agenda.items.some((item) => item.done || item.spent > 0)
}

// The agenda is over: it was started and no item is on
export function ended(agenda: Agenda | null) {
  return !!agenda && agenda.current < 0 && started(agenda)
}

// The items nobody got to: not checked off, in the agenda's order
export function undiscussed(agenda: Agenda | null) {
  return agenda ? agenda.items.filter((item) => !item.done && !item.bad) : []
}

// The vote that counts now: for the item on and the stint of it that began at `since`
export function voteFor(agenda: Agenda | null | undefined): Vote | null {
  if (!agenda || agenda.current < 0 || !agenda.items[agenda.current]) return null
  return { item: agenda.items[agenda.current].id, since: agenda.since }
}

// The votes to move on, out of the people in the call. More than half of the people in the
// call have to vote; a vote for another item, or another stint of this one, counts for nothing
export function tallyOf(agenda: Agenda | null | undefined, people: any[]) {
  const vote = voteFor(agenda)
  const total = people.length
  const needed = Math.floor(total / 2) + 1
  if (!vote) return { voters: [] as string[], total, needed, reached: false }
  const voters = people
    .filter((person) => person?.moveOn?.item === vote.item && person.moveOn.since === vote.since)
    .map((person) => person.key as string)
  return { voters, total, needed, reached: total > 0 && voters.length >= needed }
}

export function nextUndone(agenda: Agenda, from: number) {
  for (let i = from + 1; i < agenda.items.length; i++) if (!agenda.items[i].done) return i
  for (let i = 0; i < from; i++) if (!agenda.items[i].done) return i
  return -1
}

const copy = ({ id, title, minutes, owner, notes, done, spent }: AgendaItem): AgendaItem => ({
  id,
  title,
  minutes,
  owner,
  notes,
  done,
  spent
})

// The state after moving to another item (or -1: none), the time on the one left kept
export function moved(agenda: Agenda, index: number, now: number): Agenda {
  const items = agenda.items.map(copy)
  if (agenda.current >= 0) items[agenda.current].spent += Math.max(0, now - agenda.since)
  return { items, current: index, since: index === -1 ? 0 : now }
}

// The state after an item is done: checked off, and the next one that isn't done goes on
export function completed(agenda: Agenda, index: number, now: number): Agenda {
  const items = agenda.items.map(copy)
  if (agenda.current >= 0) items[agenda.current].spent += Math.max(0, now - agenda.since)
  items[index].done = true
  const next = nextUndone({ ...agenda, items }, index)
  return { items, current: next, since: next === -1 ? 0 : now }
}

// The people in the call voted to move on from the item on: it is checked off and the next goes on
export function movedOn(agenda: Agenda, now: number) {
  return completed(agenda, agenda.current, now)
}

// The agenda is ended with items left: nothing is on, nothing is checked off
export function ending(agenda: Agenda, now: number) {
  return moved(agenda, -1, now)
}

// The state with an item added at the end (up to 30)
export function added(agenda: Agenda | null, item: AgendaItem): Agenda | null {
  const items = agenda ? agenda.items.map(copy) : []
  if (items.length >= 30) return null
  items.push(item)
  return { items, current: agenda ? agenda.current : -1, since: agenda ? agenda.since : 0 }
}

export function toggled(agenda: Agenda, index: number): Agenda {
  const items = agenda.items.map(copy)
  items[index].done = !items[index].done
  return { items, current: agenda.current, since: agenda.since }
}

// The agenda as the room keeps it, before it goes there (workers/lib/rules.js)
const ITEM_ID = /^[A-Za-z0-9_-]{1,40}$/
const IDENTITY = /^[0-9a-f]{64}$/
export function sendable(agenda: Agenda): Agenda {
  const ids = new Set<string>()
  const kept: AgendaItem[] = []
  let current = -1
  agenda.items.forEach((item, i) => {
    const title = typeof item?.title === 'string' ? item.title.slice(0, 120) : ''
    if (!item || item.bad || !title.trim() || !ITEM_ID.test(item.id) || ids.has(item.id)) return
    ids.add(item.id)
    if (i === agenda.current) current = kept.length
    kept.push({
      id: item.id,
      title,
      minutes: Math.min(240, Math.max(0, Math.round(finite(item.minutes, 0)))),
      owner: typeof item.owner === 'string' && IDENTITY.test(item.owner) ? item.owner : null,
      notes: typeof item.notes === 'string' ? item.notes.slice(0, 500) : '',
      done: item.done === true,
      spent: Math.min(6 * 3600000, Math.max(0, Math.round(finite(item.spent, 0))))
    })
  })
  if (agenda.current >= 0 && current === -1) {
    current = kept.findIndex((item) => !item.done)
  }
  const since = current === -1 ? 0 : Math.max(0, Math.round(finite(agenda.since, 0)))
  return { ...agenda, items: kept.slice(0, 30), current: current < 30 ? current : -1, since }
}

// A new item's id, as the desktop makes them
export function newItemId() {
  return Math.random().toString(36).slice(2, 10)
}
