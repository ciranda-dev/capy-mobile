import test from 'node:test'
import assert from 'node:assert/strict'
import {
  countsOnIcon,
  createNotices,
  diffTopics,
  isTopics,
  MAX_TOPICS,
  messagesChannelOf,
  noticeOf,
  postsNotice,
  tableOf,
  wantedTopics,
  type RoomFacts
} from '../src/push/rules.ts'

const hex = (n: number) => n.toString(16).padStart(64, '0')
const rooms = new Map<string, RoomFacts>([
  ['r1', { name: 'Design', muted: false, secure: false }],
  ['r2', { name: 'Muted', muted: true, secure: false }],
  ['r3', { name: 'Secret', muted: false, secure: true }],
  ['r4', { name: null, muted: false, secure: false }]
])
const words = { capy: 'Capy', message: 'New messages', ring: 'A call started' }

test('wants both topics of a room on the list, never a muted, secure or unlisted one', () => {
  const topics = [
    { roomId: 'r1', message: hex(1), ring: hex(2) },
    { roomId: 'r2', message: hex(3), ring: hex(4) },
    { roomId: 'r3', message: hex(5), ring: hex(6) },
    { roomId: 'r4', message: hex(7), ring: hex(8) },
    { roomId: 'gone', message: hex(9), ring: hex(10) },
    { roomId: 'r1', message: 'not a topic', ring: hex(2) },
    null
  ]
  const wanted = wantedTopics(topics, rooms)
  assert.deepEqual(
    [...wanted],
    [
      [hex(1), { room: 'r1', kind: 'message' }],
      [hex(2), { room: 'r1', kind: 'ring' }]
    ]
  )
  assert.equal(wantedTopics(null, rooms).size, 0, 'an older worker answers nothing')
  assert.equal(isTopics({ roomId: '', message: hex(1), ring: hex(2) }), false)
  const many = Array.from({ length: MAX_TOPICS }, (_, i) => ({
    roomId: 'r1',
    message: hex(2 * i + 100),
    ring: hex(2 * i + 101)
  }))
  assert.equal(wantedTopics(many, rooms).size, MAX_TOPICS, 'what Firebase takes')
})

test('subscribes what is new and drops what went', () => {
  assert.deepEqual(diffTopics([hex(1), hex(2)], [hex(2), hex(3)]), {
    add: [hex(3)],
    drop: [hex(1)]
  })
  assert.deepEqual(diffTopics([], []), { add: [], drop: [] })
})

test('the table names a room only when nothing hides names, and keeps no name otherwise', () => {
  const wanted = wantedTopics([{ roomId: 'r1', message: hex(1), ring: hex(2) }], rooms)
  const shown = tableOf({ wanted, rooms, names: true, quiet: false, sound: true, words })
  assert.deepEqual(shown, {
    v: 1,
    quiet: false,
    sound: true,
    names: true,
    words,
    topics: {
      [hex(1)]: { room: 'r1', kind: 'message', badge: true, name: 'Design' },
      [hex(2)]: { room: 'r1', kind: 'ring', badge: false, name: 'Design' }
    }
  })
  const hidden = tableOf({ wanted, rooms, names: false, quiet: true, sound: false, words })
  assert.equal(JSON.stringify(hidden).includes('Design'), false, 'not on the disk either')
  assert.deepEqual(hidden.topics[hex(1)], { room: 'r1', kind: 'message', badge: true })
  assert.equal(hidden.quiet, true)
})

// The icon's number while Capy is closed (0.0.5, NotificationService.swift's Badge): what the table
// says each topic adds, as the count with Capy open does (src/lib/badge.ts)
test("a room's new messages add one to the icon, a call that starts doesn't", () => {
  assert.equal(countsOnIcon('message'), true)
  assert.equal(countsOnIcon('ring'), false, 'a call is not a message: the app would take it back')
  const topics = [
    { roomId: 'r1', message: hex(1), ring: hex(2) },
    { roomId: 'r2', message: hex(3), ring: hex(4) },
    { roomId: 'r3', message: hex(5), ring: hex(6) }
  ]
  const wanted = wantedTopics(topics, rooms)
  // Do not disturb, the privacy screen and Lock Capy keep it quiet and nameless, never uncounted
  for (const names of [true, false]) {
    for (const quiet of [true, false]) {
      const table = tableOf({ wanted, rooms, names, quiet, sound: !quiet, words })
      assert.equal(table.topics[hex(1)].badge, true, `names ${names}, quiet ${quiet}`)
      assert.equal(table.topics[hex(2)].badge, false)
      // a muted or a secure room has no topic: a push for one is unknown, and leaves the icon alone
      for (const topic of [hex(3), hex(4), hex(5), hex(6)]) {
        assert.equal(table.topics[topic], undefined)
      }
    }
  }
})

