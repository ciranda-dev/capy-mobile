import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  addableTo,
  contactsOf,
  offersOf,
  matchesQuery,
  peopleSections,
  placeOf,
  shownName
} from '../src/lib/contacts.ts'
import { contactLinkOf, parseInvite } from '../src/lib/invite.ts'

const key = (n: number) => String(n).padStart(2, '0').repeat(32)
const person = (n: number, fields: Record<string, unknown> = {}) => ({
  key: key(n),
  tag: key(n).slice(0, 4),
  name: 'Person ' + n,
  rooms: [],
  ...fields
})
const keys = (items: { key: string }[]) => items.map((item) => item.key)
const room = { id: 'r', name: 'Team' }

test('the worker’s list reads with defaults, and odd entries are dropped', () => {
  const list = contactsOf([
    person(1, {
      saved: true,
      state: 'mutual',
      nickname: 'Bia',
      online: true,
      presence: 'away',
      adding: ['r1', 7]
    }),
    person(2, {
      saved: 'yes',
      look: 'x',
      direct: 5,
      orgs: ['Acme', 3],
      tag: '',
      rooms: [{ id: 'r', name: null }, { id: 7 }, null]
    }),
    { key: 'not-a-key', name: 'Nobody' },
    null,
    'text'
  ])
  assert.equal(list.length, 2)
  assert.deepEqual(
    [list[0].saved, list[0].state, list[0].nickname, list[0].presence, list[0].adding],
    [true, 'mutual', 'Bia', 'away', ['r1']]
  )
  assert.deepEqual(
    [list[1].saved, list[1].state, list[1].look, list[1].direct, list[1].orgs, list[1].tag],
    [false, null, 0, null, ['Acme'], '0202']
  )
  assert.deepEqual(list[1].rooms, [{ id: 'r', name: '' }])
  assert.deepEqual(contactsOf({ contacts: [] }), [])
})

test('the nickname comes first, then the name, then the tag', () => {
  assert.equal(shownName({ nickname: 'Bia', name: 'Beatriz', tag: 'ab12' }), 'Bia')
  assert.equal(shownName({ nickname: '', name: 'Beatriz', tag: 'ab12' }), 'Beatriz')
  assert.equal(shownName({ nickname: '', name: '', tag: 'ab12' }), 'ab12')
})

test('a shared room is the line, else the organization', () => {
  assert.equal(
    placeOf({ rooms: [room, { id: 's', name: 'Sales' }], orgs: ['Acme'] }),
    'Team, Sales'
  )
  assert.equal(placeOf({ rooms: [], orgs: ['Acme'] }), 'Acme')
})

test('contacts, then sent requests, then people you share a room or an organization with', () => {
  const list = contactsOf([
    person(1, { state: 'mutual', saved: true, name: 'Bia' }),
    person(2, { state: 'mutual', saved: true, name: 'Zé', nickname: 'Ana' }),
    person(3, { rooms: [room] }),
    person(4, { orgs: ['Acme'], name: '' }),
    person(5),
    person(6, { state: 'mutual', blocked: true }),
    person(7, { rooms: [room], blocked: true }),
    person(8, { state: 'sent', saved: true, rooms: [room] }),
    person(9, { state: 'asked', rooms: [room] }),
    person(10, { state: 'friend', rooms: [room] })
  ])
  const sections = peopleSections(list)
  assert.deepEqual(sections.contacts.map(shownName), ['Ana', 'Bia'], 'by the shown name')
  assert.deepEqual(keys(sections.sent), [key(8)])
  assert.deepEqual(
    keys(sections.people),
    [key(4), key(10), key(3)],
    'someone who asked you is in Requests, an unknown state is no contact'
  )
})

test('search matches the name, the nickname or the start of the tag', () => {
  const list = contactsOf([
    person(1, { state: 'mutual', name: 'Ana Souza' }),
    person(2, { state: 'mutual', name: 'Bruno', nickname: 'Primo' }),
    person(3, { rooms: [room], name: 'Carla' })
  ])
  assert.deepEqual(keys(peopleSections(list, ' souza ').contacts), [key(1)])
  assert.deepEqual(keys(peopleSections(list, 'prim').contacts), [key(2)])
  assert.deepEqual(keys(peopleSections(list, '0303').people), [key(3)])
})

