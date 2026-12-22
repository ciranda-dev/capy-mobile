/* global __DEV__ */
import type { ComponentType } from 'react'
import type { ScreenDef } from '../../navigation/types'
import { Lobby } from './Lobby'
import { Call } from './Call'
import { Notes } from './Notes'
import { ApproveMinutes } from './ApproveMinutes'
import { FollowUp } from './FollowUp'
import { Ring } from './overlays/Ring'
import { CallBanner, CallPip } from './overlays/Minimized'
import { PipWindow } from './overlays/PipWindow'
import { Toasts } from './overlays/Toasts'
import { init } from './state/sessionEvents'
import { DevStart, DevCards } from './dev/DevStart'

export const screens: ScreenDef[] = [
  { name: 'call.Lobby', component: Lobby, presentation: 'fullScreen' },
  { name: 'call.Call', component: Call, presentation: 'fullScreen' },
  { name: 'call.Notes', component: Notes },
  { name: 'call.ApproveMinutes', component: ApproveMinutes },
  { name: 'call.FollowUp', component: FollowUp },
  ...(__DEV__
    ? [
        { name: 'call.Dev', component: DevStart, presentation: 'transparent' as const },
        { name: 'call.DevCards', component: DevCards }
      ]
    : [])
]

export const overlays: ComponentType[] = [CallPip, Ring, Toasts, PipWindow]

export const banners: ComponentType[] = [CallBanner]

export { CallCards } from './cards/CallCards'
export { openCall } from './state/session'
export { isHuddle } from './lib/ringRules'
export { HuddleBar } from './parts/HuddleBar'
export { stopShareForSecure } from './state/callMedia'

init()
