// Translating a message on the phone (1.0.21, src/screens/chat/lib/translateRules.ts): which
// messages offer it, the language it goes to, what each of the AI worklet's answers says, which
// missing model the bubble names, and the Bergamot models Settings lists. Run with
// `npm run test:unit`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  KEPT,
  WAITING,
  missingOf,
  modelRows,
  outcomeOf,
  pairOf,
  targetOf,
  translatable
} from '../src/screens/chat/lib/translateRules.ts'

const open = { secure: null }
const message = { id: '001760000000000-0a0b0c0d', text: 'Vamos lançar primeiro.' }
const IDS = ['en', 'pt', 'es', 'fr', 'ar']

test('a message with words offers Translate, theirs or yours', () => {
  assert.ok(translatable(open, message, true))
  assert.ok(translatable(open, { ...message, mine: true }, true))
  assert.ok(translatable(open, { ...message, files: [{}] }, true), 'a caption is its text')
})

test('nothing else does, and never a secure room or a build without the AI', () => {
  assert.ok(!translatable(open, message, false), 'no AI in this build')
  assert.ok(!translatable({ secure: { capacity: 2 } }, message, true), 'a secure room has no AI')
  assert.ok(!translatable(open, null, true))
  assert.ok(!translatable(open, { ...message, text: '  ' }, true), 'no words')
  assert.ok(!translatable(open, { ...message, text: undefined }, true))
  for (const field of ['pending', 'deleted', 'locked'] as const) {
    assert.ok(!translatable(open, { ...message, [field]: true }, true), field)
  }
  assert.ok(!translatable(open, { ...message, refused: 'long' }, true))
  assert.ok(!translatable(open, { ...message, sticker: 'capy-hi' }, true), 'a sticker')
  assert.ok(!translatable(open, { ...message, voice: true, clip: true }, true), 'a voice message')
  assert.ok(!translatable(open, { ...message, clip: true }, true), 'a video message')
  assert.ok(!translatable(open, { ...message, poll: {} }, true), 'a poll')
  assert.ok(!translatable(open, { ...message, proposal: { id: 'x' } }, true), 'a proposal')
  assert.ok(!translatable(open, { ...message, meeting: {} }, true), 'a meeting line')
  assert.ok(!translatable(open, { ...message, left: true }, true), 'Capy’s own lines')
  assert.ok(!translatable(open, { ...message, renamed: 'R' }, true))
  assert.ok(!translatable(open, { ...message, pictured: 'removed' }, true))
})

test('the language: the one picked here, else the app’s, else English', () => {
  assert.equal(targetOf('es', 'pt-BR', IDS), 'es')
  assert.equal(targetOf(null, 'pt-BR', IDS), 'pt')
  assert.equal(targetOf('xx', 'ar', IDS), 'ar', 'a pick that isn’t a language')
  assert.equal(targetOf(undefined, 'de', IDS), 'en')
  assert.equal(targetOf(null, '', IDS), 'en')
})

test('a Bergamot constant as its two languages', () => {
  assert.deepEqual(pairOf('BERGAMOT_PT_EN'), { from: 'pt', to: 'en' })
  assert.deepEqual(pairOf('BERGAMOT_EN_ES'), { from: 'en', to: 'es' })
  assert.equal(pairOf('WHISPER_BASE_Q8_0'), null)
  assert.equal(pairOf(7), null)
})

test('the missing model the bubble names: the one from the message’s language first', () => {
  assert.deepEqual(missingOf(['BERGAMOT_EN_ES', 'BERGAMOT_PT_EN']), {
    side: 'from',
    code: 'pt',
    model: 'BERGAMOT_PT_EN'
  })
  assert.deepEqual(missingOf(['BERGAMOT_EN_ES']), {
    side: 'to',
    code: 'es',
    model: 'BERGAMOT_EN_ES'
  })
  assert.equal(missingOf([]), null)
  assert.equal(missingOf('BERGAMOT_PT_EN'), null)
  assert.equal(missingOf(['nope']), null)
})

