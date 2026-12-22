import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

// the worker's limits load before the hook that gives extensionless imports a .ts
createRequire(import.meta.url)('capy-worker/lib/limits')
await import('./ts-imports.ts')

const src = (path: string) => new URL('../src/' + path + '.ts', import.meta.url).href
const sent: any[] = []
let hear: (message: any) => void = () => {}
const toasts: string[] = []
let live: string | null = 'call-1'
mock.module(src('worker/bus'), {
  exports: { send: (message: any) => sent.push(message), on: (fn: any) => (hear = fn) }
})
mock.module(src('i18n'), { exports: { t: (text: string) => text } })
mock.module(src('screens/call/state/store'), {
  exports: { createSignal: () => ({ changed() {}, use() {} }) }
})
mock.module(src('screens/call/state/toast'), {
  exports: { toast: (text: string) => toasts.push(text) }
})
mock.module(src('screens/call/state/calls'), {
  exports: { callIdOf: () => live, onCall() {} }
})

const questions = await import('../src/screens/call/state/questions.ts')
questions.init()

const id = (n: number) => n.toString(16).padStart(32, '0')
const question = (n: number, mine = false) => ({ id: id(n), text: 'Q' + n, mine })
const reply = (callId: string, list: any[]) =>
  hear({ type: 'questions', roomId: 'room', callId, questions: list, moderates: false })

test('an ask is answered by its own reply or its own error, nobody else’s', async () => {
  const first = questions.ask('room', 'call-1', ' Why? ', false)
  const second = questions.ask('room', 'call-1', 'How?', false)
  const [a, b] = sent.filter((message) => message.type === 'question-ask').slice(-2)
  assert.equal(a.text, 'Why?')
  hear({
    type: 'error',
    request: 'question-ask',
    ask: b.request,
    message: 'A question is 1 to 300 characters'
  })
  hear({ type: 'question-asked', request: a.request, id: id(9) })
  assert.equal(await first, null)
  assert.equal(await second, 'A question is 1 to 300 characters')
  assert.deepEqual(toasts.slice(-1), ['A question is 1 to 300 characters'])
})

test('the dot: not for what was there on joining, then for each new question of someone else', () => {
  questions.follow('room')
  reply('call-1', [question(1)])
  assert.equal(questions.hasActivity(), false, 'the first list is what was already there')
  reply('call-1', [question(1), question(2, true)])
  assert.equal(questions.hasActivity(), false, 'my own question')
  reply('call-1', [question(1), question(2, true), question(3)])
  assert.equal(questions.hasActivity(), true)
  questions.setWatching(true)
  assert.equal(questions.hasActivity(), false, 'the tab open clears it')
  reply('call-1', [question(1), question(2, true), question(3), question(4)])
  assert.equal(questions.hasActivity(), false, 'nothing while the tab is open')
  questions.setWatching(false)
  reply('call-1', [question(1), question(2, true), question(4)])
  reply('call-1', [question(1), question(2, true), question(3), question(4)])
  assert.equal(questions.hasActivity(), false, 'a question shown again is not new')
})

test('a watched call is fetched, refreshed on a change in its room, and dropped by its last watcher', () => {
  sent.length = 0
  const one = questions.watch('room', 'call-0')
  const two = questions.watch('room', 'call-0')
  assert.equal(sent.filter((m) => m.type === 'get-questions' && m.callId === 'call-0').length, 2)
  reply('call-0', [question(5)])
  sent.length = 0
  hear({ type: 'questions-changed', roomId: 'room' })
  assert.deepEqual(
    sent.map((m) => m.callId).sort(),
    ['call-0', 'call-1'],
    'the live call and the watched one, once each'
  )
  one()
  assert.equal(questions.viewOf('call-0')?.questions.length, 1)
  two()
  assert.equal(questions.viewOf('call-0'), null)
  reply('call-0', [question(5)])
  assert.equal(questions.viewOf('call-0'), null, 'a call nobody watches is not kept')
})

test('leaving the call forgets its questions and the dot', () => {
  reply('call-1', [question(1), question(7)])
  questions.follow(null)
  live = null
  assert.equal(questions.hasActivity(), false)
  assert.equal(questions.viewOf('call-1'), null)
})
