import type { Route } from './types'

export type Handset = { on: boolean; before: Route | null }

export const NO_HANDSET: Handset = { on: false, before: null }

export function sensorWanted({
  running,
  enabled,
  camera
}: {
  running: boolean
  enabled: boolean
  camera: boolean
}): boolean {
  return running && enabled && !camera
}

export function near(state: Handset, route: Route): { state: Handset; to: Route | null } {
  if (state.on) return { state, to: null }
  if (route !== 'speaker' && route !== 'earpiece') return { state, to: null }
  return { state: { on: true, before: route }, to: route === 'earpiece' ? null : 'earpiece' }
}

export function far(
  state: Handset,
  { route, routes, camera }: { route: Route; routes: Route[]; camera: boolean }
): { state: Handset; to: Route | null; back: Route | null } {
  if (!state.on) return { state, to: null, back: null }
  if (route === 'bluetooth' || route === 'wired') return { state: NO_HANDSET, to: null, back: null }
  const before = state.before
  const target = before && routes.includes(before) ? before : camera ? 'speaker' : 'earpiece'
  if (target === route) return { state: NO_HANDSET, to: null, back: null }
  return { state: NO_HANDSET, to: target, back: target === 'earpiece' ? null : target }
}

export function systemRoute(state: Handset, route: Route): Handset {
  if (state.on && (route === 'bluetooth' || route === 'wired')) return NO_HANDSET
  return state
}

export function pickOf(state: Handset, route: Route): Route {
  return state.on && state.before ? state.before : route
}
