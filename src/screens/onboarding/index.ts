// The onboarding area (A1–A6, and 1.0.12's M1, M3·d, M4·a–e): the first run, signing in by linking
// or by Recovery, before an identity is ready here. Since 0.0.4 (item 16, the desktop's 1.0.17) the
// first run is two steps, the welcome and the name: the words, the quiz and the proof are gone
// from it (the words come later, as a card in the room list; Recovery words are in Settings)
import type { ComponentType } from 'react'
import type { ScreenDef } from '../../navigation/types'
import { Welcome } from './Welcome'
import { Name } from './Name'
import { Restore } from './Restore'
import { Devices } from './Devices'
import { SignIn } from './SignIn'
import { Link } from './Link'
import { LinkWait } from './LinkWait'
import { Removed } from './Removed'
import { RecoveryWarn } from './RecoveryWarn'
import { RecoveryDone } from './RecoveryDone'

export const screens: ScreenDef[] = [
  { name: 'onboarding.Welcome', component: Welcome, gate: 'onboarding', initial: true },
  { name: 'onboarding.Name', component: Name, gate: 'onboarding' },
  { name: 'onboarding.Restore', component: Restore, gate: 'onboarding' },
  { name: 'onboarding.Devices', component: Devices, gate: 'onboarding' },
  // 1.0.12 (16.1): signing in by linking to your account, Recovery's warning and end, the removed
  { name: 'onboarding.SignIn', component: SignIn, gate: 'onboarding' },
  { name: 'onboarding.Link', component: Link, gate: 'onboarding' },
  { name: 'onboarding.LinkWait', component: LinkWait, gate: 'onboarding' },
  { name: 'onboarding.Removed', component: Removed, gate: 'onboarding' },
  { name: 'onboarding.RecoveryWarn', component: RecoveryWarn, gate: 'onboarding' },
  { name: 'onboarding.RecoveryDone', component: RecoveryDone, gate: 'onboarding' }
]

export const overlays: ComponentType[] = []
