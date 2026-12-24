import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
const listeners: ((message: any) => void)[] = []
const sent: any[] = []
mock.module(src('worker/bus'), {
  exports: {
    send: (message: any) => sent.push(message),
    on: (fn: (message: any) => void) => {
      listeners.push(fn)
      return () => {
        listeners.splice(listeners.indexOf(fn), 1)
      }
    }
  }
})
mock.module(src('ui/Avatar').replace(/\.ts$/, '.tsx'), { exports: { lookOf: () => 0 } })
mock.module(src('store/me'), { exports: { getMe: () => null, tagOf: () => '' } })
mock.module(src('store/settings'), { exports: { subscribe() {} } })
mock.module(src('i18n'), { exports: { t: (text: string) => text } })
mock.module(src('store/roomPrefs'), {
  exports: {
    followAccount() {},
    migrateRoomPrefs() {},
    forgetPrefs() {},
    lastReadOf() {},
    setLastRead() {}
  }
})
mock.module(src('screens/chat/lib/kept'), {
  exports: {
    starts: () => () => {},
    baseline: () => Promise.resolve(null),
    follow() {},
    ended() {}
  }
})
mock.module('expo-file-system', { exports: { Directory: class {}, File: class {}, Paths: {} } })
mock.module(src('lib/limits'), { exports: { BYTES: { file: 1024 } } })

const { init } = await import('../src/store/roomsWire.ts')
const { getRoom } = await import('../src/store/rooms.ts')
const sends = await import('../src/screens/chat/lib/sends.ts')
const files = await import('../src/screens/chat/lib/files.ts')
const clips = await import('../src/screens/chat/lib/clips.ts')
init()
sends.wire()
const heard = (message: any) => {
  for (const fn of [...listeners]) fn(message)
}
const id = (n: number) => String(n).padStart(15, '0') + '-0a0b0c0d'
const mine = (n: number, text: string, more = {}) => ({
  id: id(n),
  text,
  at: n,
  mine: true,
  ...more
})
let rooms = 0
const room = () => {
  const roomId = 'room-' + ++rooms
  heard({ type: 'rooms', rooms: [{ id: roomId, name: 'Team' }] })
  return roomId
}
const sentText = () => sent.filter((message) => message.type === 'add-message').at(-1)

test('a room sending its latest again does not take my older copy for the text being sent', () => {
  const roomId = room()
  heard({ type: 'messages', roomId, messages: [mine(1, 'ok')] })
  sends.sendText(roomId, 'ok')
  heard({ type: 'messages', roomId, messages: [mine(1, 'ok')] })
  assert.equal(sends.pendingOf(roomId).length, 1, 'still sending')
  heard({ type: 'messages', roomId, messages: [mine(1, 'ok'), mine(2, 'ok')] })
  assert.equal(sends.pendingOf(roomId).length, 0, 'the new record takes its place')
  assert.equal(getRoom(roomId)!.history.length, 2)
})

test('the same text sent twice quickly: each record takes one, and a record sent again takes none', () => {
  const roomId = room()
  sends.sendText(roomId, 'hi')
  sends.sendText(roomId, 'hi')
  heard({ type: 'messages', roomId, messages: [mine(1, 'hi')] })
  assert.equal(sends.pendingOf(roomId).length, 1)
  heard({ type: 'messages', roomId, messages: [mine(1, 'hi')] })
  assert.equal(sends.pendingOf(roomId).length, 1, 'the first record again is not the second send')
  heard({ type: 'messages', roomId, messages: [mine(2, 'hi')] })
  assert.equal(sends.pendingOf(roomId).length, 0)
})

test('the record landing at once after the send replaces the sending row', () => {
  const roomId = room()
  sends.sendText(roomId, 'now', { thread: id(9), also: true })
  assert.equal(sends.pendingOf(roomId).length, 1)
  heard({
    type: 'messages',
    roomId,
    messages: [mine(10, 'now', { thread: id(9), reply: id(9), also: true })]
  })
  assert.equal(sends.pendingOf(roomId).length, 0)
  assert.equal(sends.pendingOf(roomId, id(9)).length, 0)
})

