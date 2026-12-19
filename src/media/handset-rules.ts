// Handset mode's rules (0.0.11, design-1.0.21/handset-mode.md §2), plain logic for call.ts and its
// test (test/handset.test.ts): held to the ear, the sound goes to the earpiece; taken away, it goes
// back to what the person picked (or what the system had), and the pick itself never changes. The
// sensor is read only while a call runs, the switch is on and the camera is off; with Bluetooth or
// headphones the sound is already in the ear, so only the screen goes off (the system's doing).
// The state is the sensor's near or far, nothing inferred, and none of it is kept anywhere.
import type { Route } from './types'

// on: the sound is on the earpiece because the phone is at the ear; before: the route it had then
export type Handset = { on: boolean; before: Route | null }

export const NO_HANDSET: Handset = { on: false, before: null }

// Whether the proximity sensor is read now: a call running (not the lobby), Settings' Handset mode
// on, and the camera off (v1 leaves video calls to the Sound sheet: a screen off while the camera
// sends would surprise). Whether the phone has the sensor is the native module's answer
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

// The sensor says near. The route as it is now is remembered (once: a second near without a far
// changes nothing) and the sound goes to the earpiece unless it is there. Headphones or Bluetooth:
// nothing moves
export function near(state: Handset, route: Route): { state: Handset; to: Route | null } {
  if (state.on) return { state, to: null }
  if (route !== 'speaker' && route !== 'earpiece') return { state, to: null }
  return { state: { on: true, before: route }, to: route === 'earpiece' ? null : 'earpiece' }
}

// The sensor says far, or handset mode stops while the call goes on (the switch went off, the
// camera came on, the sensor failed). The sound goes back to the route it had, if that is still
// there; else to the rule a call starts with (the speaker with the camera on, the earpiece for
// voice). back: the route the call screen says it is back on ("Back on speaker"); nothing is said
// when the sound didn't move (it was on the earpiece already)
export function far(
  state: Handset,
  { route, routes, camera }: { route: Route; routes: Route[]; camera: boolean }
): { state: Handset; to: Route | null; back: Route | null } {
  if (!state.on) return { state, to: null, back: null }
  // a headset or Bluetooth took the sound meanwhile: the system's route stays, as it does today
  if (route === 'bluetooth' || route === 'wired') return { state: NO_HANDSET, to: null, back: null }
  const before = state.before
  const target = before && routes.includes(before) ? before : camera ? 'speaker' : 'earpiece'
  if (target === route) return { state: NO_HANDSET, to: null, back: null }
  return { state: NO_HANDSET, to: target, back: target === 'earpiece' ? null : target }
}

// What the system did to the route while the sound was at the ear: a headset or Bluetooth that
// came takes it (as it does today, the call's onRoute), and the earpiece's turn ends there. Any
// other report (the earpiece itself, a late one saying the speaker) changes nothing
export function systemRoute(state: Handset, route: Route): Handset {
  if (state.on && (route === 'bluetooth' || route === 'wired')) return NO_HANDSET
  return state
}

// What the Sound sheet shows checked: the person's pick (or the system's), never the sensor's
export function pickOf(state: Handset, route: Route): Route {
  return state.on && state.before ? state.before : route
}
