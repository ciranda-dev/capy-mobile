import { t } from '../../../i18n'
import * as settings from '../../../store/settings'
import { authorOf, nameOf, presentMembers, type Room } from '../../../store/rooms'
import { isKept } from '../lib/kept'

export function statusOf(room: Room, message: any) {
  if (message.deleted) return null
  const readers =
    settings.get('readReceipts') === false
      ? []
      : Object.entries(room.receipts || {}).filter(
          ([key, until]) => until >= message.id && room.members.get(key)?.me !== true
        )
  if (readers.length > 0) {
    const names = readers.map(([key]) => nameOf(room, key))
    const label =
      room.members.size > 2
        ? names.length === 1
          ? t('Seen by {names}', { names: names[0] })
          : t('Seen by {count}', { count: names.length })
        : t('Seen')
    return { label, icon: 'check2', seen: true }
  }
  const others = presentMembers(room).filter(
    (member) => !member.me && !member.banned && !member.blocked
  )
  const holders = others.filter((member) => (room.delivered?.[member.key] || '') >= message.id)
  if (holders.length === 0) return { label: t('Sent'), icon: 'check', seen: false }
  const label =
    others.length > 1 && holders.length < others.length
      ? t('Delivered to {count} of {total}', { count: holders.length, total: others.length })
      : t('Delivered')
  return { label, icon: 'check2', seen: false }
}

export function lookOf(room: Room, message: any, newestMine: boolean, byId?: Map<string, any>) {
  const author = authorOf(room, message)
  const photo = typeof author.photo === 'string' ? author.photo : ''
  const parts = [
    author.name ?? '',
    author.tag ?? '',
    author.look ?? '',
    photo.length + photo.slice(-16),
    room.pins.some((pin) => pin.id === message.id) ? 'p' : '',
    JSON.stringify(room.reactions?.[message.id] ?? null)
  ]
  if (message.reply) {
    const original = byId
      ? byId.get(message.reply)
      : (room.history.find((item) => item.id === message.reply) as any)
    parts.push(
      original
        ? [original.text, original.deleted, original.locked, nameOf(room, original.from)].join(
            '\u0001'
          )
        : ''
    )
  }
  if (message.mine && isKept(message.id)) parts.push('kept')
  else if (newestMine && message.mine) {
    const status = statusOf(room, message)
    parts.push(status ? status.label + status.icon : '')
  }
  return parts.join('\u0002')
}