test('someone else’s same text, or mine in another thread or as a sticker, is not my send', () => {
  const roomId = room()
  sends.sendText(roomId, 'yes')
  heard({
    type: 'messages',
    roomId,
    messages: [
      { id: id(1), text: 'yes', at: 1, from: 'b'.repeat(64) },
      mine(2, 'yes', { thread: id(1) }),
      mine(3, 'yes', { sticker: 'capy-yes' })
    ]
  })
  assert.equal(sends.pendingOf(roomId).length, 1)
})

test('the send carries its ref, and the worker’s answer pairs it by id', () => {
  const roomId = room()
  sends.sendText(roomId, 'same')
  const first = sentText().ref
  sends.sendText(roomId, 'same')
  const second = sentText().ref
  assert.equal(typeof first, 'string')
  assert.notEqual(first, second)
  heard({ type: 'message-added', roomId, ref: second, messageId: id(2) })
  heard({ type: 'messages', roomId, messages: [mine(2, 'same')] })
  assert.deepEqual(
    sends.pendingOf(roomId).map((item) => item.ref),
    [first],
    'the second send’s record takes the second row'
  )
  heard({ type: 'messages', roomId, messages: [mine(1, 'same')] })
  assert.equal(sends.pendingOf(roomId).length, 0)
})

test('a record landing before its answer: the answers put each row right', () => {
  const roomId = room()
  sends.sendText(roomId, 'a')
  const first = sentText().ref
  sends.sendText(roomId, 'a')
  const second = sentText().ref
  heard({ type: 'messages', roomId, messages: [mine(2, 'a')] })
  assert.equal(sends.pendingOf(roomId).length, 1, 'the text took one row before any answer')
  heard({ type: 'message-added', roomId, ref: first, messageId: id(1) })
  heard({ type: 'message-added', roomId, ref: second, messageId: id(2) })
  assert.deepEqual(
    sends.pendingOf(roomId).map((item) => item.ref),
    [first],
    'the first send is still on its way'
  )
  heard({ type: 'messages', roomId, messages: [mine(2, 'a')] })
  assert.equal(sends.pendingOf(roomId).length, 1, 'the second record again takes nothing')
  heard({ type: 'messages', roomId, messages: [mine(1, 'a')] })
  assert.equal(sends.pendingOf(roomId).length, 0)
  assert.equal(getRoom(roomId)!.history.length, 2)
})

test('the second answer first: the row the text took comes back', () => {
  const roomId = room()
  sends.sendText(roomId, 'b')
  const first = sentText().ref
  sends.sendText(roomId, 'b')
  const second = sentText().ref
  heard({ type: 'messages', roomId, messages: [mine(2, 'b')] })
  heard({ type: 'message-added', roomId, ref: second, messageId: id(2) })
  assert.deepEqual(
    sends.pendingOf(roomId).map((item) => item.ref),
    [first]
  )
  heard({ type: 'message-added', roomId, ref: first, messageId: id(1) })
  heard({ type: 'messages', roomId, messages: [mine(1, 'b')] })
  assert.equal(sends.pendingOf(roomId).length, 0)
})

test('a refusal of a row a record of the same text took brings it back as failed', () => {
  const roomId = room()
  sends.sendText(roomId, 'c')
  const first = sentText().ref
  sends.sendText(roomId, 'c')
  const second = sentText().ref
  heard({ type: 'messages', roomId, messages: [mine(2, 'c')] })
  heard({ type: 'error', request: 'add-message', roomId, ref: first, message: 'no' })
  heard({ type: 'message-added', roomId, ref: second, messageId: id(2) })
  assert.deepEqual(
    sends.pendingOf(roomId).map((item) => [item.ref, item.failed]),
    [[first, true]],
    'the refused text stays to retry or remove'
  )
})

