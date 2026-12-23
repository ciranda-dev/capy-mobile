import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  EMPTY_FOR,
  FRESH,
  callerOf,
  createRingRules,
  isHuddle,
  ringOutput
} from '../src/screens/call/lib/ringRules.ts'

function rules({ quieted = () => false }: { quieted?: (roomId: string) => boolean } = {}) {
  const clock = { now: 1_000_000 }
  const made = createRingRules({ now: () => clock.now, quieted })
  return { ...made, clock }
}

const ana = { key: 'ana', ms: 2000, me: false }
const bo = { key: 'bo', ms: 500, me: false }
const me = { key: 'me', ms: 100, me: true }

test('a call that just started rings once, and its end stops it', () => {
  const r = rules()
  r.changed('room', [ana], { here: false })
  const first = r.current()
  assert.equal(first?.roomId, 'room')
  assert.equal(first?.quiet, false)
  r.changed('room', [ana, bo], { here: false })
  assert.equal(r.current()?.id, first?.id, 'someone joining keeps the same ring')
  assert.equal(r.current()?.others.length, 2)
  r.changed('room', [], { here: false })
  assert.equal(r.current(), null)
})

test('declined, it never rings again for the same call, even after a short drop', () => {
  const r = rules()
  r.changed('room', [ana], { here: false })
  r.stop()
  r.changed('room', [], { here: false })
  r.clock.now += EMPTY_FOR - 1
  r.changed('room', [ana], { here: false })
  assert.equal(r.current(), null)
})

test('the next call in the room, after the last one was empty long enough, rings', () => {
  const r = rules()
  r.changed('room', [ana], { here: false })
  r.stop()
  r.changed('room', [], { here: false })
  r.clock.now += EMPTY_FOR
  r.changed('room', [ana], { here: false })
  assert.equal(r.current()?.quiet, false)
})

test('a call older than FRESH when first seen does not ring', () => {
  const r = rules()
  r.changed('room', [{ key: 'ana', ms: FRESH + 1 }], { here: false })
  assert.equal(r.current(), null)
})

test('Do not disturb or a muted room: nothing rings', () => {
  const r = rules({ quieted: (roomId) => roomId === 'muted' })
  r.changed('muted', [ana], { here: false })
  assert.equal(r.current(), null)
  r.changed('open', [ana], { here: false })
  assert.equal(r.current()?.roomId, 'open')
})

test('a call you are in on this phone never rings, and joining stops the ring', () => {
  const r = rules()
  r.changed('room', [ana], { here: false })
  assert.ok(r.current())
  r.changed('room', [ana, me], { here: true })
  assert.equal(r.current(), null)
  r.changed('room', [ana], { here: false })
  assert.equal(r.current(), null, 'leaving it does not make it ring')
})

test('15.16: your call on another device never rings here; the card is quiet', () => {
  const r = rules()
  r.changed('room', [ana], { here: false, mine: 1 })
  const card = r.current()
  assert.equal(card?.quiet, true)
  r.changed('room', [ana, bo], { here: false, mine: 1 })
  assert.equal(r.current()?.id, card?.id)
  r.changed('room', [ana, bo], { here: false, mine: 0 })
  assert.equal(r.current(), null, 'the card goes when that device leaves')
  r.changed('room', [ana, bo], { here: false, mine: 0 })
  assert.equal(r.current(), null, 'and the call does not ring after it')
})

test('15.16: a call that started on another device of yours, alone, says so quietly', () => {
  const r = rules()
  r.changed('room', [], { here: false, mine: 1 })
  assert.equal(r.current()?.quiet, true)
  assert.equal(r.current()?.others.length, 0)
})

test('15.16: a ring answered on another device turns into the quiet card', () => {
  const r = rules()
  r.changed('room', [ana], { here: false })
  const ring = r.current()
  assert.equal(ring?.quiet, false)
  r.changed('room', [ana], { here: false, mine: 1 })
  const card = r.current()
  assert.equal(card?.quiet, true)
  assert.notEqual(card?.id, ring?.id, 'a new id: the ring sound stops')
})

test('15.16: a muted room shows no quiet card either, unless it rang first', () => {
  const r = rules({ quieted: () => true })
  r.changed('room', [ana], { here: false, mine: 1 })
  assert.equal(r.current(), null)
})

test('a quiet card gives way to another room that rings', () => {
  const r = rules()
  r.changed('mine', [ana], { here: false, mine: 1 })
  assert.equal(r.current()?.quiet, true)
  r.changed('other', [bo], { here: false })
  assert.equal(r.current()?.roomId, 'other')
  assert.equal(r.current()?.quiet, false)
})

test('one ring at a time: a second room calling meanwhile does not take over', () => {
  const r = rules()
  r.changed('a', [ana], { here: false })
  r.changed('b', [bo], { here: false })
  assert.equal(r.current()?.roomId, 'a')
})

test('reset forgets every call', () => {
  const r = rules()
  r.changed('room', [ana], { here: false })
  r.reset()
  assert.equal(r.current(), null)
  r.changed('room', [ana], { here: false })
  assert.equal(r.current()?.roomId, 'room')
})

test('a call is a huddle when anyone in it says so', () => {
  assert.equal(isHuddle([ana, bo]), false)
  assert.equal(isHuddle([ana, { ...bo, huddle: true }]), true)
  assert.equal(isHuddle([]), false)
})

test('a huddle never rings, nor after more people drop in', () => {
  const r = rules()
  r.changed('room', [{ ...ana, huddle: true }], { here: false })
  assert.equal(r.current(), null)
  r.changed(
    'room',
    [
      { ...ana, huddle: true },
      { ...bo, huddle: true }
    ],
    { here: false }
  )
  assert.equal(r.current(), null)
})

test('a ringing call that turns into a huddle stops ringing', () => {
  const r = rules()
  r.changed('room', [ana], { here: false })
  assert.equal(r.current()?.quiet, false)
  r.changed('room', [ana, { ...bo, huddle: true }], { here: false })
  assert.equal(r.current(), null)
})

test('a huddle on another device of yours still shows the quiet card', () => {
  const r = rules()
  r.changed('room', [{ ...ana, huddle: true }], { here: false, mine: 1 })
  assert.equal(r.current()?.quiet, true)
})

test('a huddle that loses its flag without emptying does not start ringing', () => {
  const r = rules()
  r.changed('room', [{ ...ana, huddle: true }], { here: false })
  r.changed('room', [bo], { here: false })
  assert.equal(r.current(), null)
})

test('a call after a huddle has emptied rings again', () => {
  const r = rules()
  r.changed('room', [{ ...ana, huddle: true }], { here: false })
  r.changed('room', [], { here: false })
  r.clock.now += EMPTY_FOR
  r.changed('room', [ana], { here: false })
  assert.equal(r.current()?.quiet, false)
})

test('the caller is whoever has been in the call longest', () => {
  assert.equal(callerOf([bo, ana]).key, 'ana')
})

test('what a ring may do: quiet and Busy make nothing, Sound off only vibrates', () => {
  assert.deepEqual(ringOutput({ quiet: true, sound: true, busy: false }), {
    sound: false,
    vibrate: false
  })
  assert.deepEqual(ringOutput({ quiet: false, sound: true, busy: true }), {
    sound: false,
    vibrate: false
  })
  assert.deepEqual(ringOutput({ quiet: false, sound: false, busy: false }), {
    sound: false,
    vibrate: true
  })
  assert.deepEqual(ringOutput({ quiet: false, sound: true, busy: false }), {
    sound: true,
    vibrate: true
  })
})
