export const INVITE_LENGTH = 106
export const SECURE_LENGTH = 112
export const Z32 = /^[ybndrfg8ejkmcpqxot1uwisza345h769]*$/

const SCHEME = 'capy:'
const WEB_LINK = /^https:\/\/capy\.ciranda\.dev\/join(?=[/?#]|$)/

export type InviteState = 'empty' | 'alphabet' | 'length' | 'ok'

export type InviteCheck = {
  invite: string | null
  value: string
  state: InviteState
  count: number
  total: number
}

export function tidyInvite(text: string): string {
  return text.replace(/\s+/g, '').toLowerCase()
}

export function isInvite(value: string): boolean {
  return (value.length === INVITE_LENGTH || value.length === SECURE_LENGTH) && Z32.test(value)
}

export function parseInvite(text: unknown): string | null {
  return checkInvite(text).invite
}

export function checkInvite(text: unknown): InviteCheck {
  const tidy = tidyInvite(typeof text === 'string' ? text : '')
  const value = tidy.startsWith(SCHEME)
    ? fromLink(tidy)
    : WEB_LINK.test(tidy)
      ? fromLink(SCHEME + '//join' + tidy.replace(WEB_LINK, ''))
      : tidy
  const count = value.length
  const total = count > INVITE_LENGTH ? SECURE_LENGTH : INVITE_LENGTH
  const state: InviteState = !tidy
    ? 'empty'
    : !value || !Z32.test(value)
      ? 'alphabet'
      : isInvite(value)
        ? 'ok'
        : 'length'
  return { invite: state === 'ok' ? value : null, value, state, count, total }
}

export type InviteCard = {
  invite: string
  secure: boolean
  name?: string
  photo?: string
  room?: string
}

type InviteButton = { kind: 'open'; roomId: string } | { kind: 'joining' } | { kind: 'join' }

export function inviteButton(
  card: InviteCard,
  {
    joining,
    joined,
    listed
  }: { joining: string | null; joined?: string; listed: (id: string) => boolean }
): InviteButton {
  const roomId = [card.room, joined].find((id) => id !== undefined && listed(id))
  if (roomId) return { kind: 'open', roomId }
  return joining === card.invite ? { kind: 'joining' } : { kind: 'join' }
}

export const DEVICE_LINK = SCHEME + '//device/'
const MAX_TEXT = 4096

export function deviceLinkOf(text: unknown): string | null {
  if (typeof text !== 'string' || text.length > MAX_TEXT) return null
  const tidy = tidyInvite(text).replace(/\/+$/, '')
  if (!tidy.startsWith(DEVICE_LINK)) return null
  return isInvite(tidy.slice(DEVICE_LINK.length)) ? tidy : null
}

export const CONTACT_LINK = SCHEME + '//contact/'
const CONTACT_KEY = 52
const HEX_KEY = /^[0-9a-f]{64}$/

export function contactLinkOf(text: unknown): string | null {
  if (typeof text !== 'string' || text.length > MAX_TEXT) return null
  const tidy = tidyInvite(text).replace(/\/+$/, '')
  if (!tidy.startsWith(CONTACT_LINK)) return null
  const [key, secret, ...rest] = tidy.slice(CONTACT_LINK.length).split('/')
  if (rest.length > 0 || (secret !== undefined && !isZ32Key(secret))) return null
  return isZ32Key(key) || HEX_KEY.test(key) ? tidy : null
}

const isZ32Key = (text: string) => text.length === CONTACT_KEY && Z32.test(text)

export function isDeviceLink(text: unknown): boolean {
  return typeof text === 'string' && tidyInvite(text.slice(0, MAX_TEXT)).startsWith(DEVICE_LINK)
}

function fromLink(tidy: string): string {
  if (tidy.startsWith(DEVICE_LINK)) return ''
  let rest = tidy.slice(SCHEME.length).replace(/^\/+/, '')
  let fragment = ''
  const hash = rest.indexOf('#')
  if (hash !== -1) {
    fragment = decoded(rest.slice(hash + 1))
    rest = rest.slice(0, hash)
  }
  const ask = rest.indexOf('?')
  const query = ask === -1 ? '' : rest.slice(ask + 1)
  const path = ask === -1 ? rest : rest.slice(0, ask)
  for (const pair of query.split('&')) {
    const equals = pair.indexOf('=')
    if (equals === -1) continue
    if (decoded(pair.slice(0, equals)) === 'invite') return decoded(pair.slice(equals + 1))
  }
  const parts = path.split('/').filter(Boolean).map(decoded)
  const found = [...parts].reverse().find(isInvite)
  if (found) return found
  return isInvite(fragment) ? fragment : ''
}

function decoded(part: string): string {
  try {
    return decodeURIComponent(part.replace(/\+/g, ' ')).replace(/\s+/g, '').toLowerCase()
  } catch {
    return part
  }
}
