import type { ScreenDef } from '../../navigation/types'
import { Upcoming } from './Upcoming'
import { Details } from './Details'
import { Schedule } from './Schedule'
import { Checkin, Reader } from './Checkin'
import { startReminders } from './reminders'

export const screens: ScreenDef[] = [
  { name: 'meetings.Upcoming', component: Upcoming, tab: 'upcoming' },
  { name: 'meetings.Details', component: Details },
  { name: 'meetings.Schedule', component: Schedule },
  { name: 'meetings.Checkin', component: Checkin }
]

export { MeetingCard } from './MeetingCard'
export { ProposalCard } from './ProposalCard'
export { LastTime, hasLastTime } from './parts/LastTime'
export { Reader as CheckinReader }

startReminders()