test('my same text from another device taking a row gives it back on the send’s answer', () => {
  const roomId = room()
  sends.sendText(roomId, 'here')
  const ref = sentText().ref
  heard({ type: 'messages', roomId, messages: [mine(1, 'here')] })
  assert.equal(sends.pendingOf(roomId).length, 0)
  heard({ type: 'message-added', roomId, ref, messageId: id(2) })
  assert.equal(sends.pendingOf(roomId).length, 1, 'its own record is still on its way')
  heard({ type: 'messages', roomId, messages: [mine(2, 'here')] })
  assert.equal(sends.pendingOf(roomId).length, 0)
})

test('a refusal with a ref fails that send, not the oldest one', () => {
  const roomId = room()
  sends.sendText(roomId, 'first')
  sends.sendText(roomId, 'second')
  const ref = sentText().ref
  heard({ type: 'error', request: 'add-message', roomId, ref, message: 'Wait for them to reply' })
  assert.deepEqual(
    sends.pendingOf(roomId).map((item) => [item.text, item.failed]),
    [
      ['first', false],
      ['second', true]
    ]
  )
  heard({ type: 'messages', roomId, messages: [mine(1, 'first')] })
  assert.deepEqual(
    sends.pendingOf(roomId).map((item) => [item.text, item.failed]),
    [['second', true]]
  )
})

test('a failed row of the same text does not take the record of the send after it', () => {
  const roomId = room()
  sends.sendText(roomId, 'ok')
  heard({ type: 'error', request: 'add-message', roomId, ref: sentText().ref, message: 'no' })
  sends.sendText(roomId, 'ok')
  heard({ type: 'messages', roomId, messages: [mine(1, 'ok')] })
  assert.deepEqual(
    sends.pendingOf(roomId).map((item) => item.failed),
    [true],
    'the failed one stays to retry or remove'
  )
})

test('a refusal naming a ref of no row fails no row', () => {
  const roomId = room()
  sends.sendText(roomId, 'mine')
  heard({ type: 'error', request: 'add-message', roomId, ref: 'call-panel', message: 'no' })
  assert.equal(sends.pendingOf(roomId)[0].failed, false)
})

test('a row failed by its ref is not taken by a later record of the same text', () => {
  const roomId = room()
  sends.sendText(roomId, 'sure')
  heard({ type: 'error', request: 'add-message', roomId, ref: sentText().ref, message: 'no' })
  heard({ type: 'messages', roomId, messages: [mine(1, 'sure')] })
  assert.deepEqual(
    sends.pendingOf(roomId).map((item) => item.failed),
    [true]
  )
})

test('a row failed by a guess stays failed when a record of its text lands', () => {
  const roomId = room()
  sends.sendText(roomId, 'maybe')
  heard({ type: 'error', request: 'add-message', roomId, message: 'no' })
  heard({ type: 'messages', roomId, messages: [mine(1, 'maybe')] })
  assert.deepEqual(
    sends.pendingOf(roomId).map((item) => item.failed),
    [true],
    'Remove clears a wrong guess; a hidden refusal would lose the text'
  )
})

test('an answer clears a failure that was only a guess', () => {
  const roomId = room()
  sends.sendText(roomId, 'one')
  const ref = sentText().ref
  sends.sendText(roomId, 'two')
  heard({ type: 'error', request: 'add-message', roomId, message: 'no' })
  heard({ type: 'message-added', roomId, ref, messageId: id(1) })
  assert.deepEqual(
    sends.pendingOf(roomId).map((item) => [item.text, item.failed]),
    [
      ['one', false],
      ['two', false]
    ]
  )
  heard({ type: 'error', request: 'add-message', roomId, message: 'no' })
  assert.deepEqual(
    sends.pendingOf(roomId).map((item) => [item.text, item.failed]),
    [
      ['one', false],
      ['two', true]
    ],
    'a send the worker took is never the one blamed'
  )
})

