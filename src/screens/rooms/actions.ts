import { Alert, Share } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import * as bus from '../../worker/bus'
import { t } from '../../i18n'
import { confirm } from '../../ui'
import { leave, presentMembers, type Room } from '../../store/rooms'

export const MAX_NAME = 64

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

function lastToRun(room: Room) {
  const people = presentMembers(room).filter((member) => !member.banned)
  const runs = (member: { role?: string; owner?: boolean }) =>
    member.owner || member.role === 'owner' || member.role === 'admin'
  const me = people.find((member) => member.me)
  return !!me && runs(me) && !people.some((member) => !member.me && runs(member))
}

export async function copyInvite(room: Room) {
  if (!room.invite) return false
  try {
    await Clipboard.setStringAsync(room.invite)
    return true
  } catch {
    return false
  }
}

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

export function setRoomPhoto(room: Room, base64: string | null) {
  bus.send({ type: 'set-room-photo', roomId: room.id, photo: base64 })
}

export function sayError(message: string) {
  Alert.alert(t(message))
}

export function backLabel(name: string | null | undefined) {
  const clean = (name || '').trim()
  return clean && [...clean].length <= 12 ? clean : t('Back')
}
