import './ts-imports.ts'
import { test, mock, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
const sent: any[] = []
const listeners: ((message: any) => void)[] = []
const asks: { message: any; answer: any; resolve: (reply: any) => void }[] = []
let failing: Error | null = null
const heard = (message: any) => {
  for (const fn of [...listeners]) fn(message)
  for (const ask of [...asks]) {
    const fits =
      typeof ask.answer === 'function' ? ask.answer(message) : message.type === ask.answer
    if (fits) {
      asks.splice(asks.indexOf(ask), 1)
      ask.resolve(message)
    }
  }
}
mock.module(src('worker/bus'), {
  exports: {
    on: (fn: (message: any) => void) => {
      listeners.push(fn)
      return () => {}
    },
    send: (message: any) => sent.push(message),
    request: (message: any, answer: any) =>
      new Promise((resolve, reject) => {
        sent.push(message)
        if (failing) return reject(failing)
        asks.push({ message, answer, resolve })
      })
  }
})

const store = await import('../src/store/contacts.ts')
const key = (n: number) => String(n).padStart(2, '0').repeat(32)
const settled = async (promise: Promise<unknown>) => {
  let done = false
  promise.then(() => (done = true))
  await new Promise((resolve) => setImmediate(resolve))
  return done
}

store.refreshContacts()

beforeEach(() => {
  sent.length = 0
  asks.length = 0
  failing = null
})

test('an identity that is no longer ready clears the list', () => {
  heard({ type: 'contacts', contacts: [{ key: key(1), name: 'Bia', saved: true }] })
  heard({
    type: 'contact-offers',
    offers: [{ id: 'a', kind: 'dm', from: { key: key(1) }, invite: { invite: 'x' } }]
  })
  assert.equal(store.contactOf(key(1))?.name, 'Bia')
  heard({ type: 'identity', state: 'locked' })
  assert.equal(store.contactOf(key(1)), undefined)
  heard({ type: 'identity', state: 'ready' })
  assert.deepEqual(
    sent.map((message) => message.type),
    ['get-contacts', 'get-contact-offers']
  )
})

test('a direct room only comes from the answer for the same person', async () => {
  const room = store.directRoom(key(1))
  heard({ type: 'contact-room', key: key(2), roomId: 'other' })
  assert.equal(await settled(room), false)
  heard({ type: 'contact-room', key: key(1), roomId: 'mine' })
  assert.equal(await room, 'mine')
})

test('an offer is answered only by its own id', async () => {
  const answer = store.answerOffer('a', true)
  heard({ type: 'contact-offer-answered', id: 'b', roomId: 'other' })
  assert.equal(await settled(answer), false)
  heard({ type: 'contact-offer-answered', id: 'a', roomId: 'joined' })
  assert.equal(await answer, 'joined')
})

test('a declined offer gives no room', async () => {
  const answer = store.answerOffer('a', false)
  heard({ type: 'contact-offer-answered', id: 'a', roomId: null })
  assert.equal(await answer, null)
})

test('a save and a set are settled only by their own answer', async () => {
  const saved = store.saveContact('capy://contact/' + 'y'.repeat(52))
  heard({ type: 'contact-saved', key: key(2), link: 'capy://contact/' + 'o'.repeat(52) })
  assert.equal(await settled(saved), false)
  heard({ type: 'contact-saved', key: key(1), link: 'capy://contact/' + 'y'.repeat(52) })
  assert.equal(await saved, key(1))
  const set = store.setContact(key(1), { saved: false })
  heard({ type: 'contacts', contacts: [] })
  heard({ type: 'contact-set', key: key(2) })
  assert.equal(await settled(set), false)
  heard({ type: 'contact-set', key: key(1) })
  assert.equal(await settled(set), true)
})

test('a timeout reads as Capy not answering, a worker error stays as it is', async () => {
  failing = new Error('The worker did not answer')
  await assert.rejects(store.setContact(key(1), { saved: true }), {
    message: 'Capy didn’t answer. Try again.'
  })
  failing = new Error('Unblock them first')
  await assert.rejects(store.saveContact(key(1)), { message: 'Unblock them first' })
})

test('a first message goes with the direct room only when there is one', () => {
  store.directRoom(key(1), 'Oi')
  store.directRoom(key(2))
  assert.deepEqual(
    sent.map((message) => message.text),
    ['Oi', undefined]
  )
})

test('adding people names the keys the worker added', async () => {
  const adds = store.addToRoom('r', [key(1), key(2)])
  heard({ type: 'contact-adds', roomId: 'r', added: [key(2), 5], already: [key(1)] })
  assert.deepEqual(await adds, { added: [key(2)], already: [key(1)] })
})
