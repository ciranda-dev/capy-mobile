// Polls in the room (desktop 1.0.21, the phone's 0.0.11; capy-worker's votes.js, the worker's
// `room-polls`): what the poll screen and a poll's card decide from what the worker says. A draft
// that fits the worker's limits, the vote a tap makes, how a card reads a poll's state, and the
// closes this phone writes by itself: a poll's close time closes nothing on any clock, so the
// author's app writes the close (listing the votes it has) the first time it is open after that
// time, and the room's owner and admins can close it whenever they like. The worker and every
// device's apply check all of it again. Votes are open and named: everyone in the room, now and
// later, sees who voted for what. No React Native here, so the unit tests run it under Node; the
// words are the English keys the screens put through t().
import { COUNT, TEXT, fits, measure } from 'capy-worker/lib/limits'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const KEY = /^[0-9a-f]{64}$/

// A poll as its message says it (the box's question and options, its signed info's kind and close
// time): absent while the message is locked or deleted
export type Poll = { question: string; options: string[]; multiple: boolean; closesAt: number }

// What the worker says of one poll ('room-polls': votes.ballotView with mayClose)
export type PollState = {
  counts: number[] // votes per option, people not answers
  voters: string[][] // who voted for each option (votes are named)
  voted: number // people whose vote counts here
  missing: number // who may vote and has no vote here, as far as this device knows
  everyone: boolean // every person who may vote has voted
  mine: number[] | null // your newest vote's choices
  closed: null | { by: string; at: number; counted: number; yours: boolean | null }
  mayClose: boolean // you may close it now (its author, the owner or an admin, while open)
  mayVote: boolean // you may vote now: open, and in the room when it was posted (1.0.21)
}

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const countOf = (value: unknown) => (isCount(value) ? value : 0)
const keysOf = (value: unknown) =>
  (Array.isArray(value) ? value : []).filter(
    (key): key is string => typeof key === 'string' && KEY.test(key)
  )

// A poll's message, read as the types it should be, or null (an older app's message, a locked one,
// one whose box doesn't hold what its info says)
export function pollOf(message: any): Poll | null {
  if (!message || message.deleted || message.locked) return null
  const poll = message.poll
  if (!poll || typeof poll !== 'object' || Array.isArray(poll)) return null
  const { question, options, multiple, closesAt } = poll
  if (typeof question !== 'string' || !Array.isArray(options)) return null
  if (options.length < COUNT.roomPollOptionsMin || options.length > COUNT.roomPollOptionsMax) {
    return null
  }
  if (!options.every((option) => typeof option === 'string')) return null
  return {
    question,
    options: [...options],
    multiple: multiple === true,
    closesAt: isCount(closesAt) ? closesAt : 0
  }
}

// One poll's state from the worker, for a poll of `options` options, or null when it isn't one
export function pollStateOf(raw: any, options: number): PollState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const counts = Array.isArray(raw.counts) ? raw.counts : []
  const voters = Array.isArray(raw.voters) ? raw.voters : []
  const mine = Array.isArray(raw.mine)
    ? raw.mine.filter((choice: unknown) => isCount(choice) && choice < options)
    : null
  const closed =
    raw.closed && typeof raw.closed === 'object'
      ? {
          by: typeof raw.closed.by === 'string' && KEY.test(raw.closed.by) ? raw.closed.by : '',
          at: countOf(raw.closed.at),
          counted: countOf(raw.closed.counted),
          yours: typeof raw.closed.yours === 'boolean' ? raw.closed.yours : null
        }
      : null
  return {
    counts: Array.from({ length: options }, (_, i) => countOf(counts[i])),
    voters: Array.from({ length: options }, (_, i) => keysOf(voters[i])),
    voted: countOf(raw.voted),
    missing: closed ? 0 : countOf(raw.missing),
    everyone: !closed && raw.everyone === true,
    mine: mine && mine.length > 0 ? mine : null,
    closed,
    mayClose: !closed && raw.mayClose === true,
    // an older worker says nothing: vote as before, and its refusal says why
    mayVote: !closed && raw.mayVote !== false
  }
}

// ---- The poll screen

// The six close times the screen offers (no custom date in v1), worked out from this phone's clock
// when the poll is sent. "When I close it" is none
export const CLOSES = [
  { id: 'never', label: 'When I close it', ms: 0 },
  { id: '1h', label: 'In 1 hour', ms: HOUR },
  { id: '4h', label: 'In 4 hours', ms: 4 * HOUR },
  { id: '24h', label: 'In 24 hours', ms: DAY },
  { id: '3d', label: 'In 3 days', ms: 3 * DAY },
  { id: '7d', label: 'In a week', ms: 7 * DAY }
] as const

export type CloseId = (typeof CLOSES)[number]['id']

export type Draft = { question: string; options: string[]; multiple: boolean; closes: CloseId }

export function newDraft(): Draft {
  return { question: '', options: ['', ''], multiple: false, closes: 'never' }
}

// A one-line field never takes a line break: a paste with some reads as one line
export function oneLine(text: string) {
  return text.replace(/[\r\n\t\u2028\u2029]+/g, ' ')
}