test('Android posts for new messages only behind other apps, staying, not muted, secure or quiet', () => {
  const room = rooms.get('r1')!
  const base = { active: false, staying: true, dnd: false, room, unread: 3, shown: 1 }
  assert.equal(postsNotice(base), true)
  assert.equal(postsNotice({ ...base, active: true }), false, 'Capy in front')
  assert.equal(postsNotice({ ...base, staying: false }), false)
  assert.equal(postsNotice({ ...base, dnd: true }), false, 'Do not disturb')
  assert.equal(postsNotice({ ...base, room: rooms.get('r2')! }), false, 'muted')
  assert.equal(postsNotice({ ...base, room: rooms.get('r3')! }), false, 'secure')
  assert.equal(postsNotice({ ...base, room: rooms.get('r4')! }), false, 'not listed')
  assert.equal(postsNotice({ ...base, unread: 1 }), false, 'nothing new since the last')

  const count = (n: number) => (n === 1 ? '1 new message' : `${n} new messages`)
  assert.deepEqual(noticeOf({ room, unread: 3, names: true, capy: 'Capy', count }), {
    title: 'Design',
    body: '3 new messages'
  })
  assert.deepEqual(noticeOf({ room, unread: 1, names: false, capy: 'Capy', count }), {
    title: 'Capy',
    body: '1 new message'
  })
})

// Android's notifications as Capy stays behind other apps (src/push/background.ts): what was
// unread when Capy left the front posts nothing; a message after that does, and more replace it
test('Android posts only what came after Capy left the front, and takes it away in front', () => {
  const notices = createNotices()
  const rules = { active: false, staying: true, dnd: false, room: rooms.get('r1')! }
  const muted = { ...rules, room: rooms.get('r2')! }
  notices.leave([
    { id: 'r1', unread: 2 },
    { id: 'r2', unread: 0 }
  ])
  assert.equal(notices.next({ id: 'r1', unread: 2 }, rules), false, 'unread before leaving')
  assert.equal(notices.next({ id: 'r1', unread: 3 }, rules), true, 'a new message')
  assert.equal(notices.next({ id: 'r1', unread: 3 }, rules), false, 'nothing new since')
  assert.equal(notices.next({ id: 'r1', unread: 5 }, rules), true, 'two more replace it')
  assert.equal(notices.next({ id: 'r2', unread: 4 }, muted), false, 'a muted room')
  assert.equal(
    notices.next({ id: 'r9', unread: 1 }, { ...rules, room: rooms.get('r1')! }),
    true,
    'a room joined meanwhile'
  )
  // read on another device: the next message posts again
  assert.equal(notices.next({ id: 'r1', unread: 0 }, rules), false)
  assert.equal(notices.next({ id: 'r1', unread: 1 }, rules), true)
  assert.equal(notices.next({ id: 'r1', unread: 2 }, { ...rules, dnd: true }), false, 'quiet')
  assert.deepEqual(notices.back().sort(), ['r1', 'r9'])
  assert.deepEqual(notices.back(), [], 'taken away once')
  // after coming back, leaving again counts from what is unread then
  notices.leave([{ id: 'r1', unread: 2 }])
  assert.equal(notices.next({ id: 'r1', unread: 2 }, rules), false)
  assert.equal(notices.next({ id: 'r1', unread: 3 }, { ...rules, active: true }), false, 'in front')
})

// Android's channel for those notifications (src/push/channel.ts, 0.0.5): it allows the launcher's
// badge, and the first time keeps what the person set for 0.0.4's channel, which Android can't change
test("Android's messages channel shows the badge and keeps what the person set before", () => {
  // the phone's default sound is no `sound` at all (a string is a sound file of the app's own)
  assert.deepEqual(messagesChannelOf(null, 'New messages'), {
    name: 'New messages',
    importance: 5,
    showBadge: true
  })
  const before = {
    importance: 5,
    sound: 'default',
    enableVibrate: false,
    vibrationPattern: null
  }
  assert.deepEqual(messagesChannelOf(before, 'Novas mensagens'), {
    name: 'Novas mensagens',
    importance: 5,
    showBadge: true,
    enableVibrate: false
  })
  // turned off, made silent, vibrating
  assert.deepEqual(
    messagesChannelOf(
      {
        importance: 2,
        sound: null,
        enableVibrate: true,
        vibrationPattern: [0, 250]
      },
      'New messages'
    ),
    {
      name: 'New messages',
      importance: 2,
      sound: null,
      showBadge: true,
      enableVibrate: true,
      vibrationPattern: [0, 250]
    }
  )
  assert.equal(messagesChannelOf({ ...before, importance: 4 }, 'x').importance, 4, 'quieter')
  assert.equal('sound' in messagesChannelOf({ ...before, sound: 'custom' }, 'x'), false, 'default')
  assert.equal(messagesChannelOf({ ...before, importance: 1 }, 'x').importance, 5, 'unspecified')
  assert.equal(messagesChannelOf({ ...before, importance: 0 }, 'x').importance, 5, 'unknown')
})
