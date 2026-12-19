// Editing a message on the phone (1.0.21, src/screens/chat/lib/editRules.ts): what its author is
// offered, what Save does with the field, the people and the card an edit carries, and what an edit
// left when its room closed gives back. The worker and every device's apply decide again. Run with
// `npm run test:unit`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_EDITED_LINE,
  cardOfView,
  editCard,
  editOffer,
  editTitle,
  isCaption,
  keptText,
  mentionTokens,
  saveOf
} from '../src/screens/chat/lib/editRules.ts'

const KEY = 'ab'.repeat(32)
const room = { secure: null, banned: false, chatMuted: false }
const mine = { id: '001760000000000-0a0b0c0d', mine: true, editable: true, text: 'Hello' }

test('your own message the worker says you may edit offers Edit', () => {
  assert.equal(editOffer(room, mine, 10), 'edit')
  assert.equal(editOffer({ secure: { capacity: 2 } }, mine, 10), 'edit', 'a secure room edits too')
  assert.equal(editOffer(room, { ...mine, thread: mine.id }, 10), 'edit', 'a thread’s reply')
  assert.equal(editOffer(room, { ...mine, files: [{ name: 'a.png' }] }, 10), 'edit', 'a caption')
})

test('nothing else offers Edit', () => {
  assert.equal(editOffer(room, null, 10), null)
  assert.equal(editOffer(room, { ...mine, mine: false }, 10), null, 'someone else’s: never')
  assert.equal(editOffer(room, { ...mine, editable: false }, 10), null, 'the worker said no')
  assert.equal(editOffer(room, { ...mine, editable: undefined }, 10), null)
  for (const field of ['pending', 'deleted', 'locked'] as const) {
    assert.equal(editOffer(room, { ...mine, [field]: true }, 10), null, field)
  }
  assert.equal(editOffer(room, { ...mine, refused: 'long' }, 10), null)
  assert.equal(editOffer(room, { ...mine, voice: true, clip: true }, 10), null, 'a voice message')
  assert.equal(editOffer(room, { ...mine, clip: true }, 10), null, 'a video message')
  assert.equal(editOffer(room, { ...mine, poll: { question: 'Q' } }, 10), null, 'a poll')
  assert.equal(editOffer(room, { ...mine, proposal: { id: 'x' } }, 10), null, 'a proposal')
  assert.equal(editOffer(room, { ...mine, meeting: { id: 'x' } }, 10), null, 'a meeting line')
  assert.equal(editOffer(room, { ...mine, sticker: 'capy-hi' }, 10), null, 'a sticker (v1)')
  assert.equal(editOffer(room, { ...mine, left: true }, 10), null, 'Capy’s own lines')
  assert.equal(editOffer(room, { ...mine, renamed: 'New' }, 10), null)
  assert.equal(editOffer(room, { ...mine, pictured: 'removed' }, 10), null)
  for (const state of ['banned', 'chatMuted', 'syncing', 'refused', 'waiting'] as const) {
    assert.equal(
      editOffer({ ...room, [state]: true }, mine, 10),
      null,
      'a room where you can’t write'
    )
  }
})

test('a message edited as often as one may be shows the row off, saying why', () => {
  const most = { ...mine, editable: undefined, edited: { at: 1, n: 10 } }
  assert.equal(editOffer(room, most, 10), 'max')
  assert.equal(editOffer(room, { ...most, edited: { at: 1, n: 9 } }, 10), null, 'not past it')
  assert.equal(editOffer(room, most, undefined), null, 'an older worker names no limit')
  assert.equal(MAX_EDITED_LINE, "Edited 10 times: that's the most for one message")
})

test('the strip says what is edited', () => {
  assert.equal(editTitle(mine), 'Editing your message')
  assert.equal(editTitle({ ...mine, thread: mine.id }), 'Editing your reply')
  assert.equal(editTitle({ ...mine, files: [{}], thread: mine.id }), 'Editing the caption')
  assert.ok(isCaption({ files: [{}] }))
  assert.ok(!isCaption({ files: [] }))
  assert.ok(!isCaption({}))
})

