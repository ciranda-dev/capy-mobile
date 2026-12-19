import { useSyncExternalStore } from 'react'
import { reloadAppAsync } from 'expo'
import * as bus from '../../worker/bus'

export type UpdateState = 'current' | 'updating' | 'ready' | 'applying' | 'failed' | 'store'

type Snapshot = { state: UpdateState; version: string | null; error: string | null }

let current: Snapshot = { state: 'current', version: null, error: null }
let reloading = false
const listeners = new Set<() => void>()

function set(next: Partial<Snapshot>) {
  current = { ...current, ...next }
  for (const fn of listeners) fn()
}

bus.onLegacy((text) => {
  if (text === 'updating') {
    if (current.state !== 'store') set({ state: 'updating', error: null })
  } else if (text === 'updated') {
    set({ state: 'ready', error: null })
  } else if (text === 'minver-required') {
    set({ state: 'store', error: null })
  } else if (text === 'pear:updateApplied') {
    if (!reloading) return
    restart().catch((err: unknown) => {
      reloading = false
      set({ state: 'failed', error: err instanceof Error ? err.message : String(err) })
    })
  } else if (text.startsWith('pear:updateFailed')) {
    reloading = false
    set({ state: 'failed', error: text.slice('pear:updateFailed '.length) || null })
  }
})

bus.on((message) => {
  if (message.type === 'update-version' && typeof message.version === 'string') {
    set({ version: message.version.slice(0, 40) })
  } else if (message.type === 'update-failed') {
    reloading = false
    set({
      state: 'failed',
      error: typeof message.message === 'string' ? message.message.slice(0, 300) : null
    })
  }
})

// the AI worklet lets its model go first: a reload while QVAC holds handles can crash the next load on iOS
export async function restart() {
  try {
    const ai = require('../../ai/worklet') as { stop(): Promise<void> }
    await ai.stop().catch(() => {})
  } catch {}
  require('../../store/settings').flush()
  await reloadAppAsync('Capy update applied')
}

export function apply() {
  if (current.state !== 'ready' && current.state !== 'failed') return
  reloading = true
  set({ state: 'applying', error: null })
  bus.sendLegacy('pear:applyUpdate')
}

export function snapshot() {
  return current
}

export function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function useUpdate() {
  return useSyncExternalStore(subscribe, snapshot)
}