test('a row that comes back takes its place in the order it was sent', () => {
  const roomId = room()
  sends.sendText(roomId, 'a')
  const first = sentText().ref
  sends.sendText(roomId, 'a')
  const second = sentText().ref
  sends.sendText(roomId, 'c')
  heard({ type: 'messages', roomId, messages: [mine(2, 'a')] })
  heard({ type: 'message-added', roomId, ref: second, messageId: id(2) })
  assert.deepEqual(
    sends.pendingOf(roomId).map((item) => item.text),
    ['a', 'c']
  )
  assert.equal(sends.pendingOf(roomId)[0].ref, first)
})

test('leaving a room or the account forgets the rows a text took', () => {
  const roomId = room()
  sends.sendText(roomId, 'gone')
  const ref = sentText().ref
  heard({ type: 'messages', roomId, messages: [mine(1, 'gone')] })
  heard({ type: 'room-left', roomId })
  heard({ type: 'message-added', roomId, ref, messageId: id(2) })
  assert.equal(sends.pendingOf(roomId).length, 0)
  const other = room()
  sends.sendText(other, 'gone')
  const second = sentText().ref
  heard({ type: 'messages', roomId: other, messages: [mine(3, 'gone')] })
  heard({ type: 'identity', state: 'locked' })
  heard({ type: 'message-added', roomId: other, ref: second, messageId: id(4) })
  assert.equal(sends.pendingOf(other).length, 0, 'nor for the next account')
})

test('a photo or video message with the same caption is not the text being sent', () => {
  const roomId = room()
  sends.sendText(roomId, 'look')
  heard({
    type: 'messages',
    roomId,
    messages: [mine(1, 'look', { files: [{ name: 'a.png' }] }), mine(2, 'look', { clip: true })]
  })
  assert.equal(sends.pendingOf(roomId).length, 1)
})

test('two rows swapping records: each answer puts the other row back until its own lands', () => {
  const roomId = room()
  sends.sendText(roomId, 'x')
  const first = sentText().ref
  sends.sendText(roomId, 'x')
  const second = sentText().ref
  heard({ type: 'messages', roomId, messages: [mine(9, 'x')] })
  heard({ type: 'messages', roomId, messages: [mine(1, 'x')] })
  assert.equal(sends.pendingOf(roomId).length, 0, 'another device’s x took the first row')
  heard({ type: 'message-added', roomId, ref: first, messageId: id(1) })
  assert.deepEqual(
    sends.pendingOf(roomId).map((item) => item.ref),
    [second],
    'the first send’s record took the second row: it comes back'
  )
  heard({ type: 'message-added', roomId, ref: second, messageId: id(2) })
  heard({ type: 'messages', roomId, messages: [mine(2, 'x')] })
  assert.equal(sends.pendingOf(roomId).length, 0)
})

test('a send before the room’s first batch: my old copy takes it, a refusal brings it back', () => {
  const roomId = room()
  sends.sendText(roomId, 'ok')
  heard({ type: 'messages', roomId, messages: [mine(1, 'ok')] })
  assert.equal(sends.pendingOf(roomId).length, 0, 'no answer yet tells the old copy apart')
  heard({ type: 'error', request: 'add-message', roomId, message: 'no' })
  assert.deepEqual(
    sends.pendingOf(roomId).map((item) => [item.text, item.failed]),
    [['ok', true]],
    'the refusal is shown, not lost'
  )
})

test('a refusal without a ref blames a send still out before one a record took', () => {
  const roomId = room()
  sends.sendText(roomId, 'done')
  heard({ type: 'messages', roomId, messages: [mine(1, 'done')] })
  sends.sendText(roomId, 'next')
  heard({ type: 'error', request: 'add-message', roomId, message: 'no' })
  assert.deepEqual(
    sends.pendingOf(roomId).map((item) => [item.text, item.failed]),
    [['next', true]]
  )
})

test('an answer that names no ref changes no row', () => {
  const roomId = room()
  sends.sendText(roomId, 'hey')
  heard({ type: 'messages', roomId, messages: [mine(1, 'hey')] })
  heard({ type: 'message-added', roomId, messageId: id(1) })
  assert.equal(sends.pendingOf(roomId).length, 0)
})

