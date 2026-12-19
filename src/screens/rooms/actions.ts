// What the rooms area does to a room from more than one place (a row's menu, Room info): leaving it
// (the desktop's chat/leave.js), copying and sharing its invite, renaming it (chat/rename.js) and
// its picture (chat/room-photo.js). The worker checks every one of them again.
import { Alert, Share } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import * as bus from '../../worker/bus'
import { t } from '../../i18n'
import { confirm } from '../../ui'
import { leave, presentMembers, type Room } from '../../store/rooms'

export const MAX_NAME = 64 // a room's name, as the worker's rules.MAX_NAME

// Leaving asks first, and warns whoever runs the room when nobody else in it would (9.10). A secure
// room has no Leave: it ends with its call, or is erased
export async function confirmLeave(room: Room) {
  if (room.secure) return false
  const message = [
    t(
      'It goes from your rooms, on all your devices, with what this device kept of it. The others see that you left. Someone can invite you back.'
    ),
    lastToRun(room)
      ? t(
          'Nobody would be left to run this room: nobody could remove people, mute them or end a call for everyone. Make someone an admin first, from their card in Members.'
        )
      : ''
  ]
    .filter(Boolean)
    .join('\n\n')
  const ok = await confirm({
    title: t('Leave {room}?', { room: room.name || '' }),
    message,
    action: t('Leave room'),
    destructive: true
  })
  if (ok) leave(room)
  return ok
}

// Whether you run the room (its owner or an admin, 9.9) and nobody else still in it does
function lastToRun(room: Room) {
  const people = presentMembers(room).filter((member) => !member.banned)
  const runs = (member: { role?: string; owner?: boolean }) =>
    member.owner || member.role === 'owner' || member.role === 'admin'
  const me = people.find((member) => member.me)
  return !!me && runs(me) && !people.some((member) => !member.me && runs(member))
}

// The invite on the clipboard; true when it went (a secure room's is only its owner's to share,
// and the worker leaves it out of the list for everyone else)
export async function copyInvite(room: Room) {
  if (!room.invite) return false
  try {
    await Clipboard.setStringAsync(room.invite)
    return true
  } catch {
    return false
  }
}

// The invite through the system's share sheet (Messages, Signal, AirDrop…): only for an open room,
// whose invite may leave the screen as text
export async function shareInvite(room: Room) {
  if (!room.invite || room.secure) return
  try {
    await Share.share({ message: room.invite })
  } catch {}
}

export function rename(room: Room, name: string) {
  const clean = name.trim()
  if (!clean || clean === room.name) return false
  bus.send({ type: 'rename-room', roomId: room.id, name: clean.slice(0, MAX_NAME) })
  return true
}

// base64 of a WebP made by src/lib/photo.ts, or null to take the picture off
export function setRoomPhoto(room: Room, base64: string | null) {
  bus.send({ type: 'set-room-photo', roomId: room.id, photo: base64 })
}

// An error the worker gave for one of the room's requests, said as an alert (the desktop's toast)
export function sayError(message: string) {
  Alert.alert(t(message))
}

// The back button's word on iOS: the room's name when it's short, else "Back" (as iOS shortens a
// long previous title), so the bar's title keeps its place
export function backLabel(name: string | null | undefined) {
  const clean = (name || '').trim()
  return clean && [...clean].length <= 12 ? clean : t('Back')
}
