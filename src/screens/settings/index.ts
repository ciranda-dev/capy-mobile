import type { ComponentType } from 'react'
import type { ScreenDef } from '../../navigation/types'
import SettingsHome from './SettingsHome'
import Profile from './Profile'
import Recovery from './Recovery'
import Devices from './Devices'
import Notifications from './Notifications'
import Privacy from './Privacy'
import Appearance from './Appearance'
import Media from './Media'
import Notes from './Notes'
import Network from './Network'
import Calendar from './Calendar'
import Help from './Help'
import Report from './Report'
import About from './About'
import Licenses from './Licenses'
import AddDevice from './AddDevice'
import Blocked from './Blocked'
import Watch from './Watch'
import { AfterCallHost } from './parts/AfterCallHost'

export const screens: ScreenDef[] = [
  { name: 'settings.Home', component: SettingsHome, tab: 'settings' },
  { name: 'settings.Profile', component: Profile },
  { name: 'settings.Recovery', component: Recovery },
  { name: 'settings.Devices', component: Devices },
  { name: 'settings.Notifications', component: Notifications },
  { name: 'settings.Privacy', component: Privacy },
  { name: 'settings.Appearance', component: Appearance },
  { name: 'settings.Media', component: Media },
  { name: 'settings.Notes', component: Notes },
  { name: 'settings.Network', component: Network },
  { name: 'settings.Calendar', component: Calendar },
  { name: 'settings.Help', component: Help },
  { name: 'settings.Report', component: Report },
  { name: 'settings.About', component: About },
  { name: 'settings.Licenses', component: Licenses },
  { name: 'settings.AddDevice', component: AddDevice },
  { name: 'settings.Blocked', component: Blocked },
  { name: 'settings.Watch', component: Watch }
]

export const overlays: ComponentType[] = [AfterCallHost]

export { StatusSheet } from './StatusSheet'
export { AskCards } from './AskCards'
export { bootSettings } from './boot'
