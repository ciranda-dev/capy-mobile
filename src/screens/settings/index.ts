// The settings area's screens: the Settings tab's root (F1) and every page it
// pushes. Shared with the
// other areas: StatusSheet (your status, opened from your avatar on Rooms), update.ts (the one OTA
// update state, for the strip above the rooms), prefs.ts (this phone's settings, the desktop's
// keys) and boot.ts (bootSettings, called by App.tsx).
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
import Help from './Help'
import Report from './Report'
import About from './About'
import AddDevice from './AddDevice'
import Blocked from './Blocked'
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
  { name: 'settings.Help', component: Help },
  { name: 'settings.Report', component: Report },
  { name: 'settings.About', component: About },
  // 1.0.12 (16.1): the link a new device uses, on the phone that keeps the words (M2·c, a screen)
  { name: 'settings.AddDevice', component: AddDevice },
  // 0.0.4 (D2): the people this account blocked, from Privacy & security
  { name: 'settings.Blocked', component: Blocked }
]

// The lock is the app's own (src/lock/LockScreen.tsx, mounted by App.tsx over everything). What
// this phone prepares after a call (Notes & AI's) is wired by AfterCallHost, which draws nothing
export const overlays: ComponentType[] = [AfterCallHost]

export { StatusSheet } from './StatusSheet'
export { AskCards } from './AskCards'
export { bootSettings } from './boot'
