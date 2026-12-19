// The rooms area's screens: add a ScreenDef per screen; the navigator reads this
// list. Names are 'rooms.<Screen>'.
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
import { Landing } from './Landing'
import { SnackOverlay } from './parts/Snack'

export const screens: ScreenDef[] = [
  { name: 'rooms.Rooms', component: RoomsScreen, tab: 'rooms' }, // B1 (G1, G5)
  { name: 'rooms.New', component: NewRoomScreen }, // E1 · New room, B2 · Join a room
  { name: 'rooms.Waiting', component: WaitingScreen }, // G3
  { name: 'rooms.Info', component: RoomInfoScreen }, // B6
  { name: 'rooms.Member', component: MemberScreen }, // B7
  { name: 'rooms.Invite', component: InviteScreen, presentation: 'sheet' }, // the invite's QR code
  { name: 'rooms.Edit', component: EditRoomScreen }, // rename and picture
  { name: 'rooms.Pins', component: PinsScreen },
  { name: 'rooms.Tasks', component: TasksScreen }, // D3
  { name: 'rooms.Decisions', component: DecisionsScreen },
  { name: 'rooms.Search', component: SearchScreen }, // B8
  { name: 'rooms.Meetings', component: MeetingsScreen },
  { name: 'rooms.Files', component: FilesScreen }, // M8: a room's Files
  // 0.0.4 (D2): a message or a person reported to the room's owner and admins, and their list
  { name: 'rooms.Report', component: ReportScreen },
  { name: 'rooms.Reports', component: ReportsScreen }
]

// Mounted once over every screen: where a create or a join ends, and the snackbar
export const overlays: ComponentType[] = [Landing, SnackOverlay]
