// The number on the home-screen icon (src/lib/badge.ts, 0.0.4 item 20): every listed room's unread
// messages, a muted room only its mentions, a secure room nothing, none when all is read, and never
// past what a launcher shows; and (0.0.5) how each platform carries that one count where the app's
// JavaScript can't set it: on Android the numbers the rooms' notifications carry, which Android's
// launchers add up, and on iOS what a closed iPhone's Notification Service Extension does to it for
// each push, until the app sets the exact count again. Run with `npm run test:unit`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_BADGE,
  badgeAfterPush,
  badgeCount,
  carry,
  countOf,
  type BadgeRoom,
  type Notice
} from '../src/lib/badge.ts'

const room = (over: Partial<BadgeRoom> = {}): BadgeRoom => ({
  listed: true,
  secure: false,
  muted: false,
  unread: 0,
  mentions: 0,
  ...over
})

test('nothing unread, nothing on the icon', () => {
  assert.equal(badgeCount([]), 0)
  assert.equal(badgeCount([room(), room()]), 0)
})

test('the unread messages of every room add up', () => {
  assert.equal(badgeCount([room({ unread: 3 }), room({ unread: 2, mentions: 1 })]), 5)
})

test('a muted room counts only the messages that mention you', () => {
  assert.equal(badgeCount([room({ muted: true, unread: 7 })]), 0)
  assert.equal(badgeCount([room({ muted: true, unread: 7, mentions: 2 })]), 2)
  assert.equal(badgeCount([room({ muted: true, unread: 7, mentions: 2 }), room({ unread: 1 })]), 3)
})

test('a secure room puts nothing on the icon', () => {
  assert.equal(badgeCount([room({ secure: true, unread: 4, mentions: 4 })]), 0)
})

test('a room not on the list yet counts nothing', () => {
  assert.equal(badgeCount([room({ listed: false, unread: 4 })]), 0)
})

test('all read again: the icon clears', () => {
  const rooms = [room({ unread: 2 }), room({ unread: 1 })]
  assert.equal(badgeCount(rooms), 3)
  for (const one of rooms) one.unread = 0
  assert.equal(badgeCount(rooms), 0)
})

test('never past what a launcher shows, never below zero', () => {
  assert.equal(badgeCount([room({ unread: 5000 })]), MAX_BADGE)
  assert.equal(badgeCount([room({ unread: -3 }), room({ muted: true, mentions: -1 })]), 0)
})

test('what each room adds is what the icon adds up', () => {
  assert.equal(countOf(room({ unread: 3, mentions: 1 })), 3)
  assert.equal(countOf(room({ muted: true, unread: 3, mentions: 1 })), 1)
  assert.equal(countOf(room({ secure: true, unread: 3 })), 0)
  assert.equal(countOf(room({ listed: false, unread: 3 })), 0)
})

// Android's launchers (8.0+) add up the numbers of an app's notifications on a badge channel, each
// counting 1 unless it says its own (Launcher3's NotificationKeyData: max(1, number))
const launcher = (numbers: Map<string, number>) =>
  Math.min(
    MAX_BADGE,
    [...numbers.values()].reduce((sum, n) => sum + Math.max(1, n), 0)
  )
const notice = (id: string, own: number, number = 0, fresh = false): Notice => ({
  id,
  own,
  number,
  fresh
})

test('the first notification after Capy left the front carries the whole count', () => {
  // three messages in Design; Ops still had 4 unread from before (on screen then: no notification)
  const plan = carry(7, [notice('design', 3, 0, true)])
  assert.deepEqual([...plan.numbers], [['design', 7]])
  assert.deepEqual(plan.again, [])
  assert.deepEqual(plan.gone, [])
  assert.equal(launcher(plan.numbers), 7)
})

test('each room carries its own count, and a new message moves nothing else', () => {
  // Design carries its 3 and Ops's 4; two messages in Bugs
  let plan = carry(9, [notice('design', 3, 7), notice('bugs', 2, 0, true)])
  assert.deepEqual(
    [...plan.numbers],
    [
      ['design', 7],
      ['bugs', 2]
    ]
  )
  assert.deepEqual(plan.again, [], 'Design keeps what it carries: nothing posted again')
  assert.equal(launcher(plan.numbers), 9)
  // one more in Design: posted with its alert, still carrying the rest
  plan = carry(10, [notice('bugs', 2, 2), notice('design', 4, 7, true)])
  assert.deepEqual(plan.numbers.get('design'), 8)
  assert.deepEqual(plan.numbers.get('bugs'), 2)
  assert.deepEqual(plan.again, [])
  assert.equal(launcher(plan.numbers), 10)
})

test('nothing to carry: each notification says its own room', () => {
  const plan = carry(5, [notice('a', 3, 0, true), notice('b', 2, 0, true)])
  assert.deepEqual(
    [...plan.numbers],
    [
      ['a', 3],
      ['b', 2]
    ]
  )
  assert.equal(launcher(plan.numbers), 5)
})

test("a muted room's mention rides on a notification, posted again silently", () => {
  // A is up with 3; a mention in a muted room adds 1 with no notification of its own
  const plan = carry(4, [notice('a', 3, 3)])
  assert.deepEqual([...plan.numbers], [['a', 4]])
  assert.deepEqual(plan.again, ['a'])
  assert.equal(launcher(plan.numbers), 4)
})

