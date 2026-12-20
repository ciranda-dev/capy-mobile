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

const VOTE_WAIT = 8000
const MAX_TIMER = 2 ** 31 - 1

const polls = new Map<string, Map<string, PollState>>()
const proposals = new Map<string, Proposal[]>()
const approvals = new Map<string, Map<string, Approval>>()
const sending = new Map<string, { choices: number[]; until: number }>()
const refused = new Map<string, string>()
const autoClosed = new Set<string>()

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
    case 'messages':
    case 'older':
      if (polls.has(message.roomId)) checkSoon()
      break
  }
})

// React Native runs no timer in the background, so a close time that passed is acted on back in front
AppState.addEventListener('change', (state) => {
  if (state === 'active') checkCloses()
})

export function ask(roomId: string) {
  const room = rooms.getRoom(roomId)
  if (!room || room.secure || room.syncing || room.refused) return
  bus.send({ type: 'get-room-polls', roomId })
  bus.send({ type: 'get-proposals', roomId })
  bus.send({ type: 'get-approvals', roomId })
}

export function pollState(roomId: string, messageId: string) {
  return polls.get(roomId)?.get(messageId) ?? null
}

export function isSending(roomId: string, ballot: string) {
  const on = sending.get(keyOf(roomId, ballot))
  return !!on && on.until > performance.now()
}

export function refusalOf(roomId: string, ballot: string) {
  return refused.get(keyOf(roomId, ballot)) ?? ''
}

function waiting(roomId: string, ballot: string, choices: number[]) {
  const key = keyOf(roomId, ballot)
  sending.set(key, { choices, until: performance.now() + VOTE_WAIT })
  refused.delete(key)
  changed()
  setTimeout(() => {
    const on = sending.get(key)
    if (on && on.until <= performance.now()) {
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

export async function sendPoll(roomId: string, poll: object) {
  const ref = 'poll:' + ++nextRef
  const reply = await bus.request(
    { type: 'add-room-poll', roomId, ref, poll },
    (answer) => answer.type === 'room-poll-added' && answer.ref === ref,
    { timeout: 20000 }
  )
  return String(reply.messageId || '')
}

export function vote(roomId: string, messageId: string, choices: number[]) {
  waiting(roomId, messageId, choices)
  bus
    .command({ type: 'vote-room-poll', roomId, messageId, choices }, { wait: 4000 })
    .catch((err) => failed(roomId, messageId, err))
}

export function closePoll(roomId: string, messageId: string, { quiet = false } = {}) {
  refused.delete(keyOf(roomId, messageId))
  return bus
    .command({ type: 'close-room-poll', roomId, messageId }, { wait: 3000 })
    .catch((err) => {
      if (!quiet) failed(roomId, messageId, err)
      throw err
    })
}

function checkSoon() {
  setTimeout(checkCloses, 0)
}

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

export function roomProposals(roomId: string) {
  return proposals.get(roomId) || []
}

export function proposalById(roomId: string, id: string) {
  return roomProposals(roomId).find((proposal) => proposal.id === id) ?? null
}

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

export async function proposeTimes(roomId: string, proposal: object) {
  const ref = 'propose:' + ++nextRef
  const reply = await bus.request(
    { type: 'propose-times', roomId, ref, proposal },
    (answer) => answer.type === 'times-proposed' && answer.ref === ref,
    { timeout: 20000 }
  )
  return String(reply.proposalId || '')
}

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

export function approvalsOf(roomId: string, callId: string) {
  return approvals.get(roomId)?.get(callId) ?? null
}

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