test('the worklet’s answers, as the bubble says them', () => {
  assert.deepEqual(
    outcomeOf({ text: 'Let’s ship first.', from: 'pt', to: 'en', via: 'bergamot' }),
    { state: 'done', text: 'Let’s ship first.', from: 'pt', to: 'en' }
  )
  assert.deepEqual(outcomeOf({ text: 'Hi', from: 'en', to: 'en', via: null }), {
    state: 'same',
    from: 'en',
    to: 'en'
  })
  assert.equal(outcomeOf({ text: '', via: 'bergamot' })?.state, 'error')
  assert.deepEqual(outcomeOf(null, { code: 'empty' }), { state: 'empty' })
  assert.deepEqual(outcomeOf(null, { code: 'language' }), { state: 'language' })
  assert.deepEqual(
    outcomeOf(null, { code: 'no-model', models: ['BERGAMOT_PT_EN', 3, 'BERGAMOT_EN_ES'] }),
    { state: 'no-model', models: ['BERGAMOT_PT_EN', 'BERGAMOT_EN_ES'] }
  )
  assert.deepEqual(outcomeOf(null, { code: 'no-model', models: [], message: 'No model' }), {
    state: 'error',
    reason: 'No model'
  })
  assert.deepEqual(
    outcomeOf(null, {
      code: 'no-pair',
      message: 'No translation model goes between these languages'
    }),
    { state: 'error', reason: 'No translation model goes between these languages' }
  )
  assert.equal(outcomeOf(null, { cancelled: true }), null, 'a cancel says nothing')
})

test('Settings lists the models what this phone translates into needs', () => {
  const rows = modelRows(['pt'], IDS)
  assert.deepEqual(
    rows.map((row) => row.model),
    ['BERGAMOT_EN_PT', 'BERGAMOT_ES_EN', 'BERGAMOT_FR_EN', 'BERGAMOT_AR_EN'],
    'from English first; a text in Português going to Português needs none'
  )
  assert.deepEqual(rows[0], { model: 'BERGAMOT_EN_PT', side: 'to', code: 'pt' })
  assert.deepEqual(rows[1], { model: 'BERGAMOT_ES_EN', side: 'from', code: 'es' })
  // messages to Português, captions to Español: a Português caption goes through English
  assert.deepEqual(
    modelRows(['pt', 'es'], IDS).map((row) => row.model),
    [
      'BERGAMOT_EN_PT',
      'BERGAMOT_EN_ES',
      'BERGAMOT_PT_EN',
      'BERGAMOT_ES_EN',
      'BERGAMOT_FR_EN',
      'BERGAMOT_AR_EN'
    ]
  )
  assert.deepEqual(
    modelRows(['en'], IDS).map((row) => row.model),
    ['BERGAMOT_PT_EN', 'BERGAMOT_ES_EN', 'BERGAMOT_FR_EN', 'BERGAMOT_AR_EN'],
    'into English: one from each other language'
  )
  assert.deepEqual(
    modelRows(['pt', 'pt'], IDS)
      .map((row) => row.model)
      .slice(0, 1),
    ['BERGAMOT_EN_PT'],
    'one row for the same language twice'
  )
})

test('the model a bubble sent the person for is listed even when no target needs it', () => {
  const rows = modelRows(['pt'], IDS, 'BERGAMOT_EN_DE')
  assert.deepEqual(rows[0], { model: 'BERGAMOT_EN_DE', side: 'to', code: 'de' })
  assert.deepEqual(modelRows(['pt'], IDS, 'BERGAMOT_JA_EN')[0], {
    model: 'BERGAMOT_JA_EN',
    side: 'from',
    code: 'ja'
  })
  assert.equal(modelRows(['pt'], IDS, 'BERGAMOT_EN_PT').length, 4, 'no second row for it')
  assert.equal(modelRows(['pt'], IDS, 'nope').length, 4)
})

test('what memory holds, and how many wait', () => {
  assert.equal(KEPT, 200)
  assert.equal(WAITING, 20)
})
