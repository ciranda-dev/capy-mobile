import { t } from '../../../i18n'
import { dayLabel, sameDay, timeOf } from '../../../store/format'
import {
  authorOf,
  inMainChat,
  isBlocked,
  nameOf,
  startsGroup,
  type Room
} from '../../../store/rooms'
import { lookOf } from './bubbleLook'

const JOINS_GAP = 10 * 60 * 1000

export type Row =
  | { kind: 'start'; key: string }
  | { kind: 'day'; key: string; label: string }
  | { kind: 'joined'; key: string; text: string }
  | { kind: 'new'; key: string }
  | { kind: 'line'; key: string; text: string; danger?: boolean }
  | { kind: 'people'; key: string; people: any[]; words: string }
  | { kind: 'meeting'; key: string; message: any }
  | { kind: 'proposal'; key: string; message: any }
  | { kind: 'call'; key: string; call: any }
  | {
      kind: 'message'
      key: string
      message: any
      first: boolean
      last: boolean
      newestMine: boolean
      look?: string
    }
  | { kind: 'files'; key: string; job: any }
  | { kind: 'typing'; key: string; text: string }
  | { kind: 'empty'; key: string; title: string; text: string }

export function typingText(room: Room) {
  if (!room.typing.length) return ''
  const names = room.typing.map((key) => nameOf(room, key))
  return names.length === 1
    ? t('{name} is typing…', { name: names[0] })
    : names.length === 2
      ? t('{name} and {other} are typing…', { name: names[0], other: names[1] })
      : t('{count} people are typing…', { count: names.length })
}