test('Retry sends a failed text again as a new row, Remove drops it', () => {
  const roomId = room()
  sends.sendText(roomId, 'again')
  heard({ type: 'error', request: 'add-message', roomId, ref: sentText().ref, message: 'no' })
  const [failed] = sends.pendingOf(roomId)
  sends.retry(failed)
  const [fresh] = sends.pendingOf(roomId)
  assert.equal(sends.pendingOf(roomId).length, 1)
  assert.equal(fresh.failed, false)
  assert.notEqual(fresh.ref, failed.ref)
  assert.equal(sentText().ref, fresh.ref)
  assert.equal(sentText().text, 'again')
  const before = sent.length
  sends.retry(failed)
  assert.equal(sent.length, before, 'a second tap on the same row sends nothing')
  heard({ type: 'error', request: 'add-message', roomId, ref: fresh.ref, message: 'no' })
  sends.discard(sends.pendingOf(roomId)[0])
  assert.equal(sends.pendingOf(roomId).length, 0)
})

test('a thread-only reply and one also sent to the room do not take each other’s row', () => {
  const roomId = room()
  sends.sendText(roomId, 'ok', { thread: id(9) })
  sends.sendText(roomId, 'ok', { thread: id(9), also: true })
  heard({
    type: 'messages',
    roomId,
    messages: [mine(10, 'ok', { thread: id(9), reply: id(9), also: true })]
  })
  assert.deepEqual(
    sends.pendingOf(roomId, id(9)).map((item) => item.extras.also === true),
    [false]
  )
})

test('a refusal without a ref bringing back a taken row keeps it from the record that took it', () => {
  const roomId = room()
  sends.sendText(roomId, 'mine')
  heard({ type: 'messages', roomId, messages: [mine(1, 'mine')] })
  heard({ type: 'error', request: 'add-message', roomId, message: 'no' })
  heard({ type: 'messages', roomId, messages: [mine(1, 'mine')] })
  assert.deepEqual(
    sends.pendingOf(roomId).map((item) => item.failed),
    [true]
  )
})

test('a reply and a plain message of the same text do not take each other’s row', () => {
  const roomId = room()
  sends.sendText(roomId, 'ok', { reply: id(5) })
  sends.sendText(roomId, 'ok')
  heard({ type: 'messages', roomId, messages: [mine(6, 'ok')] })
  assert.deepEqual(
    sends.pendingOf(roomId).map((item) => item.extras.reply),
    [id(5)]
  )
})

test('a thread reply is taken by its record, which the worker stores as a reply to the thread', () => {
  const roomId = room()
  sends.sendText(roomId, 'in thread', { thread: id(9) })
  heard({
    type: 'messages',
    roomId,
    messages: [mine(11, 'in thread', { thread: id(9), reply: id(9) })]
  })
  assert.equal(sends.pendingOf(roomId, id(9)).length, 0)
})

test('a reply inside a thread is taken by its record, which keeps that reply', () => {
  const roomId = room()
  sends.sendText(roomId, 'that one', { thread: id(9), reply: id(5) })
  heard({
    type: 'messages',
    roomId,
    messages: [mine(12, 'that one', { thread: id(9), reply: id(9) })]
  })
  assert.equal(sends.pendingOf(roomId, id(9)).length, 1, 'a plain thread reply is not it')
  heard({
    type: 'messages',
    roomId,
    messages: [mine(13, 'that one', { thread: id(9), reply: id(5) })]
  })
  assert.equal(sends.pendingOf(roomId, id(9)).length, 0)
})

test('a refusal without a ref still fails the oldest send', () => {
  const roomId = room()
  sends.sendText(roomId, 'one')
  sends.sendText(roomId, 'two')
  heard({ type: 'error', request: 'add-message', roomId, message: 'nope' })
  assert.deepEqual(
    sends.pendingOf(roomId).map((item) => item.failed),
    [true, false]
  )
})

