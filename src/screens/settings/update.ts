// Capy's one over-the-air update state, for the strip above the rooms (rooms area) and Settings →
// About. As the Pear docs' "Integrate Pear OTA into an existing mobile app" wires it: the worklet's
// plain strings 'updating' and 'updated', 'minver-required' (the running native build is older
// than the update's floor: a terminal state, update from the store), and the replies to
// 'pear:applyUpdate': 'pear:updateApplied' (then expo's reloadAppAsync, which on both platforms
// boots the staged bundle) or a failure. Deviation from the docs: this
// worker answers a failed apply with { type: 'update-failed', reason, message } (the desktop's
// ipc.js), not 'pear:updateFailed <message>'; both are read. 'update-version' says which version
// landed, before 'updated', as the desktop shows "v1.0.2 → v1.0.4".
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

// The reload into the new version. The AI worklet (src/ai) lets its model go first: a reload that
// tears it down while QVAC holds handles into it can crash the next load on iOS (the asr area's
// note); stop() returns at once when it isn't running
async function restart() {
  try {
    const ai = require('../../ai') as { stop(): Promise<void> }
    await ai.stop().catch(() => {})
  } catch {}
  require('../../store/settings').flush() // a settings write waiting goes first
  await reloadAppAsync('Capy update applied')
}

// Restart: the worklet puts the new version in place, then the app reloads into it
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