export function rowsOf(
  room: Room,
  extra: { texts: any[]; files: any[]; shots?: { key: string; at: number }[] }
): Row[] {
  const items: Row[] = []
  const shown = room.history.filter(
    (message) =>
      !isBlocked(room, message) && inMainChat(message) && !(message.joined && message.mine)
  )
  const myNewest = [...room.history]
    .reverse()
    .find((message) => message.mine && inMainChat(message) && !message.joined)
  const joined =
    room.joined && room.history.length > 0 && room.history[0].at < room.joined ? room.joined : null
  let joinedShown = false
  let joins: Extract<Row, { kind: 'people' }> | null = null
  let previous: any = null
  let group: Extract<Row, { kind: 'message' }> | null = null
  if (room.reachedStart) items.push({ kind: 'start', key: 'start' })
  const calls = (Array.isArray(room.calls) ? room.calls : [])
    .filter((item) => item && item.endedAt)
    .sort((a, b) => a.endedAt - b.endedAt)
    .filter((item) => room.reachedStart || !shown[0] || item.endedAt >= shown[0].at)
  let nextCall = 0
  const shots = [...(extra.shots || [])].sort((a, b) => a.at - b.at)
  let nextShot = 0
  const shotLine = (shot: { key: string; at: number }): Row => ({
    kind: 'line',
    key: 'shot-' + shot.key + '-' + shot.at,
    danger: true,
    text: t('{name} took a screenshot · {time}', {
      name: room.members.get(shot.key)?.me ? t('You') : nameOf(room, shot.key),
      time: timeOf(shot.at)
    })
  })
  const closeGroup = () => {
    if (group) group.last = true
    group = null
  }
  for (const message of shown) {
    while (nextShot < shots.length && shots[nextShot].at <= message.at) {
      closeGroup()
      items.push(shotLine(shots[nextShot++]))
    }
    while (nextCall < calls.length && calls[nextCall].endedAt <= message.at) {
      closeGroup()
      items.push({ kind: 'call', key: 'call-' + calls[nextCall].id, call: calls[nextCall++] })
    }
    if (!previous || !sameDay(previous.at, message.at)) {
      closeGroup()
      items.push({ kind: 'day', key: 'day-' + message.id, label: dayLabel(message.at) })
    }
    if (joined && !joinedShown && message.at >= joined) {
      joinedShown = true
      closeGroup()
      items.push({
        kind: 'joined',
        key: 'joined',
        text: t('You joined · {day}, {time}', { day: dayLabel(joined), time: timeOf(joined) })
      })
    }
    if (message.id === room.newFrom) {
      closeGroup()
      items.push({ kind: 'new', key: 'new' })
    }
    const who = () => authorOf(room, message).name || t('Someone')
    if (message.joined) {
      closeGroup()
      if (joins && items.at(-1) === joins && message.at - previous.at <= JOINS_GAP) {
        joins.people.push(message)
        joins.words = t('{names} joined · {time}', { time: timeOf(joins.people[0].at) })
      } else {
        joins = {
          kind: 'people',
          key: message.id,
          people: [message],
          words: t('{name} joined · {time}', { time: timeOf(message.at) })
        }
        items.push(joins)
      }
      previous = message
      continue
    }
    if (message.left || message.removed) {
      closeGroup()
      const time = timeOf(message.at)
      items.push({
        kind: 'people',
        key: message.id,
        people: [message],
        words: message.left
          ? t('{name} left · {time}', { time })
          : message.mine
            ? t('You were removed · {time}', { time })
            : t('{name} was removed · {time}', { time })
      })
      previous = message
      continue
    }
    if (message.renamed !== undefined) {
      closeGroup()
      items.push({
        kind: 'line',
        key: message.id,
        text: t('{name} renamed the room to {room} · {time}', {
          name: who(),
          room: message.renamed,
          time: timeOf(message.at)
        })
      })
      previous = message
      continue
    }
    if (message.pictured !== undefined) {
      closeGroup()
      const words = { name: who(), time: timeOf(message.at) }
      items.push({
        kind: 'line',
        key: message.id,
        text:
          message.pictured === 'removed'
            ? t('{name} removed the room’s picture · {time}', words)
            : t('{name} changed the room’s picture · {time}', words)
      })
      previous = message
      continue
    }
    if (message.meeting) {
      closeGroup()
      items.push({ kind: 'meeting', key: message.id, message })
      previous = message
      continue
    }
    if (message.proposal && typeof message.proposal.id === 'string' && !message.deleted) {
      closeGroup()
      items.push({ kind: 'proposal', key: message.id, message })
      previous = message
      continue
    }
    const starts = !group || startsGroup(previous, message)
    if (starts) closeGroup()
    const row: Extract<Row, { kind: 'message' }> = {
      kind: 'message',
      key: message.id,
      message,
      first: starts,
      last: false,
      newestMine: message === myNewest
    }
    items.push(row)
    group = row
    previous = message
  }
  while (nextCall < calls.length) {
    closeGroup()
    items.push({ kind: 'call', key: 'call-' + calls[nextCall].id, call: calls[nextCall++] })
  }
  while (nextShot < shots.length) {
    closeGroup()
    items.push(shotLine(shots[nextShot++]))
  }
  for (const job of extra.files) {
    closeGroup()
    items.push({ kind: 'files', key: job.ref, job })
  }
  for (const item of extra.texts) {
    const message = {
      id: item.ref,
      from: '',
      mine: true,
      at: item.at,
      text: item.text,
      pending: true,
      failed: item.failed,
      ...item.extras,
      item
    }
    const starts = !group || !(group.message.mine && message.at - group.message.at < 5 * 60 * 1000)
    if (starts) closeGroup()
    const row: Extract<Row, { kind: 'message' }> = {
      kind: 'message',
      key: item.ref,
      message,
      first: starts,
      last: false,
      newestMine: false
    }
    items.push(row)
    group = row
  }
  closeGroup()
  const byId = new Map(room.history.map((message) => [message.id, message]))
  for (const item of items) {
    if (item.kind === 'message') item.look = lookOf(room, item.message, item.newestMine, byId)
  }
  const typing = typingText(room)
  if (typing) items.push({ kind: 'typing', key: 'typing', text: typing })
  if (shown.length === 0 && extra.texts.length === 0 && extra.files.length === 0) {
    items.push(
      room.refused
        ? {
            kind: 'empty',
            key: 'empty',
            title: room.broken
              ? t('This room couldn’t open on this device')
              : t('This room didn’t let this device in'),
            text: room.broken
              ? t(
                  'Capy tries again the next time it starts. Your other devices keep what they had of it.'
                )
              : t(
                  'Its owner or an admin keeps you out. Your other devices keep what they had of it.'
                )
          }
        : room.syncing && room.waiting
          ? {
              kind: 'empty',
              key: 'empty',
              title: t('Waiting for a member to let this device in…'),
              text: t('It opens here once a member who is online lets this phone in.')
            }
          : room.syncing && room.here
            ? {
                kind: 'empty',
                key: 'empty',
                title: t('Opening this room…'),
                text: t('What this phone has of it shows in a moment, then what’s new.')
              }
            : room.syncing
              ? {
                  kind: 'empty',
                  key: 'empty',
                  title: t('Bringing this room over'),
                  text: t(
                    'It comes from your other devices, with its whole history, as soon as someone in it is online.'
                  )
                }
              : {
                  kind: 'empty',
                  key: 'empty',
                  title: t('No messages yet'),
                  text: room.secure
                    ? t(
                        'Send the invite to the one you’re meeting. It works for an hour, and only while there’s a place.'
                      )
                    : t('Share the agenda, or copy the invite and bring people in.')
                }
    )
  }
  return items
}
