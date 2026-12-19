import { roomMeetings, nextOfMeeting, repeats } from '../meetings/state'
import { dayName, midLine, repeatLabel, timeOf } from '../meetings/time'

export function nextMeetingLine(roomId: string, now = Date.now()) {
  let best: { line: string; start: number } | null = null
  for (const meeting of roomMeetings(roomId)) {
    const item = nextOfMeeting(roomId, meeting.id, now)
    if (!item) continue
    if (best && best.start <= item.start) continue
    const when = repeats(meeting)
      ? midLine(repeatLabel(meeting)) + ' ' + timeOf(item.start)
      : dayName(item.start) + ' ' + timeOf(item.start)
    best = { line: (item.title || meeting.title || '') + ' · ' + when, start: item.start }
  }
  return best?.line ?? ''
}
