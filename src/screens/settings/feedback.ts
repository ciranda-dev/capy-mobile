// Feedback and bug reports to the Capy team (9.7): whether this build has an inbox to send to
// (the key the bus sends at start, package.json#capy.feedbackKey) and the reports sent from this
// phone, as the worker says them: 'get-feedback' → { type: 'feedback-reports', ready, reports }.
import { useEffect, useSyncExternalStore } from 'react'
import * as bus from '../../worker/bus'

export type Report = {
  kind: 'feedback' | 'bug' | 'error'
  at: number
  status: string
  auto: boolean
}

type Snapshot = { ready: boolean; reports: Report[] }

let state: Snapshot = { ready: false, reports: [] }
const listeners = new Set<() => void>()

bus.on((message) => {
  if (message.type !== 'feedback-reports') return
  const reports = Array.isArray(message.reports) ? message.reports : []
  state = {
    ready: message.ready === true,
    reports: reports
      .filter((entry: any) => entry && typeof entry === 'object')
      .map((entry: any) => ({
        kind: ['feedback', 'bug', 'error'].includes(entry.kind) ? entry.kind : 'feedback',
        at: Number(entry.at) || 0,
        status: typeof entry.status === 'string' ? entry.status : '',
        auto: entry.auto === true
      }))
  }
  for (const fn of listeners) fn()
})

function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function useFeedback() {
  useEffect(() => {
    bus.send({ type: 'get-feedback' })
  }, [])
  return useSyncExternalStore(subscribe, () => state)
}
