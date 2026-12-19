// The call's polls (11.16), the desktop's renderer/js/views/call/polls.js without its DOM: a quick
// poll, a planning poker round or a fist of five. Anyone in the call starts one and nobody hosts
// it; the worker keeps the live state in the call's presence (workers/lib/poll.js) and sends it as
// 'poll'; what a closed poll leaves is a signed record under the call, sent as 'polls'.
import * as bus from '../../../worker/bus'
import { t } from '../../../i18n'
import { createSignal } from './store'
import { toast } from './toast'
import { isObject, listOf, numberOf, textOf } from '../lib/safe'

export const KINDS = ['poll', 'poker', 'fist'] as const
export type PollKind = (typeof KINDS)[number]
const CONSENSUS = ['strong', 'agree', 'concerns', 'not-yet']
const MAX_CHOICES = 64
const MAX_KEPT = 200
const MAX_PEOPLE = 500
const MAX_MS = 359999000
export const MAX_OPTIONS = 6
export const MAX_QUESTION = 140
export const MAX_OPTION = 60

export type Spread = {
  agree: boolean
  high: string[]
  low: string[]
  min: number | null
  max: number | null
  median?: number
  mean?: number
}

export type LivePoll = {
  id: string
  kind: PollKind
  question: string
  options: string[]
  anon: boolean
  ref: string
  by: string
  done: boolean
  mine: number | null
  total: number
  voters: number
  voted: string[]
  counts: number[]
  votes: [string, number][] | null
  spread: Spread | null
  consensus: string | null
}

export type PollResult = {
  id: string
  kind: PollKind
  question: string
  options: string[]
  anon: boolean
  ref: string
  starter: string
  momentMs: number
  tally: number[]
  votes: { key: string; v: number }[]
  spread: Spread | null
  consensus: string | null
}

const lives = new Map<string, LivePoll>() // room id -> the live poll
const results = new Map<string, any[]>() // call id -> the call's kept results
const seenDone = new Map<string, string>() // room id -> the poll the tab last showed
export const signal = createSignal('polls')
let activity = false

const kindOf = (kind: unknown): PollKind =>
  KINDS.includes(kind as PollKind) ? (kind as PollKind) : 'poll'

function indexOf(value: unknown, size: number) {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) < size
    ? (value as number)
    : null
}

function cleanOptions(options: unknown) {
  return listOf(options)
    .slice(0, MAX_CHOICES)
    .map((option) => textOf(option, 200))
}

function cleanVotes(votes: any[], size: number) {
  return votes
    .slice(0, MAX_PEOPLE)
    .map((vote) => (Array.isArray(vote) ? { key: vote[0], v: vote[1] } : vote))
    .filter(
      (vote) => isObject(vote) && typeof vote.key === 'string' && indexOf(vote.v, size) !== null
    )
    .map((vote) => ({ key: vote.key as string, v: vote.v as number }))
}

function cleanSpread(raw: any): Spread | null {
  if (!isObject(raw)) return null
  const strings = (list: unknown) =>
    listOf(list).filter((key) => typeof key === 'string') as string[]
  const min = typeof raw.min === 'number' && Number.isFinite(raw.min) ? raw.min : null
  const max = typeof raw.max === 'number' && Number.isFinite(raw.max) ? raw.max : null
  const spread = { agree: raw.agree === true, high: strings(raw.high), low: strings(raw.low) }
  if (min === null || max === null) return { ...spread, min: null, max: null }
  return { ...spread, min, max, median: numberOf(raw.median, 0), mean: numberOf(raw.mean, 0) }
}

function cleanPoll(raw: any): LivePoll | null {
  if (!isObject(raw)) return null
  const options = cleanOptions(raw.options)
  const counts = listOf(raw.counts)
  const votes = Array.isArray(raw.votes) ? cleanVotes(raw.votes, options.length) : null
  return {
    id: textOf(raw.id, 200),
    kind: kindOf(raw.kind),
    question: textOf(raw.question, 500),
    options,
    anon: raw.anon === true,
    ref: typeof raw.ref === 'string' ? raw.ref.slice(0, 200) : '',
    by: textOf(raw.by, 200),
    done: raw.done === true,
    mine: indexOf(raw.mine, options.length),
    total: Math.max(0, numberOf(raw.total, 0)),
    voters: Math.max(0, numberOf(raw.voters, 0)),
    voted: listOf(raw.voted)
      .filter((key) => typeof key === 'string')
      .slice(0, MAX_PEOPLE) as string[],
    counts: options.map((_, i) => Math.max(0, numberOf(counts[i], 0))),
    votes: votes ? votes.map(({ key, v }) => [key, v] as [string, number]) : null,
    spread: cleanSpread(raw.spread),
    consensus: CONSENSUS.includes(raw.consensus) ? raw.consensus : null
  }
}

