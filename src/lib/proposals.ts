// Find a time (desktop 1.0.21, the phone's 0.0.11; capy-worker's votes.js, the worker's
// `proposals`): a meeting proposed at 2 to 8 times in its own time zone, each member answering
// every time Yes, If needed or No, and its organizer alone picking one, which makes the meeting.
// What the schedule form and a proposal's card decide from what the worker says: the times a form
// may propose, the answers a tap makes, the order the Pick sheet offers the times in, and what a
// card is now. A proposal is not a meeting: it never enters the calendar, reminds or rings, and no
// calendar is read anywhere. The worker and every device's apply check it all again. No React
// Native here (the unit tests run it under Node): instants are worked out by the screens, which have
// the time zones, and passed in.
import { COUNT } from 'capy-worker/lib/limits'

const KEY = /^[0-9a-f]{64}$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

// The answers as the worker names them, by level: 0 no, 1 if needed, 2 yes
export const LEVELS = ['no', 'if-needed', 'yes'] as const
export type Level = 0 | 1 | 2

export type Slot = { date: string; time: string }

export type Answers = {
  counts: number[][] // per slot: [no, if needed, yes]
  voters: string[][][] // per slot, per level, who (answers are named)
  voted: number
  missing: number
  everyone: boolean
  mine: number[] | null // your level for each slot
  closed: null | { by: string; at: number; counted: number; yours: boolean | null }
}

export type Proposal = {
  id: string
  organizer: string
  at: number
  title: string
  description: string
  tz: string
  minutes: number
  agenda: any[]
  template: string
  slots: Slot[]
  answers: Answers
  picked: number | null
  mayPick: boolean
  mayCancel: boolean
}

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const countOf = (value: unknown) => (isCount(value) ? value : 0)
const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : '')
const keysOf = (value: unknown) =>
  (Array.isArray(value) ? value : []).filter(
    (key): key is string => typeof key === 'string' && KEY.test(key)
  )

function slotOf(raw: any): Slot | null {
  if (!raw || typeof raw !== 'object') return null
  return DATE.test(raw.date) && TIME.test(raw.time) ? { date: raw.date, time: raw.time } : null
}

// One proposal from the worker, read as the types it should be, or null
export function proposalOf(raw: any): Proposal | null {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || raw.id.length > 64) {
    return null
  }
  if (typeof raw.organizer !== 'string' || !KEY.test(raw.organizer)) return null
  const slots = (Array.isArray(raw.slots) ? raw.slots : []).map(slotOf)
  if (slots.length < COUNT.proposalSlotsMin || slots.length > COUNT.proposalSlotsMax) return null
  if (slots.some((slot: Slot | null) => slot === null)) return null
  const answers = raw.answers && typeof raw.answers === 'object' ? raw.answers : {}
  const counts = Array.isArray(answers.counts) ? answers.counts : []
  const voters = Array.isArray(answers.voters) ? answers.voters : []
  const mine =
    Array.isArray(answers.mine) &&
    answers.mine.length === slots.length &&
    answers.mine.every((level: unknown) => isCount(level) && level < LEVELS.length)
      ? [...answers.mine]
      : null
  const closed =
    answers.closed && typeof answers.closed === 'object'
      ? {
          by: typeof answers.closed.by === 'string' ? answers.closed.by : '',
          at: countOf(answers.closed.at),
          counted: countOf(answers.closed.counted),
          yours: typeof answers.closed.yours === 'boolean' ? answers.closed.yours : null
        }
      : null
  const picked = isCount(raw.picked) && raw.picked < slots.length ? raw.picked : null
  return {
    id: raw.id,
    organizer: raw.organizer,
    at: countOf(raw.at),
    title: text(raw.title, 300),
    description: text(raw.description, 4000),
    tz: text(raw.tz, 100),
    minutes: countOf(raw.minutes),
    agenda: Array.isArray(raw.agenda) ? raw.agenda.slice(0, 100) : [],
    template: text(raw.template, 40),
    slots: slots as Slot[],
    answers: {
      counts: slots.map((_: Slot, i: number) =>
        LEVELS.map((_level, level) => countOf(Array.isArray(counts[i]) ? counts[i][level] : 0))
      ),
      voters: slots.map((_: Slot, i: number) =>
        LEVELS.map((_level, level) => keysOf(Array.isArray(voters[i]) ? voters[i][level] : []))
      ),
      voted: countOf(answers.voted),
      missing: closed ? 0 : countOf(answers.missing),
      everyone: !closed && answers.everyone === true,
      mine,
      closed
    },
    picked,
    mayPick: !closed && picked === null && raw.mayPick === true,
    mayCancel: !closed && picked === null && raw.mayCancel === true
  }
}

// ---- The schedule form's times

// YYYY-MM-DD `days` on, by the calendar (no clock, no zone)
export function plusDays(date: string, days: number) {
  const [y, m, d] = date.split('-').map(Number)
  const next = new Date(Date.UTC(y, m - 1, d + days))
  const pad = (n: number) => String(n).padStart(2, '0')
  return next.getUTCFullYear() + '-' + pad(next.getUTCMonth() + 1) + '-' + pad(next.getUTCDate())
}

