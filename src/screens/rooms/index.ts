import type { ComponentType } from 'react'
import type { ScreenDef } from '../../navigation/types'
import { RoomsScreen } from './RoomsScreen'
import { NewRoomScreen } from './NewRoomScreen'
import { WaitingScreen } from './WaitingScreen'
import { RoomInfoScreen } from './RoomInfoScreen'
import { MemberScreen } from './MemberScreen'
import { InviteScreen } from './InviteScreen'
import { EditRoomScreen } from './EditRoomScreen'
import { PinsScreen } from './PinsScreen'
import { TasksScreen } from './TasksScreen'
import { DecisionsScreen } from './DecisionsScreen'
import { SearchScreen } from './SearchScreen'
import { MeetingsScreen } from './MeetingsScreen'
import { FilesScreen } from './FilesScreen'
import { ReportScreen } from './ReportScreen'
import { ReportsScreen } from './ReportsScreen'
import { PeopleScreen } from './PeopleScreen'
import { ContactScreen } from './ContactScreen'
import { Landing } from './Landing'
import { SnackOverlay } from './parts/Snack'

export const screens: ScreenDef[] = [
  { name: 'rooms.Rooms', component: RoomsScreen, tab: 'rooms' },
  { name: 'rooms.New', component: NewRoomScreen },
  { name: 'rooms.Waiting', component: WaitingScreen },
  { name: 'rooms.Info', component: RoomInfoScreen },
  { name: 'rooms.Member', component: MemberScreen },
  { name: 'rooms.Invite', component: InviteScreen, presentation: 'sheet' },
  { name: 'rooms.Edit', component: EditRoomScreen },
  { name: 'rooms.Pins', component: PinsScreen },
  { name: 'rooms.Tasks', component: TasksScreen },
  { name: 'rooms.Decisions', component: DecisionsScreen },
  { name: 'rooms.Search', component: SearchScreen },
  { name: 'rooms.Meetings', component: MeetingsScreen },
  { name: 'rooms.Files', component: FilesScreen },
  { name: 'rooms.Report', component: ReportScreen },
  { name: 'rooms.Reports', component: ReportsScreen },
  { name: 'rooms.People', component: PeopleScreen },
  { name: 'rooms.Contact', component: ContactScreen }
]

export const overlays: ComponentType[] = [Landing, SnackOverlay]
