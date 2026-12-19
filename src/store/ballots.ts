// Polls in the room, find a time and approving the minutes (desktop 1.0.21, the phone's 0.0.11):
// what the worker says of them ('room-polls', 'proposals', 'approvals'; capy-worker votes.js) and
// what the screens ask. None of it exists in a secure room (the worker refuses it there, and this
// asks nothing of one). Votes and answers are open and named: everyone in the room, now and later,
// sees who voted for what. Counts on an open poll are the votes that reached this phone.
//
// A poll's close time closes nothing by a clock: the author's app writes the close, listing the
// votes it has, the first time it is open after that time (this file does it for the person on
// this phone, once a run), and the room's owner and admins can close a poll whenever they like.
//
// It listens from the moment it is imported, as meetings/state.ts does, so nothing the worker says
// at boot is missed; screens read it through useBallots(), which redraws on every change.
import { useSyncExternalStore } from 'react'
import { AppState } from 'react-native'
import { COUNT } from 'capy-worker/lib/limits'
import * as bus from '../worker/bus'
import * as rooms from './rooms'
import { getMe } from './me'
import { dueCloses, nextDue, pollOf, pollStateOf, sameChoices, type Closable } from '../lib/polls'
import type { PollState } from '../lib/polls'
import { proposalOf, type Proposal } from '../lib/proposals'
import { approvalOf, type Approval } from '../lib/approvals'

const VOTE_WAIT = 8000 // a vote not seen in the room's state after this long stops being "on its way"
const MAX_TIMER = 2 ** 31 - 1

const polls = new Map<string, Map<string, PollState>>() // room -> poll message id -> state
const proposals = new Map<string, Proposal[]>() // room -> its proposals, oldest first
const approvals = new Map<string, Map<string, Approval>>() // room -> call id -> approvals
const sending = new Map<string, { choices: number[]; until: number }>() // `${room}\n${ballot}`
const refused = new Map<string, string>() // `${room}\n${ballot}`: the worker's last "no"
const autoClosed = new Set<string>() // `${room}\n${message id}`: the closes this phone wrote itself

let version = 0
const listeners = new Set<() => void>()
let closeTimer: ReturnType<typeof setTimeout> | null = null
let nextRef = 0

function changed() {
  version++
  for (const fn of [...listeners]) {
    try {
      fn()
    } catch (err) {
      console.warn('ballots listener:', err)
    }
  }
}

export function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function getVersion() {
  return version
}

// A screen that calls it redraws when any poll, proposal or approval changes
export function useBallots() {
  useSyncExternalStore(subscribe, getVersion)
}

const keyOf = (roomId: string, ballot: string) => roomId + '\n' + ballot
const records = (value: unknown) =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}

function messageOf(roomId: string, id: string) {
  return rooms.getRoom(roomId)?.history.find((message) => message.id === id) ?? null
}

function forget(roomId: string) {
  polls.delete(roomId)
  proposals.delete(roomId)
  approvals.delete(roomId)
  for (const map of [sending, refused] as Map<string, unknown>[]) {
    for (const key of [...map.keys()]) if (key.startsWith(roomId + '\n')) map.delete(key)
  }
}

bus.on((message) => {
  switch (message.type) {
    case 'identity':
      if (message.state !== 'ready') {
        polls.clear()
        proposals.clear()
        approvals.clear()
        sending.clear()
        refused.clear()
        autoClosed.clear()
        changed()
      }
      break
    case 'room-left':
    case 'room-erased':
      forget(message.roomId)
      changed()
      break
    case 'room-polls': {
      if (typeof message.roomId !== 'string') return
      const roomId = message.roomId
      const states = new Map<string, PollState>()
      for (const [id, raw] of Object.entries(records(message.polls))) {
        // the options its message has, or (a message this phone hasn't loaded) the counts' length
        const poll = pollOf(messageOf(roomId, id))
        const counts = (raw as any)?.counts
        const options = poll
          ? poll.options.length
          : Math.min(Array.isArray(counts) ? counts.length : 0, COUNT.roomPollOptionsMax)
        const state = pollStateOf(raw, options)
        if (!state) continue
        states.set(id, state)
        const key = keyOf(roomId, id)
        const on = sending.get(key)
        if (on && (sameChoices(on.choices, state.mine) || state.closed)) sending.delete(key)
        if (state.closed) refused.delete(key)
      }
      polls.set(roomId, states)
      changed()
      checkSoon()
      break
    }
    case 'proposals': {
      if (typeof message.roomId !== 'string') return
      const roomId = message.roomId
      const list = (Array.isArray(message.proposals) ? message.proposals : [])
        .map(proposalOf)
        .filter((proposal): proposal is Proposal => proposal !== null)
        .slice(0, 2000)
      for (const proposal of list) {
        const key = keyOf(roomId, 'time/' + proposal.id)
        const on = sending.get(key)
        if (on && (sameChoices(on.choices, proposal.answers.mine) || proposal.answers.closed)) {
          sending.delete(key)
        }
      }
      proposals.set(roomId, list)
      changed()
      break
    }
    case 'approvals': {
      if (typeof message.roomId !== 'string') return
      const calls = new Map<string, Approval>()
      for (const [callId, raw] of Object.entries(records(message.approvals))) {
        const approval = approvalOf(raw)
        if (approval) calls.set(callId, approval)
      }
      approvals.set(message.roomId, calls)
      changed()
      break
    }
    // a poll of yours whose state came before its message: its close time is known now
    case 'messages':
    case 'older':
      if (polls.has(message.roomId)) checkSoon()
      break
  }
})