// A new row: the time before it a day on, at the same time
export function nextSlot(previous: Slot): Slot {
  return { date: plusDays(previous.date, 1), time: previous.time }
}

export function mayAddSlot(slots: Slot[]) {
  return slots.length < COUNT.proposalSlotsMax
}

// The rows from the third on can be removed
export function mayRemoveSlot(index: number) {
  return index >= COUNT.proposalSlotsMin
}

// What the form says of its times, each slot's instant worked out in the meeting's zone: which
// repeat an earlier one (`same`), which have passed (`past`), and whether they can be proposed
export function slotIssues(slots: Slot[], instants: number[], now: number) {
  const seen = new Set<number>()
  const same: number[] = []
  const past: number[] = []
  slots.forEach((_, i) => {
    const at = instants[i]
    if (!Number.isFinite(at)) return
    if (seen.has(at)) same.push(i)
    else seen.add(at)
    if (at <= now) past.push(i)
  })
  const ready =
    slots.length >= COUNT.proposalSlotsMin &&
    slots.length <= COUNT.proposalSlotsMax &&
    instants.every((at) => Number.isFinite(at)) &&
    same.length === 0 &&
    past.length === 0
  return { same, past, ready }
}

// ---- The card

export type CardCase = 'open' | 'picked' | 'cancelled' | 'expired'

// What the proposal is now: open, picked (a time made the meeting), called off, or every time
// passed with none picked (nothing is written by itself then)
export function caseOf(proposal: Proposal, instants: number[], now: number): CardCase {
  if (proposal.picked !== null) return 'picked'
  if (proposal.answers.closed) return 'cancelled'
  if (instants.length > 0 && instants.every((at) => Number.isFinite(at) && at <= now)) {
    return 'expired'
  }
  return 'open'
}

// One time's answers: { yes, ifNeeded, no }
export function tallyOf(proposal: Proposal, slot: number) {
  const [no = 0, ifNeeded = 0, yes = 0] = proposal.answers.counts[slot] || []
  return { yes, ifNeeded, no }
}

// The parts of a time's tally line, the zero ones left out: [['{yes} yes', 3], …]; none: nobody yet
export function tallyParts(proposal: Proposal, slot: number) {
  const { yes, ifNeeded, no } = tallyOf(proposal, slot)
  const parts: [string, number][] = []
  if (yes) parts.push(['{count} yes', yes])
  if (ifNeeded) parts.push(['{count} if needed', ifNeeded])
  if (no) parts.push(['{count} no', no])
  return parts
}

// Who answered a time, Yes first, then If needed, then No: [[key, level], …]
export function answerersOf(proposal: Proposal, slot: number) {
  const voters = proposal.answers.voters[slot] || []
  const out: [string, Level][] = []
  for (const level of [2, 1, 0] as Level[]) {
    for (const key of voters[level] || []) out.push([key, level])
  }
  return out
}

// The Pick sheet's order: the most Yes, then the most If needed (Yes counts twice), ties by the
// earlier time. A convenience: the organizer picks any time that hasn't passed
export function pickOrder(proposal: Proposal, instants: number[]) {
  const score = (slot: number) => {
    const { yes, ifNeeded } = tallyOf(proposal, slot)
    return yes * 2 + ifNeeded
  }
  return proposal.slots
    .map((_, slot) => slot)
    .sort((a, b) => score(b) - score(a) || (instants[a] ?? 0) - (instants[b] ?? 0) || a - b)
}

// Your marks on each time: what you sent, or this phone's draft (a level per time, null where you
// haven't marked one yet). The worker takes a level for every time at once, so marks wait here, on
// this phone only, until each time that hasn't passed has one
export function marksOf(mine: number[] | null, draft: (number | null)[] | null, count: number) {
  if (draft && draft.length === count) return draft
  if (mine && mine.length === count) return mine.map((level) => level as number | null)
  return new Array<number | null>(count).fill(null)
}

export function withMark(marks: (number | null)[], slot: number, level: Level) {
  return marks.map((mark, i) => (i === slot ? level : mark))
}

// What goes to the worker once every time that hasn't passed has a mark: a passed time you didn't
// mark is a No (it can't work any more). Null while one still has none
export function answersToSend(marks: (number | null)[], passed: boolean[]) {
  if (marks.some((mark, i) => mark === null && !passed[i])) return null
  return marks.map((mark) => LEVELS[mark === null ? 0 : (mark as Level)])
}

// How many of the times that haven't passed are marked, of how many
export function markedCount(marks: (number | null)[], passed: boolean[]) {
  let marked = 0
  let open = 0
  marks.forEach((mark, i) => {
    if (passed[i]) return
    open++
    if (mark !== null) marked++
  })
  return { marked, open }
}

// The people the foot counts: who answered, of everyone who may answer as far as this device knows
export function answeredOf(proposal: Proposal) {
  const { voted, missing } = proposal.answers
  return { answered: voted, total: voted + missing }
}
