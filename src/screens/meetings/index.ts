// The meetings area: B9 Upcoming (the second tab), a meeting's details, B10
// schedule (and edit), the daily check-in, the meeting card the chat draws in a room's messages,
// "Last time" for the call's lobby and Agenda tab, and the phone's own meeting reminders. Names
// are 'meetings.<Screen>'.
import type { ScreenDef } from '../../navigation/types'
import { Upcoming } from './Upcoming'
import { Details } from './Details'
import { Schedule } from './Schedule'
import { Checkin, Reader } from './Checkin'
import { startReminders } from './reminders'

export const screens: ScreenDef[] = [
  { name: 'meetings.Upcoming', component: Upcoming, tab: 'upcoming' },
  // { roomId, meetingId, occurrence? }: one occurrence (the meeting's next when none is named)
  { name: 'meetings.Details', component: Details },
  // { roomId?, meetingId?, occurrence?, date?, seed? }: a new meeting (in that room, on that day,
  // or from a seed: JSON { title, minutes, template, date, time, tz, description, agenda }), or
  // with meetingId the meeting to edit (and occurrence, the one it was opened from)
  { name: 'meetings.Schedule', component: Schedule },
  // { roomId, meetingId, occurrence }: a standup's daily check-in
  { name: 'meetings.Checkin', component: Checkin }
]

// For the chat (a scheduled, changed or cancelled meeting's message) and the call (the lobby's and
// the Agenda tab's Last time, the check-in answers in the call)
export { MeetingCard } from './MeetingCard'
// 1.0.21: times proposed for a meeting (find a time), where its message is in the room
export { ProposalCard } from './ProposalCard'
export { LastTime, hasLastTime } from './parts/LastTime'
export { Reader as CheckinReader }

// The phone schedules its meeting reminders from the moment the app has the area
startReminders()
