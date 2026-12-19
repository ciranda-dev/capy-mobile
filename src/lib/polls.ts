import { COUNT, TEXT, fits, measure } from 'capy-worker/lib/limits'

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const KEY = /^[0-9a-f]{64}$/

export type Poll = { question: string; options: string[]; multiple: boolean; closesAt: number }

export type PollState = {
  counts: number[]
  voters: string[][]
  voted: number
  missing: number
  everyone: boolean
  mine: number[] | null
  closed: null | { by: string; at: number; counted: number; yours: boolean | null }
  mayClose: boolean
  mayVote: boolean
}

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const countOf = (value: unknown) => (isCount(value) ? value : 0)
const keysOf = (value: unknown) =>
  (Array.isArray(value) ? value : []).filter(
    (key): key is string => typeof key === 'string' && KEY.test(key)
  )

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
    mayVote: !closed && raw.mayVote !== false
  }
}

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

export function oneLine(text: string) {
  return text.replace(/[\r\n\t\u2028\u2029]+/g, ' ')
}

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

export function mayAddOption(draft: Draft) {
  return draft.options.length < COUNT.roomPollOptionsMax
}

export function mayRemoveOption(index: number) {
  return index >= COUNT.roomPollOptionsMin
}

export function closesAtOf(closes: CloseId, now: number) {
  const ms = CLOSES.find((choice) => choice.id === closes)?.ms ?? 0
  return ms > 0 ? now + ms : 0
}

export function pollFromDraft(draft: Draft, now: number) {
  return {
    question: draft.question.trim(),
    options: draft.options.map((option) => option.trim()).filter(Boolean),
    multiple: draft.multiple,
    closesAt: closesAtOf(draft.closes, now)
  }
}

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

export function eyebrowOf(state: PollState | null) {
  const count = state ? state.voted : 0
  const closed = !!state?.closed
  return { closed, count }
}

export function closeCase(poll: Poll, state: PollState | null, now: number) {
  if (state?.closed) return 'closed' as const
  if (!poll.closesAt) return 'open' as const
  return poll.closesAt > now ? ('closes' as const) : ('past' as const)
}

export type Closable = {
  id: string
  mine: boolean
  closesAt: number
  open: boolean
  mayClose: boolean
}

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

export function nextDue(polls: Closable[], now: number) {
  let next: number | null = null
  for (const poll of polls) {
    if (!poll.mine || !poll.open || !poll.mayClose || poll.closesAt <= now) continue
    if (next === null || poll.closesAt < next) next = poll.closesAt
  }
  return next
}

export function pollText(poll: Poll, state: PollState | null) {
  const counts = state ? state.counts : []
  return [
    poll.question,
    ...poll.options.map((option, i) => `- ${option} (${counts[i] ?? 0})`)
  ].join('\n')
}
