import { Alert, Share } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import * as bus from '../../worker/bus'
import { t } from '../../i18n'
import { confirm } from '../../ui'
import { leave, presentMembers, roomTitle, type Room } from '../../store/rooms'
import { contactOf, saveContact } from '../../store/contacts'
import { navigate } from '../../navigation'
import { snack } from './parts/Snack'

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
    title: t('Leave {room}?', { room: roomTitle(room) }),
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

export const BLOCKED_CONTACT =
  'You blocked them. You can unblock them in Settings → Privacy & security.'

export async function openContactLink(link: string) {
  try {
    const key = await saveContact(link)
    // the list may not have caught up yet: their request to you, answered, makes you contacts too
    const state = contactOf(key)?.state
    snack(
      state === 'mutual' || state === 'asked' ? t('You’re now contacts') : t('Contact request sent')
    )
    navigate('rooms.Contact', { key })
    return true
  } catch (err: any) {
    sayError(saveProblem(err))
    return false
  }
}

export function saveProblem(err: any) {
  return err?.message === 'Unblock them first'
    ? t(BLOCKED_CONTACT)
    : err?.message || 'Something went wrong. Try again.'
}

export async function runBusy(
  setBusy: (which: string | null) => void,
  which: string,
  job: () => Promise<unknown>
) {
  setBusy(which)
  try {
    await job()
  } catch (err: any) {
    sayError(err?.message || 'Something went wrong. Try again.')
  } finally {
    setBusy(null)
  }
}

export async function copyText(text: string) {
  try {
    await Clipboard.setStringAsync(text)
    return true
  } catch {
    return false
  }
}

export async function pasteText() {
  try {
    return (await Clipboard.getStringAsync()).trim() || null
  } catch {
    return null
  }
}

export function confirmBlock(name: string) {
  return confirm({
    title: t('Block {name}?', { name }),
    message:
      t(
        'You won’t see their messages or calls, here or on your other devices. In the rooms you own or run, they’re removed and can’t come back with the invite. They aren’t told you blocked them, but they see they were removed.'
      ) +
      '\n\n' +
      t('You can unblock them from their card or in Settings → Privacy & security.'),
    action: t('Block'),
    destructive: true
  })
}