test('Save: nothing changed writes nothing, a text is never emptied, too long waits', () => {
  const base = 'Hello'
  assert.equal(saveOf({ text: 'Hello', base, caption: false, over: false }), 'unchanged')
  assert.equal(saveOf({ text: ' Hello \n', base, caption: false, over: false }), 'unchanged')
  assert.equal(saveOf({ text: 'Hello there', base, caption: false, over: false }), 'save')
  assert.equal(saveOf({ text: '   ', base, caption: false, over: false }), 'empty')
  assert.equal(saveOf({ text: '', base, caption: true, over: false }), 'save', 'a caption goes')
  assert.equal(saveOf({ text: '', base: '', caption: true, over: false }), 'unchanged')
  assert.equal(saveOf({ text: 'x'.repeat(5000), base, caption: false, over: true }), 'over')
})

test('the people a text mentions, as the composer picks them', () => {
  const text = 'Hi @Ana and @Bo, @Ana again'
  const message = {
    text,
    mentions: [
      { key: KEY, start: 3, end: 7 },
      { key: 'cd'.repeat(32), start: 12, end: 15 },
      { key: KEY, start: 17, end: 21 },
      { key: KEY, start: 0, end: 2 }, // not an '@'
      { key: 5, start: 3, end: 7 },
      { key: KEY, start: 20, end: 99 }
    ]
  }
  assert.deepEqual(mentionTokens(message), [
    { key: KEY, token: '@Ana' },
    { key: 'cd'.repeat(32), token: '@Bo' }
  ])
  assert.deepEqual(mentionTokens({ text }), [])
  assert.deepEqual(mentionTokens({ mentions: message.mentions }), [])
})

test('a message’s card as an edit sends it again', () => {
  assert.equal(cardOfView(null), undefined)
  assert.equal(cardOfView({ url: 'https://a.b' }), undefined, 'a card has a title')
  assert.deepEqual(
    cardOfView({
      url: 'https://capy.ciranda.dev/how',
      host: 'capy.ciranda.dev',
      title: 'How Capy works',
      description: 'Rooms',
      siteName: 'Capy',
      image: 'data:image/webp;base64,UklGRg=='
    }),
    {
      url: 'https://capy.ciranda.dev/how',
      title: 'How Capy works',
      description: 'Rooms',
      siteName: 'Capy',
      image: 'UklGRg=='
    }
  )
  assert.deepEqual(cardOfView({ url: 'https://a.b', title: 'T', image: 'https://x/y.png' }), {
    url: 'https://a.b',
    title: 'T'
  })
})

test('the card of an edit: the first one again for the same link, a fresh one for a new link', () => {
  const old = { url: 'https://a.b/', title: 'A' }
  const fresh = { url: 'https://c.d/', title: 'C' }
  const same = { link: 'https://a.b/', oldLink: 'https://a.b/', oldCard: old, fresh: undefined }
  assert.equal(editCard(same), old, 'no page is fetched again for it')
  assert.equal(editCard({ ...same, oldCard: undefined }), undefined, 'a card taken off stays off')
  assert.equal(editCard({ ...same, link: 'https://c.d/', fresh }), fresh)
  assert.equal(editCard({ ...same, link: 'https://c.d/', fresh: undefined }), undefined)
  assert.equal(editCard({ ...same, link: 'https://c.d/', fresh: old }), undefined, 'of that link')
  assert.equal(editCard({ ...same, link: null }), undefined, 'the link gone: the card goes')
})

test('an edit left open when its room closed comes back for that message as it was only', () => {
  const kept = { id: 'm1', base: 'Hello', text: 'Hello there' }
  assert.equal(keptText(kept, 'm1', 'Hello'), 'Hello there')
  assert.equal(keptText(kept, 'm2', 'Hello'), null, 'another message')
  assert.equal(keptText(kept, 'm1', 'Hi'), null, 'edited elsewhere meanwhile')
  assert.equal(keptText(null, 'm1', 'Hello'), null)
})