test('files: the record landing before or after the answer leaves one row', async () => {
  const roomId = room()
  const send = async (name: string) => {
    const before = sent.length
    files.sendFiles(roomId, [{ uri: 'file:///tmp/' + name, name, size: 4, type: 'image/png' }])
    await new Promise((resolve) => setTimeout(resolve, 0))
    const add = sent.slice(before).find((message) => message.type === 'file-add')
    heard({ type: 'file-done', roomId, ref: add.ref, file: { name } })
    await new Promise((resolve) => setTimeout(resolve, 0))
    return sent.slice(before).find((message) => message.type === 'add-files').ref
  }
  const answered = () => new Promise((resolve) => setTimeout(resolve, 0))
  const first = await send('a.png')
  heard({ type: 'messages', roomId, messages: [mine(1, '', { files: [{ name: 'a.png' }] })] })
  assert.equal(files.jobsOf(roomId).length, 1, 'before the answer it is still sending')
  heard({ type: 'files-added', roomId, ref: first, messageId: id(1) })
  await answered()
  assert.equal(files.jobsOf(roomId).length, 0, 'the answer names the record that landed')
  const second = await send('b.png')
  heard({ type: 'files-added', roomId, ref: second, messageId: id(2) })
  await answered()
  assert.equal(files.jobsOf(roomId).length, 1, 'answered, its record not here yet')
  heard({ type: 'messages', roomId, messages: [mine(2, '', { files: [{ name: 'b.png' }] })] })
  assert.equal(files.jobsOf(roomId).length, 0)
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.deepEqual(files.jobs.get(roomId), [])
})

test('files: a send started while a sent row is dropped is kept', async () => {
  const roomId = room()
  heard({ type: 'messages', roomId, messages: [mine(1, '', { files: [{ name: 'a.png' }] })] })
  const done = {
    ref: 'files-c',
    roomId,
    caption: '',
    extras: {},
    items: [],
    total: 1,
    sent: 1,
    speed: null,
    steady: false,
    state: 'sent' as const,
    messageId: id(1)
  }
  files.jobs.set(roomId, [done])
  assert.equal(files.jobsOf(roomId).length, 0)
  const next = { ...done, ref: 'files-d', state: 'sending' as const, messageId: null }
  files.jobs.update(roomId, (list = []) => [...list, next])
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.deepEqual(
    files.jobs.get(roomId)!.map((job) => job.ref),
    ['files-d']
  )
})

test('a voice message has no sending row of its own: its record is its only row', async () => {
  const roomId = room()
  const sending = clips.sendClip(
    roomId,
    { pieces: ['AAAA'], duration: 1000, waveform: [1] } as any,
    'voice'
  )
  await new Promise((resolve) => setTimeout(resolve, 0))
  heard({ type: 'clip-started', roomId, clipId: id(1) })
  assert.equal(await sending, id(1))
  assert.equal(sends.pendingOf(roomId).length, 0)
  assert.equal(files.jobsOf(roomId).length, 0)
  heard({ type: 'messages', roomId, messages: [mine(1, '', { clip: true, voice: true })] })
  heard({ type: 'messages', roomId, messages: [mine(1, '', { clip: true, voice: true })] })
  assert.equal(getRoom(roomId)!.history.length, 1)
})

test('an edit and a reaction change the record in place, with no row of their own', () => {
  const roomId = room()
  heard({ type: 'messages', roomId, messages: [mine(1, 'draft')] })
  heard({
    type: 'messages-changed',
    roomId,
    messages: [mine(1, 'final', { edited: { at: 2, n: 1 } })]
  })
  const reactions = { [id(1)]: [{ emoji: '👍', count: 1, keys: ['a'.repeat(64)], mine: true }] }
  heard({ type: 'reactions', roomId, reactions })
  heard({ type: 'reactions', roomId, reactions })
  const shown = getRoom(roomId)!
  assert.deepEqual(
    shown.history.map((message) => message.text),
    ['final']
  )
  assert.equal(shown.reactions[id(1)].length, 1)
  assert.equal(sends.pendingOf(roomId).length, 0)
})