test('a room read on another device: its notification goes, the others keep the count', () => {
  // B is read; A carries its 1 and the 4 of a room still unread from before Capy left the front
  let plan = carry(5, [notice('a', 1, 5), notice('b', 0, 2)])
  assert.deepEqual(plan.gone, ['b'])
  assert.deepEqual([...plan.numbers], [['a', 5]])
  assert.deepEqual(plan.again, [])
  // the room A carried is read: A drops to its own
  plan = carry(1, [notice('a', 1, 5)])
  assert.deepEqual([...plan.numbers], [['a', 1]])
  assert.deepEqual(plan.again, ['a'])
  // the room that carries is read: the newest left takes the rest
  plan = carry(6, [notice('a', 0, 5), notice('b', 2, 2), notice('c', 1, 1)])
  assert.deepEqual(plan.gone, ['a'])
  assert.deepEqual(
    [...plan.numbers],
    [
      ['b', 2],
      ['c', 4]
    ]
  )
  assert.deepEqual(plan.again, ['c'])
  assert.equal(launcher(plan.numbers), 6)
})

test('all read: every notification goes', () => {
  const plan = carry(0, [notice('a', 0, 3), notice('b', 0, 1)])
  assert.deepEqual(plan.gone, ['a', 'b'])
  assert.equal(plan.numbers.size, 0)
  assert.deepEqual(plan.again, [])
})

test('a secure room or a muted one never has a notification to carry', () => {
  // only rooms whose notifications are up or posted now are in the plan: none up, nothing shows
  const plan = carry(2, [])
  assert.equal(plan.numbers.size, 0)
  assert.deepEqual(plan.gone, [])
})

test('the numbers never add up past what a launcher shows', () => {
  const plan = carry(MAX_BADGE, [notice('a', 600, 0, true), notice('b', 600, 0, true)])
  assert.deepEqual(
    [...plan.numbers],
    [
      ['a', 600],
      ['b', 600]
    ]
  )
  assert.equal(launcher(plan.numbers), MAX_BADGE)
})

// NotificationService.swift's Badge.after, the same rule
test('a push that counts adds one to what the app last set', () => {
  assert.equal(badgeAfterPush(0, true), 1)
  assert.equal(badgeAfterPush(4, true), 5)
  assert.equal(badgeAfterPush(MAX_BADGE, true), MAX_BADGE, 'never past what a launcher shows')
})

test("a push that doesn't count, or nothing written yet, leaves the icon as it is", () => {
  assert.equal(badgeAfterPush(4, false), null, 'a call that starts, a topic the table lacks')
  assert.equal(badgeAfterPush(null, true), null, 'the app not opened since this build')
  assert.equal(badgeAfterPush(-1, true), null)
  assert.equal(badgeAfterPush(2.5, true), null)
})

// What the icon shows through a night with Capy closed: the app's exact count, one more per push
// that counts, and the exact count again (lower or higher) once Capy runs, the base of what follows
test('closed, the pushes count up from the exact count; open, the exact count comes back', () => {
  let stored: number | null = badgeCount([room({ unread: 2 }), room({ muted: true, unread: 5 })])
  let icon = stored
  assert.equal(icon, 2)
  for (const counts of [true, true, false, true]) {
    const next = badgeAfterPush(stored, counts)
    if (next === null) continue // content.badge nil: the icon stays
    stored = next
    icon = next
  }
  assert.equal(icon, 5, 'three pushes of messages, one of a call')
  // Capy opens and counts what the rooms hold: a push was a burst of several messages, and a room
  // was read on the laptop meanwhile
  stored = icon = badgeCount([room({ unread: 4 }), room({ unread: 0 })])
  assert.equal(icon, 4)
  assert.equal(badgeAfterPush(stored, true), 5, 'the next push adds to the exact count')
})

// Both platforms start from the one count of badgeCount: Android's notifications share it out
// exactly, and a closed iPhone's next push adds one to it; neither goes past what a launcher shows
test("Android's notifications and iOS's pushes carry the same count", () => {
  // the rooms, and on Android the notifications up (each with what it carries) then the one posted
  // now: a muted room's mention, a secure room, a room not on the list and one unread from before
  // Capy left the front have none of their own
  const cases: [BadgeRoom[], Notice[]][] = [
    [
      [room({ unread: 2 }), room({ unread: 3 }), room({ muted: true, unread: 9, mentions: 1 })],
      [notice('a', 2, 2), notice('b', 3, 0, true)]
    ],
    [
      [room({ unread: 4 }), room({ secure: true, unread: 6 }), room({ listed: false, unread: 2 })],
      [notice('a', 4, 0, true)]
    ],
    [[room({ unread: 1 }), room({ unread: 5 })], [notice('b', 5, 0, true)]],
    [[room({ unread: MAX_BADGE })], [notice('a', MAX_BADGE, 0, true)]]
  ]
  for (const [rooms, notices] of cases) {
    const total = badgeCount(rooms)
    for (const one of notices) assert.equal(one.own, countOf(rooms[one.id === 'a' ? 0 : 1]))
    assert.equal(launcher(carry(total, notices).numbers), total, 'Android: what the launcher adds')
    assert.equal(badgeAfterPush(total, true), Math.min(total + 1, MAX_BADGE), 'iOS: one more')
    assert.equal(badgeAfterPush(total, false), null, "iOS: a push that doesn't count")
  }
})