// Back in front: a close time that passed meanwhile is acted on now (React Native runs no timer in
// the background)
AppState.addEventListener('change', (state) => {
  if (state === 'active') checkCloses()
})

// Asks the worker for a room's polls, proposals and approvals (a room opened, Upcoming shown); a
// secure room has none
export function ask(roomId: string) {
  const room = rooms.getRoom(roomId)
  if (!room || room.secure || room.syncing || room.refused) return
  bus.send({ type: 'get-room-polls', roomId })
  bus.send({ type: 'get-proposals', roomId })
  bus.send({ type: 'get-approvals', roomId })
}

// ---- Polls

export function pollState(roomId: string, messageId: string) {
  return polls.get(roomId)?.get(messageId) ?? null
}

// Whether a vote of yours on this ballot is on its way (sent, not in the room's state yet)
export function isSending(roomId: string, ballot: string) {
  const on = sending.get(keyOf(roomId, ballot))
  return !!on && on.until > Date.now()
}

// The worker's last refusal of something you asked on this ballot (a vote, a close), as it words it
export function refusalOf(roomId: string, ballot: string) {
  return refused.get(keyOf(roomId, ballot)) ?? ''
}

function waiting(roomId: string, ballot: string, choices: number[]) {
  const key = keyOf(roomId, ballot)
  sending.set(key, { choices, until: Date.now() + VOTE_WAIT })
  refused.delete(key)
  changed()
  setTimeout(() => {
    const on = sending.get(key)
    if (on && on.until <= Date.now()) {
      sending.delete(key)
      changed()
    }
  }, VOTE_WAIT + 50)
}

function failed(roomId: string, ballot: string, err: any) {
  const key = keyOf(roomId, ballot)
  sending.delete(key)
  refused.set(key, typeof err?.message === 'string' ? err.message : '')
  changed()
}

// A poll from the poll screen ({ question, options, multiple, closesAt }); resolves to its
// message's id, rejects with the worker's sentence
export async function sendPoll(roomId: string, poll: object) {
  const ref = 'poll:' + ++nextRef
  const reply = await bus.request(
    { type: 'add-room-poll', roomId, ref, poll },
    (answer) => answer.type === 'room-poll-added' && answer.ref === ref,
    { timeout: 20000 }
  )
  return String(reply.messageId || '')
}

// Your vote: the options' indexes (none takes your vote back). The card's counts move once the
// worker applied it; meanwhile its rows say it is on its way
export function vote(roomId: string, messageId: string, choices: number[]) {
  waiting(roomId, messageId, choices)
  bus
    .command({ type: 'vote-room-poll', roomId, messageId, choices }, { wait: 4000 })
    .catch((err) => failed(roomId, messageId, err))
}

// A poll closed by its author, the room's owner or an admin: the close lists the votes this phone
// has, and every device counts those
export function closePoll(roomId: string, messageId: string, { quiet = false } = {}) {
  refused.delete(keyOf(roomId, messageId))
  return bus
    .command({ type: 'close-room-poll', roomId, messageId }, { wait: 3000 })
    .catch((err) => {
      if (!quiet) failed(roomId, messageId, err)
      throw err
    })
}

// After the rooms store took the same message in (the room's history holds the poll's message)
function checkSoon() {
  setTimeout(checkCloses, 0)
}