// What the screen says of a draft: whether the question is over its limit, which options are
// (`over`) and which repeat an earlier one (`same`: trimmed, case folded), and whether it can be
// sent (a question and at least two different options that fit; empty rows are left out)
export function draftIssues(draft: Draft) {
  const questionOver = measure(draft.question, TEXT.roomPollQuestion).over > 0
  const over = draft.options.map((option) => measure(option, TEXT.roomPollOption).over > 0)
  const seen = new Set<string>()
  const same: number[] = []
  draft.options.forEach((option, i) => {
    const folded = option.trim().toLowerCase()
    if (!folded) return
    if (seen.has(folded)) same.push(i)
    else seen.add(folded)
  })
  const filled = draft.options.filter((option) => option.trim())
  const ready =
    fits(draft.question, TEXT.roomPollQuestion) &&
    filled.length >= COUNT.roomPollOptionsMin &&
    filled.length <= COUNT.roomPollOptionsMax &&
    filled.every((option) => fits(option, TEXT.roomPollOption)) &&
    same.length === 0
  return { questionOver, over, same, filled: filled.length, ready }
}

// Whether another option row may be added
export function mayAddOption(draft: Draft) {
  return draft.options.length < COUNT.roomPollOptionsMax
}

// The rows from the third on can be removed; the first two only emptied
export function mayRemoveOption(index: number) {
  return index >= COUNT.roomPollOptionsMin
}

export function closesAtOf(closes: CloseId, now: number) {
  const ms = CLOSES.find((choice) => choice.id === closes)?.ms ?? 0
  return ms > 0 ? now + ms : 0
}

// The poll as the worker takes it (`add-room-poll`): the question and the options filled in,
// trimmed, empty rows left out
export function pollFromDraft(draft: Draft, now: number) {
  return {
    question: draft.question.trim(),
    options: draft.options.map((option) => option.trim()).filter(Boolean),
    multiple: draft.multiple,
    closesAt: closesAtOf(draft.closes, now)
  }
}

// ---- The card

// The vote a tap on option `index` makes: on a one-answer poll it moves your vote there (your own
// answer again takes it back: none); on a several-answers one it adds or drops that option (none
// left takes your vote back)
export function nextChoices(multiple: boolean, mine: number[] | null, index: number) {
  const now = mine || []
  if (!multiple) return now.length === 1 && now[0] === index ? [] : [index]
  return now.includes(index)
    ? now.filter((choice) => choice !== index)
    : [...now, index].sort((a, b) => a - b)
}

export function sameChoices(a: number[] | null, b: number[] | null) {
  const x = [...(a || [])].sort((p, q) => p - q)
  const y = [...(b || [])].sort((p, q) => p - q)
  return x.length === y.length && x.every((choice, i) => choice === y[i])
}

// What a card shows of the counts: each option's share of the people who voted (several answers
// can add up past 100 %), its bar against the option with the most votes, and once closed the
// options with the most votes (none when nobody voted)
export function barsOf(state: PollState | null, options: number) {
  const counts = state ? state.counts : new Array(options).fill(0)
  const voted = state ? state.voted : 0
  const most = Math.max(0, ...counts)
  return counts.map((count, i) => ({
    count,
    percent: voted > 0 ? Math.round((count / voted) * 100) : 0,
    width: most > 0 ? count / most : 0,
    top: !!state?.closed && most > 0 && count === most,
    mine: !!state?.mine?.includes(i)
  }))
}

// The eyebrow's case (its words are the card's): POLL · 3 voted · open, and so on
export function eyebrowOf(state: PollState | null) {
  const count = state ? state.voted : 0
  const closed = !!state?.closed
  return { closed, count }
}

// What the card's foot says of the close, as a case its words follow:
//   'closed'  closed by someone (state.closed)
//   'open'    open until whoever may close it does (no close time)
//   'closes'  a close time ahead: the author's Capy closes it the first time it's open after it
//   'past'    the close time passed and no close reached this phone yet
export function closeCase(poll: Poll, state: PollState | null, now: number) {
  if (state?.closed) return 'closed' as const
  if (!poll.closesAt) return 'open' as const
  return poll.closesAt > now ? ('closes' as const) : ('past' as const)
}

// ---- The closes this phone writes by itself

export type Closable = {
  id: string
  mine: boolean // its author is the person on this phone
  closesAt: number
  open: boolean
  mayClose: boolean
}

// The polls of yours whose close time passed while they're still open: this phone writes their close
// (once each; `done` holds the ones it already wrote this run)
export function dueCloses(polls: Closable[], now: number, done: Set<string>) {
  return polls
    .filter(
      (poll) =>
        poll.mine &&
        poll.open &&
        poll.mayClose &&
        poll.closesAt > 0 &&
        poll.closesAt <= now &&
        !done.has(poll.id)
    )
    .map((poll) => poll.id)
}

// The next close time of a poll of yours still open, to look again then (null: none ahead)
export function nextDue(polls: Closable[], now: number) {
  let next: number | null = null
  for (const poll of polls) {
    if (!poll.mine || !poll.open || !poll.mayClose || poll.closesAt <= now) continue
    if (next === null || poll.closesAt < next) next = poll.closesAt
  }
  return next
}

// ---- Copy text

// A poll as text, for Copy text: the question, then each option with its count
export function pollText(poll: Poll, state: PollState | null) {
  const counts = state ? state.counts : []
  return [
    poll.question,
    ...poll.options.map((option, i) => `- ${option} (${counts[i] ?? 0})`)
  ].join('\n')
}
