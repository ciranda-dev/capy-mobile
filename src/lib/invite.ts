// The room invite in a scanned QR code or a pasted text, by the desktop's own rules (its join
// dialog, renderer/js/views/chat/newroom.js check()): spaces and line breaks dropped, lower case,
// only z32's letters and digits, and 106 characters (a blind-pairing invite) or 112 (a secure
// room's, which also says when it expires). The worker checks it again (workers/lib/rules.js) and
// blind-pairing the rest.
//
// What a QR code carries: the desktop and this app both draw the bare invite ('get-invite-qr',
// workers/lib/qr.js), the text Copy invite and Share give too. No capy:// link for an invite exists
// yet (the desktop's electron/main.js handleDeepLink only logs one, 15.3), but a code or a text
// that holds one is read all the same, so nothing here changes the day one does: the invite is
// the link's `invite` parameter, else the last part of its path (capy://join/<invite>,
// capy://<invite>), else its fragment.
//
// API (pure: no React, no worker)
//   parseInvite(text)  → string | null
//       the invite a scanned or pasted text holds, ready for 'join-room'; null when it holds none
//   checkInvite(text)  → { invite, value, state, count, total }
//       the same, for a field's hint as the desktop words it:
//         'empty'     nothing typed                 → "Capy invites are 106 letters and digits."
//         'alphabet'  a character z32 never uses   → "That isn't a Capy invite: it has characters
//                                                     invites never use."
//         'length'    z32, but not 106 or 112 long → "{count} of {total} characters. Check you
//                                                     copied all of it."
//         'ok'        an invite                    → "Looks like an invite."
//       value is the invite as read so far (tidy, out of its link; '' for a link that holds none,
//       which is 'alphabet'), count its length, and total the length it should have (112 once
//       it's longer than 106)
//   tidyInvite(text)   → string    spaces dropped, lower case (the desktop's own tidy)
//   isInvite(value)    → boolean   a tidy value of 106 or 112 z32 characters
//   inviteButton(card, { joining, joined, listed }) → what a message's invite card's button does
//   INVITE_LENGTH, SECURE_LENGTH, Z32

export const INVITE_LENGTH = 106 // blind-pairing invites are 106 characters of z32
export const SECURE_LENGTH = 112 // a secure room's (6.3) also says when it expires
export const Z32 = /^[ybndrfg8ejkmcpqxot1uwisza345h769]*$/

const SCHEME = 'capy:'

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
  const link = tidy.startsWith(SCHEME)
  const value = link ? fromLink(tidy) : tidy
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

// A message's room invite, as the worker's views carry it (room: when this identity is in that room)
export type InviteCard = {
  invite: string
  secure: boolean
  name?: string
  photo?: string
  room?: string
}

type InviteButton = { kind: 'open'; roomId: string } | { kind: 'joining' } | { kind: 'join' }

// joined is the room a join of this invite from this phone ended in; listed, whether a room is on
// the rooms list (one left since is not)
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

// 1.0.12 (16.1): capy://device/<invite> is no room's: it adds a device to an account, from the
// device that keeps the 24 words. It never fills the Join screen (a device link holds no room
// invite here); onboarding's Link to my account reads it (deviceLinkOf), and the worker checks it
// again (capy-worker's link.js). The desktop's renderer/js/invite.js, the same rules
export const DEVICE_LINK = SCHEME + '//device/'
const MAX_TEXT = 4096 // longer than any link; more is no invite (the desktop's)

// The device link in a pasted or scanned text, tidied (spaces dropped, lower case), or null
export function deviceLinkOf(text: unknown): string | null {
  if (typeof text !== 'string' || text.length > MAX_TEXT) return null
  const tidy = tidyInvite(text).replace(/\/+$/, '')
  if (!tidy.startsWith(DEVICE_LINK)) return null
  return isInvite(tidy.slice(DEVICE_LINK.length)) ? tidy : null
}

// Whether a text is a device link's start, whatever follows (a link cut short is still one)
export function isDeviceLink(text: unknown): boolean {
  return typeof text === 'string' && tidyInvite(text.slice(0, MAX_TEXT)).startsWith(DEVICE_LINK)
}

// The invite in a capy:// link (already tidy): its `invite` parameter as it is (a cut one still
// says how long it is), else the last part of its path that is an invite, else its fragment when
// it is one; '' when the link holds none (a device link holds none)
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

// A part of a link with its %xx and + read; one that can't be read stays as it is
function decoded(part: string): string {
  try {
    return decodeURIComponent(part.replace(/\+/g, ' ')).replace(/\s+/g, '').toLowerCase()
  } catch {
    return part
  }
}
