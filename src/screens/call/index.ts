/* global __DEV__ */
// The call area: C2 the lobby, C3/C4 the call with its panel (C5/C6) and its
// leave sheet (C8), D2 a call's notes; over every screen C1 the ring, C7's tile and the call's
// notices; above the screens C7's green strip. For the chat: CallCards (D1, a call that ended and
// its recap) and openCall, the one way into a call (the room's Call pill, a meeting's Join, the
// ring). Names are 'call.<Screen>'.
import type { ComponentType } from 'react'
import type { ScreenDef } from '../../navigation/types'
import { Lobby } from './Lobby'
import { Call } from './Call'
import { Notes } from './Notes'
import { ApproveMinutes } from './ApproveMinutes'
import { Ring } from './overlays/Ring'
import { CallBanner, CallPip } from './overlays/Minimized'
import { Toasts } from './overlays/Toasts'
import { init } from './state/session'
import { DevStart, DevCards } from './dev/DevStart'

export const screens: ScreenDef[] = [
  // { roomId }: before joining (openCall puts the room, the camera and the meeting there)
  { name: 'call.Lobby', component: Lobby, presentation: 'fullScreen' },
  // { roomId }: the call you're in
  { name: 'call.Call', component: Call, presentation: 'fullScreen' },
  // { roomId, callId, tab?, at?, mark? }: a call's notes
  { name: 'call.Notes', component: Notes },
  // { roomId, callId }: approve the room's shared minutes of a call, read whole first (1.0.21)
  { name: 'call.ApproveMinutes', component: ApproveMinutes },
  // dev builds only: capy://dev/call.Dev?room=…&to=lobby|call|notes (dev/DevStart.tsx)
  ...(__DEV__
    ? [
        { name: 'call.Dev', component: DevStart, presentation: 'transparent' as const },
        { name: 'call.DevCards', component: DevCards }
      ]
    : [])
]

export const overlays: ComponentType[] = [CallPip, Ring, Toasts]

export const banners: ComponentType[] = [CallBanner]

export { CallCards } from './cards/CallCards'
export { openCall, stopShareForSecure } from './state/session'

// The call's state listens from the start: a ring comes whatever screen is up
init()
