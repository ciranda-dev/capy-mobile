import * as Clipboard from 'expo-clipboard'
import * as Sharing from 'expo-sharing'
import { File, Paths } from 'expo-file-system'
import * as bus from '../../worker/bus'
import { navigate } from '../../navigation'
import * as callArea from '../call'
import { t } from '../../i18n'
import type { Item, Meeting } from './sane'
import { answersOf, myKey, nameOf, repeats, roomName, callOf } from './state'
import { dayName, lengthName, myZone, repeatLabel, timeRange, zoneNote } from './time'

// iOS presents an alert or the share sheet only once the bottom sheet is gone
export function afterSheet() {
  return new Promise((resolve) => setTimeout(resolve, 450))
}

export function joinMeeting(item: Pick<Item, 'roomId' | 'meetingId' | 'occurrence' | 'title'>) {
  const meeting = { meetingId: item.meetingId, occurrence: item.occurrence, title: item.title }
  const open = (callArea as any).openCall
  if (typeof open === 'function') open(item.roomId, { meeting })
  else console.warn('meetings: the call area has no openCall yet')
}

export function openNotes(item: Item) {
  const call = callOf(item)
  if (call?.id) navigate('call.Notes', { roomId: item.roomId, callId: call.id })
}

function fileName(title: string) {
  const name = String(title)
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 60)
  return name || 'meeting'
}

export async function shareIcs(item: Item, occurrence: string | null) {
  const { ics } = await bus.request(
    { type: 'get-ics', roomId: item.roomId, meetingId: item.meetingId, occurrence },
    (reply) =>
      reply.type === 'ics' &&
      reply.roomId === item.roomId &&
      reply.meetingId === item.meetingId &&
      (reply.occurrence ?? null) === occurrence,
    { timeout: 15000 }
  )
  if (typeof ics !== 'string') throw new Error("Couldn't make the calendar file")
  const file = new File(Paths.cache, fileName(item.title) + '.ics')
  if (file.exists) file.delete()
  file.create()
  file.write(ics)
  await Sharing.shareAsync(file.uri, {
    mimeType: 'text/calendar',
    UTI: 'com.apple.ical.ics',
    dialogTitle: item.title
  })
}

export function detailsText(item: Item, meeting: Meeting | null) {
  const lines = [item.title, dayName(item.start) + ' · ' + timeRange(item) + ' (' + myZone() + ')']
  const note = zoneNote(item)
  if (note) lines.push(note)
  if (meeting && repeats(meeting)) lines.push(repeatLabel(meeting))
  lines.push(t('Room: {room} in Capy', { room: roomName(item.roomId) }))
  if (item.description) lines.push('', item.description)
  if (item.agenda.length) {
    lines.push('', t('Agenda'))
    item.agenda.forEach((entry, i) => {
      const extra = [entry.minutes ? t('{count} min', { count: entry.minutes }) : '']
      if (entry.owner) extra.push(nameOf(item.roomId, entry.owner))
      const tail = extra.filter(Boolean).join(' · ')
      lines.push(i + 1 + '. ' + entry.title + (tail ? ' · ' + tail : ''))
    })
  }
  const going = answersOf(item).yes.map((key) => nameOf(item.roomId, key))
  if (going.length) lines.push('', t('Going: {names}', { names: going.join(', ') }))
  return lines.join('\n') + '\n'
}

export async function copyDetails(item: Item, meeting: Meeting | null) {
  await Clipboard.setStringAsync(detailsText(item, meeting))
}

export function cancelMeeting(item: Item, { only = false } = {}) {
  return bus.command(
    only
      ? {
          type: 'cancel-meeting',
          roomId: item.roomId,
          meetingId: item.meetingId,
          occurrence: item.occurrence
        }
      : { type: 'cancel-meeting', roomId: item.roomId, meetingId: item.meetingId },
    { wait: 3000 }
  )
}

export function isMine(item: Item) {
  return !!item.organizer && item.organizer === myKey()
}

export { lengthName }