// The polls of the person on this phone whose close time passed while still open: this phone writes
// their close, once each a run, then looks again at the next close time ahead
function checkCloses() {
  if (closeTimer) clearTimeout(closeTimer)
  closeTimer = null
  if (!getMe()) return
  const now = Date.now()
  let next: number | null = null
  for (const [roomId, states] of polls) {
    const room = rooms.getRoom(roomId)
    if (!room || room.secure || room.banned || room.syncing) continue
    const list: Closable[] = []
    for (const [id, state] of states) {
      const message = messageOf(roomId, id)
      const poll = pollOf(message)
      if (!poll) continue
      list.push({
        id,
        mine: message?.mine === true,
        closesAt: poll.closesAt,
        open: !state.closed,
        mayClose: state.mayClose
      })
    }
    const done = new Set(
      [...autoClosed]
        .filter((key) => key.startsWith(roomId + '\n'))
        .map((key) => key.slice(roomId.length + 1))
    )
    for (const id of dueCloses(list, now, done)) {
      autoClosed.add(keyOf(roomId, id))
      closePoll(roomId, id, { quiet: true }).catch(() => {})
    }
    const at = nextDue(list, now)
    if (at !== null && (next === null || at < next)) next = at
  }
  if (next !== null) closeTimer = setTimeout(checkCloses, Math.min(MAX_TIMER, next - now + 500))
}

// ---- Find a time

export function roomProposals(roomId: string) {
  return proposals.get(roomId) || []
}

export function proposalById(roomId: string, id: string) {
  return roomProposals(roomId).find((proposal) => proposal.id === id) ?? null
}

// Every room's proposals still waiting for a time, for Upcoming
export function openProposals() {
  const out: { roomId: string; proposal: Proposal }[] = []
  for (const [roomId, list] of proposals) {
    const room = rooms.getRoom(roomId)
    if (!room || room.secure || room.name === null) continue
    for (const proposal of list) {
      if (!proposal.answers.closed && proposal.picked === null) out.push({ roomId, proposal })
    }
  }
  return out
}

// Times proposed from the schedule form; resolves to the proposal's id
export async function proposeTimes(roomId: string, proposal: object) {
  const ref = 'propose:' + ++nextRef
  const reply = await bus.request(
    { type: 'propose-times', roomId, ref, proposal },
    (answer) => answer.type === 'times-proposed' && answer.ref === ref,
    { timeout: 20000 }
  )
  return String(reply.proposalId || '')
}

// Your answers, one per time ('yes', 'if-needed', 'no'; none takes them back)
export function answerTimes(
  roomId: string,
  proposalId: string,
  answers: string[],
  levels: number[]
) {
  const ballot = 'time/' + proposalId
  waiting(roomId, ballot, levels)
  bus
    .command({ type: 'answer-times', roomId, proposalId, answers }, { wait: 4000 })
    .catch((err) => failed(roomId, ballot, err))
}

// The organizer's pick: the worker makes the meeting from that time and closes the proposal
export async function pickTime(roomId: string, proposalId: string, slot: number) {
  const ref = 'pick:' + ++nextRef
  await bus.request(
    { type: 'pick-time', roomId, proposalId, slot, ref },
    (answer) => answer.type === 'time-picked' && answer.ref === ref,
    { timeout: 20000 }
  )
}

export function cancelProposal(roomId: string, proposalId: string) {
  return bus.command({ type: 'cancel-proposal', roomId, proposalId }, { wait: 3000 })
}

// ---- Approving the minutes

export function approvalsOf(roomId: string, callId: string) {
  return approvals.get(roomId)?.get(callId) ?? null
}

// Your approval of the minutes whose digest get-notes gave with the text on screen. Resolves once
// the room's approvals name you (or the worker took it without a word), rejects with its sentence
// ("The minutes changed. Read them again before you approve them")
export function approveMinutes(roomId: string, callId: string, digest: string) {
  return new Promise<void>((resolve, reject) => {
    const me = getMe()?.key || ''
    let done = false
    const finish = (err?: any) => {
      if (done) return
      done = true
      off()
      if (err) reject(err)
      else resolve()
    }
    const off = subscribe(() => {
      const approval = approvalsOf(roomId, callId)
      if (approval && approval.digest === digest && approval.by.includes(me)) finish()
    })
    bus
      .command({ type: 'approve-minutes', roomId, callId, digest }, { wait: 2500 })
      .then(() => finish(), finish)
  })
}
