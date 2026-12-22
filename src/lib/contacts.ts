import type { InviteCard } from './invite'

const KEY = /^[0-9a-f]{64}$/

export type ContactState = 'mutual' | 'sent' | 'asked' | null

export type Contact = {
  key: string
  tag: string
  name: string
  look: number
  photo: string | null
  blocked: boolean
  saved: boolean
  state: ContactState
  nickname: string
  note: string
  rooms: { id: string; name: string }[]
  orgs: string[]
  online: boolean
  presence: 'active' | 'away' | 'busy' | null
  direct: string | null
  adding: string[]
}

export type Offer = {
  id: string
  kind: 'contact' | 'dm' | 'room'
  at: number
  from: { key: string; name: string }
  text: string
  invite: InviteCard | null
}

const STATES = ['mutual', 'sent', 'asked']
const KINDS = ['contact', 'dm', 'room']

const text = (value: unknown) => (typeof value === 'string' ? value : '')
const texts = (value: unknown) =>
  Array.isArray(value) ? value.filter((item) => typeof item === 'string') : []

export function contactsOf(value: unknown): Contact[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item) => !!item && typeof item === 'object' && KEY.test(item.key))
    .map((item) => ({
      key: item.key,
      tag: text(item.tag) || item.key.slice(0, 4),
      name: text(item.name),
      look: Number.isInteger(item.look) ? item.look : 0,
      photo: typeof item.photo === 'string' ? item.photo : null,
      blocked: item.blocked === true,
      saved: item.saved === true,
      state: STATES.includes(item.state) ? item.state : null,
      nickname: text(item.nickname),
      note: text(item.note),
      rooms: Array.isArray(item.rooms)
        ? item.rooms
            .filter((room: any) => room && typeof room.id === 'string')
            .map((room: any) => ({ id: room.id, name: text(room.name) }))
        : [],
      orgs: texts(item.orgs),
      online: item.online === true,
      presence: ['active', 'away', 'busy'].includes(item.presence) ? item.presence : null,
      direct: typeof item.direct === 'string' ? item.direct : null,
      adding: texts(item.adding)
    }))
}

export function offersOf(value: unknown): Offer[] {
  if (!Array.isArray(value)) return []
  return value
    .filter(
      (item) =>
        !!item &&
        typeof item.id === 'string' &&
        KINDS.includes(item.kind) &&
        KEY.test(item.from?.key) &&
        (item.kind !== 'room' || typeof item.invite?.invite === 'string')
    )
    .map((item) => ({
      id: item.id,
      kind: item.kind,
      at: Number.isFinite(item.at) ? item.at : 0,
      from: { key: item.from.key, name: text(item.from.name) },
      text: text(item.text),
      invite:
        typeof item.invite?.invite === 'string'
          ? {
              invite: item.invite.invite,
              secure: item.invite.secure === true,
              name: text(item.invite.name) || undefined,
              photo: text(item.invite.photo) || undefined
            }
          : null
    }))
}

export function shownName(contact: Pick<Contact, 'nickname' | 'name' | 'tag'>) {
  return contact.nickname || contact.name || contact.tag
}

export function placeOf(contact: Pick<Contact, 'rooms' | 'orgs'>) {
  return contact.rooms.length > 0
    ? contact.rooms.map((room) => room.name).join(', ')
    : contact.orgs.join(', ')
}

const byName = (a: Contact, b: Contact) =>
  shownName(a).localeCompare(shownName(b)) || a.key.localeCompare(b.key)

export function matchesQuery(contact: Pick<Contact, 'name' | 'nickname' | 'tag'>, query: string) {
  const words = query.trim().toLowerCase()
  return (
    !words ||
    contact.name.toLowerCase().includes(words) ||
    contact.nickname.toLowerCase().includes(words) ||
    contact.tag.toLowerCase().startsWith(words)
  )
}

export function peopleSections(contacts: Contact[], query = '') {
  const shown = contacts
    .filter((contact) => !contact.blocked && matchesQuery(contact, query))
    .sort(byName)
  return {
    contacts: shown.filter((contact) => contact.state === 'mutual'),
    sent: shown.filter((contact) => contact.state === 'sent'),
    people: shown.filter(
      (contact) => !contact.state && (contact.rooms.length > 0 || contact.orgs.length > 0)
    )
  }
}

export function addableTo(contacts: Contact[] | null, inRoom: Set<string>, roomId: string) {
  return (contacts || [])
    .filter(
      (contact) =>
        (contact.state === 'mutual' || contact.orgs.length > 0) &&
        !contact.blocked &&
        !inRoom.has(contact.key) &&
        !contact.adding.includes(roomId)
    )
    .sort(byName)
}
