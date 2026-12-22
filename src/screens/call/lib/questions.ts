import { COUNT, TEXT, fits } from 'capy-worker/lib/limits'

const KEY = /^[0-9a-f]{64}$/
const ID = /^[0-9a-f]{32}$/
const MAX_MS = 359999000

export const QUESTION = TEXT.question

export type Question = {
  id: string
  seq: number
  text: string
  momentMs: number
  anon: boolean
  by: string
  mine: boolean
  votes: number
  voted: boolean
  answered: boolean
  answeredMs: number | null
  hidden: boolean
  pinned: boolean
}

export type QuestionsView = { questions: Question[]; moderates: boolean; anonymous: boolean }

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const msOf = (value: unknown) => (isCount(value) ? Math.min(MAX_MS, value) : 0)

export function cleanQuestion(raw: any): Question | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  if (typeof raw.id !== 'string' || !ID.test(raw.id) || typeof raw.text !== 'string') return null
  const anon = raw.anon === true
  const answered = raw.answered === true
  return {
    id: raw.id,
    seq: isCount(raw.seq) ? raw.seq : 0,
    text: raw.text.slice(0, QUESTION.max * 2),
    momentMs: msOf(raw.momentMs),
    anon,
    by: !anon && typeof raw.by === 'string' && KEY.test(raw.by) ? raw.by : '',
    mine: raw.mine === true,
    votes: isCount(raw.votes) ? raw.votes : 0,
    voted: raw.voted === true,
    answered,
    answeredMs:
      answered && isCount(raw.answeredMs) && raw.answeredMs > 0 ? msOf(raw.answeredMs) : null,
    hidden: raw.hidden === true,
    pinned: raw.pinned === true
  }
}

export function cleanView(message: any): QuestionsView {
  const list = Array.isArray(message?.questions) ? message.questions : []
  return {
    questions: list
      .slice(0, COUNT.questionsPerCall)
      .map(cleanQuestion)
      .filter((question: Question | null): question is Question => !!question),
    moderates: message?.moderates === true,
    anonymous: message?.anonymous === true
  }
}

export function groupsOf(questions: Question[]) {
  const shown = questions.filter((question) => !question.hidden)
  return {
    pinned: shown.filter((question) => question.pinned),
    open: shown.filter((question) => !question.pinned && !question.answered),
    answered: shown.filter((question) => !question.pinned && question.answered),
    hidden: questions.filter((question) => question.hidden)
  }
}

export function newOnes(questions: Question[], seen: Set<string>) {
  return questions.filter((question) => !question.mine && !seen.has(question.id))
}

export function minutesOf(questions: Question[]) {
  const shown = questions.filter((question) => !question.hidden)
  return {
    answered: shown
      .filter((question) => question.answered)
      .sort((a, b) => (a.answeredMs ?? Infinity) - (b.answeredMs ?? Infinity) || b.votes - a.votes),
    open: shown.filter((question) => !question.answered).sort((a, b) => b.votes - a.votes)
  }
}

export function questionText(text: string) {
  return text.replace(/\s+/g, ' ').trim()
}

export function mayAsk(text: string) {
  return fits(questionText(text), QUESTION)
}
