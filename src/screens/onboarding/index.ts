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
  { name: 'onboarding.SignIn', component: SignIn, gate: 'onboarding' },
  { name: 'onboarding.Link', component: Link, gate: 'onboarding' },
  { name: 'onboarding.LinkWait', component: LinkWait, gate: 'onboarding' },
  { name: 'onboarding.Removed', component: Removed, gate: 'onboarding' },
  { name: 'onboarding.RecoveryWarn', component: RecoveryWarn, gate: 'onboarding' },
  { name: 'onboarding.RecoveryDone', component: RecoveryDone, gate: 'onboarding' }
]

export const overlays: ComponentType[] = []