test('one search for People and Add people: name, nickname, start of the tag', () => {
  const bia = { name: 'Beatriz Souza', nickname: 'Bia', tag: 'ab12' }
  assert.equal(matchesQuery(bia, ''), true)
  assert.equal(matchesQuery(bia, '  souza '), true)
  assert.equal(matchesQuery(bia, 'BI'), true)
  assert.equal(matchesQuery(bia, 'ab'), true)
  assert.equal(matchesQuery(bia, 'b12'), false, 'the tag only from its start')
  assert.equal(matchesQuery(bia, 'carla'), false)
})

test('contacts and organization people outside the room can be added to it', () => {
  const list = contactsOf([
    person(1, { state: 'mutual' }),
    person(2, { state: 'mutual' }),
    person(3, { rooms: [room], saved: true, state: 'sent' }),
    person(4, { state: 'mutual', blocked: true }),
    person(5, { orgs: ['Acme'] }),
    person(6, { state: 'asked' })
  ])
  assert.deepEqual(keys(addableTo(list, new Set([key(2)]), 'r')), [key(1), key(5)])
  assert.deepEqual(addableTo(null, new Set(), 'r'), [])
  const invited = contactsOf([person(1, { state: 'mutual', adding: ['r'] })])
  assert.deepEqual(addableTo(invited, new Set(), 'r'), [], 'an invite is already on its way')
  assert.equal(addableTo(invited, new Set(), 's').length, 1)
})

test('offers read, and broken ones are dropped', () => {
  const invite = { invite: 'x'.repeat(52), secure: false, name: 'Design' }
  const offers = offersOf([
    { id: 'a', kind: 'dm', at: 5, from: { key: key(1), name: 'Bia' }, text: 'Oi, tudo bem?' },
    { id: 'b', kind: 'room', from: { key: key(2) }, invite: { ...invite, secure: 1 } },
    { id: 'c', kind: 'call', from: { key: key(3) }, invite },
    { id: 'd', kind: 'dm', from: { key: 'nope' } },
    { id: 'e', kind: 'room', from: { key: key(4) } },
    { id: 'f', kind: 'contact', from: { key: key(5), name: 'Caio' }, text: 7 }
  ])
  assert.deepEqual(
    offers.map((offer) => [offer.id, offer.kind, offer.at, offer.from.name, offer.text]),
    [
      ['a', 'dm', 5, 'Bia', 'Oi, tudo bem?'],
      ['b', 'room', 0, '', ''],
      ['f', 'contact', 0, 'Caio', '']
    ]
  )
  assert.equal(offers[0].invite, null)
  assert.deepEqual([offers[1].invite?.name, offers[1].invite?.secure], ['Design', false])
  assert.deepEqual(offersOf(null), [])
})

test('a contact link reads, and is no room invite', () => {
  const z32 = 'y'.repeat(52)
  assert.equal(contactLinkOf('capy://contact/' + z32), 'capy://contact/' + z32)
  assert.equal(
    contactLinkOf('  CAPY://CONTACT/' + z32.toUpperCase() + '/ '),
    'capy://contact/' + z32
  )
  const hex = 'ab'.repeat(32)
  assert.equal(contactLinkOf('capy://contact/' + hex.toUpperCase()), 'capy://contact/' + hex)
  assert.equal(contactLinkOf('capy://contact/' + hex.slice(2)), null, 'hex too short')
  const secret = 'o'.repeat(52)
  assert.equal(
    contactLinkOf(' capy://contact/' + z32 + '/' + secret + '/'),
    'capy://contact/' + z32 + '/' + secret,
    'with the secret that finds their devices'
  )
  assert.equal(contactLinkOf('capy://contact/' + z32 + '/' + secret.slice(1)), null)
  assert.equal(contactLinkOf('capy://contact/' + z32 + '/' + secret + '/' + secret), null)
  assert.equal(contactLinkOf('capy://contact/' + z32.slice(1)), null, 'too short')
  assert.equal(contactLinkOf('capy://contact/' + 'l'.repeat(52)), null, 'not z32')
  assert.equal(contactLinkOf('capy://device/' + z32), null)
  assert.equal(contactLinkOf(42), null)
  assert.equal(parseInvite('capy://contact/' + z32), null)
})