export function cleanResult(raw: any): PollResult | null {
  if (!isObject(raw)) return null
  const options = cleanOptions(raw.options)
  const tally = listOf(raw.tally)
  return {
    id: textOf(raw.id, 200),
    kind: kindOf(raw.kind),
    question: textOf(raw.question, 500),
    options,
    anon: raw.anon === true,
    ref: typeof raw.ref === 'string' ? raw.ref.slice(0, 200) : '',
    starter: textOf(raw.starter, 200),
    momentMs: Math.min(MAX_MS, Math.max(0, numberOf(raw.momentMs, 0))),
    tally: options.map((_, i) => Math.max(0, numberOf(tally[i], 0))),
    votes: cleanVotes(listOf(raw.votes), options.length),
    spread: cleanSpread(raw.spread),
    consensus: CONSENSUS.includes(raw.consensus) ? raw.consensus : null
  }
}

let wired = false
export function init() {
  if (wired) return
  wired = true
  bus.on((message) => {
    if (message.type === 'poll') {
      const clean = cleanPoll(message.poll)
      if (clean) lives.set(message.roomId, clean)
      else lives.delete(message.roomId)
      // a poll started or closed: the tab lights up unless it's on screen
      if (clean && (clean.done || clean.mine === null)) {
        const key = clean.id + ':' + clean.done
        if (seenDone.get(message.roomId) !== key && !watching) activity = true
        seenDone.set(message.roomId, key)
      }
      signal.changed()
    } else if (message.type === 'polls') {
      results.set(message.callId, listOf(message.polls).slice(-MAX_KEPT))
      signal.changed()
    } else if (
      message.type === 'error' &&
      ['poll-start', 'poll-vote', 'poll-end'].includes(message.request)
    ) {
      toast(t(textOf(message.message, 300)) || t('Couldn’t do that. Try again.'))
    }
  })
}

let watching = false
export function setWatching(on: boolean) {
  watching = on
  if (on) activity = false
  signal.changed()
}

export function hasActivity() {
  return activity
}

export function livePoll(roomId: string | null | undefined) {
  return roomId ? lives.get(roomId) || null : null
}

export function resultsOf(callId: string | null | undefined) {
  return callId ? results.get(callId) || null : null
}

export function askResults(roomId: string, callId: string) {
  if (!results.has(callId)) bus.send({ type: 'get-polls', roomId, callId })
}

export function startPoll(
  roomId: string,
  fields: { kind: PollKind; question: string; ref: string; options?: string[]; anon?: boolean }
) {
  bus.send({ type: 'poll-start', roomId, ...fields })
}

export function votePoll(roomId: string, choice: number) {
  bus.send({ type: 'poll-vote', roomId, choice })
}

export function endPoll(roomId: string) {
  bus.send({ type: 'poll-end', roomId })
}

export function drop(roomId: string) {
  lives.delete(roomId)
  activity = false
  signal.changed()
}

// ---- Words (polls.js)

export function kindLabel(kind: PollKind) {
  if (kind === 'poker') return t('PLANNING POKER')
  if (kind === 'fist') return t('FIST OF FIVE')
  return t('POLL')
}

export function fingers(n: number) {
  return [
    t('I block this'),
    t('Serious concerns'),
    t('I need to talk first'),
    t('I can live with it'),
    t('I support it'),
    t('Fully behind it')
  ][n]
}

export function cardNote(card: string) {
  if (card === '?') return t('Not sure')
  if (card === '☕') return t('Take a break')
  return ''
}

export function consensusLine(consensus: string | null) {
  if (!consensus) return ''
  return (
    {
      strong: t('Strong consensus: everyone who voted is at 4 or 5.'),
      agree: t('Consensus: everyone can live with it.'),
      concerns: t('Someone has concerns: talk before you go on.'),
      'not-yet': t('Not there yet: everyone is at 2 or less.')
    } as Record<string, string>
  )[consensus]
}

export function spreadText(spread: Spread | null) {
  if (!spread || spread.min === null) return ''
  const range = spread.min === spread.max ? String(spread.min) : `${spread.min}–${spread.max}`
  return t('Median {median} · Average {mean} · Range {range}', {
    median: spread.median,
    mean: spread.mean,
    range
  })
}

export function extremesText(spread: Spread | null, nameOf: (key: string) => string) {
  if (!spread || spread.min === null || spread.min === spread.max) return ''
  const names = (keys: string[]) => keys.map(nameOf).join(', ')
  return t('Highest: {high}. Lowest: {low}.', { high: names(spread.high), low: names(spread.low) })
}
