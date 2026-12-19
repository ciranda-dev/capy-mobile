// The phone's model table and its rule (src/ai/models.ts): what this phone can give a model, the
// verdict per model, the disk, the card recommended, and when the LLM waits for the battery or heat
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  MODELS,
  VAD_SIZE,
  SMALL_CTX,
  CTX,
  budgetOf,
  closedBelow,
  ctxOf,
  diskOf,
  mayRun,
  holdOf,
  modelById,
  pickedOf,
  recommendedOf,
  roomNow,
  sizeOf,
  verdictOf,
  type Device
} from '../src/ai/models.ts'

const GB = 1e9
const GiB = 1024 * 1024 * 1024
const iphone = (allowance: number | null, free: number | null = 64 * GB): Device => ({
  platform: 'ios',
  total: 8 * GB,
  allowance,
  available: null,
  threshold: null,
  lowRam: false,
  free
})
const android = (total: number, extra: Partial<Device> = {}): Device => ({
  platform: 'android',
  total,
  allowance: null,
  available: total / 2,
  threshold: 0.2 * GB,
  lowRam: false,
  free: 64 * GB,
  ...extra
})
const model = (id: string) => {
  const found = modelById(id)
  assert.ok(found, id)
  return found
}

test('the phone offers the research’s models, with the registry’s sizes', () => {
  assert.deepEqual(
    MODELS.asr.map((m) => m.id),
    ['WHISPER_TINY_Q8_0', 'WHISPER_BASE_Q8_0', 'WHISPER_SMALL_Q8_0']
  )
  assert.deepEqual(
    MODELS.llm.map((m) => m.id),
    ['LLAMA_3_2_1B_INST_Q4_0', 'QWEN3_1_7B_INST_Q4', 'QWEN3_4B_INST_Q4_K_M']
  )
  assert.deepEqual(
    MODELS.embed.map((m) => m.id),
    ['EMBEDDINGGEMMA_300M_Q4_0']
  )
  assert.equal(model('WHISPER_BASE_Q8_0').size, 81768585)
  assert.equal(model('QWEN3_4B_INST_Q4_K_M').size, 2497280256)
  // a Whisper downloads the voice activity model with it; an LLM doesn't
  assert.equal(sizeOf(model('WHISPER_TINY_Q8_0')), 43537433 + VAD_SIZE)
  assert.equal(sizeOf(model('LLAMA_3_2_1B_INST_Q4_0')), 773025824)
  assert.equal(sizeOf(null), 0)
  assert.equal(modelById('PARAKEET_TDT_0_6B_V3_Q8_0'), null, 'no Parakeet on a phone')
  assert.equal(modelById(null), null)
  // Llama 3.2 doesn't know Arabic, and asks its license to be accepted first
  assert.equal(model('LLAMA_3_2_1B_INST_Q4_0').noArabic, true)
  assert.equal(model('LLAMA_3_2_1B_INST_Q4_0').terms, 'llama')
  assert.equal(model('EMBEDDINGGEMMA_300M_Q4_0').terms, 'gemma')
})

test('nothing is picked until something is here; a stored pick is kept, else the default', () => {
  assert.equal(pickedOf('llm', [], 'QWEN3_4B_INST_Q4_K_M'), null)
  assert.equal(pickedOf('llm', ['LLAMA_3_2_1B_INST_Q4_0'], null)?.id, 'LLAMA_3_2_1B_INST_Q4_0')
  assert.equal(
    pickedOf('llm', ['LLAMA_3_2_1B_INST_Q4_0', 'QWEN3_1_7B_INST_Q4'], null)?.id,
    'QWEN3_1_7B_INST_Q4',
    'the default when it is here'
  )
  assert.equal(
    pickedOf('llm', ['LLAMA_3_2_1B_INST_Q4_0', 'QWEN3_1_7B_INST_Q4'], 'LLAMA_3_2_1B_INST_Q4_0')?.id,
    'LLAMA_3_2_1B_INST_Q4_0'
  )
  assert.equal(
    pickedOf('asr', ['WHISPER_SMALL_Q8_0'], 'WHISPER_BASE_Q8_0')?.id,
    'WHISPER_SMALL_Q8_0',
    'a stored pick that is not here gives way'
  )
})

test('iOS: the app’s allowance less QVAC’s mobile reserve; no figure, no verdict', () => {
  assert.equal(budgetOf(iphone(2 * GB), 'llm'), 2 * GB * 0.8)
  assert.equal(budgetOf(iphone(6 * GB), 'llm'), 6 * GB - GiB, 'the reserve stops at 1 GiB')
  assert.equal(budgetOf(iphone(0), 'llm'), null, 'a simulator: iOS sets no limit')
  assert.equal(budgetOf(iphone(null), 'asr'), null)
  assert.equal(budgetOf(null, 'asr'), null)
  assert.equal(verdictOf(model('QWEN3_1_7B_INST_Q4'), iphone(0)), 'unknown')
})

test('the verdicts on iPhones of the research’s tiers', () => {
  // a 4 GB iPhone 12 (killed at 2,098 MB): about 1.6 GB to give a model after Capy's own
  const weak = iphone(2.0 * GB)
  assert.equal(verdictOf(model('LLAMA_3_2_1B_INST_Q4_0'), weak), 'fits')
  assert.equal(verdictOf(model('QWEN3_1_7B_INST_Q4'), weak), 'fits')
  assert.equal(verdictOf(model('QWEN3_4B_INST_Q4_K_M'), weak), 'heavy')
  const weaker = iphone(1.2 * GB)
  assert.equal(verdictOf(model('QWEN3_1_7B_INST_Q4'), weaker), 'heavy')
  assert.equal(verdictOf(model('WHISPER_BASE_Q8_0'), weaker), 'fits')
  // an 8 GB Pro: about 6,144 MB for the app
  const strong = iphone(5.5 * GB)
  assert.equal(verdictOf(model('QWEN3_4B_INST_Q4_K_M'), strong), 'fits')
  // what this phone saw of a model decides past its floor
  assert.equal(verdictOf(model('QWEN3_4B_INST_Q4_K_M'), strong, { ran: true }), 'runs')
  assert.equal(verdictOf(model('QWEN3_4B_INST_Q4_K_M'), strong, { closed: true }), 'closed')
  assert.equal(
    verdictOf(model('QWEN3_4B_INST_Q4_K_M'), weak, { ran: true }),
    'heavy',
    'a run never makes a model fit a phone it doesn’t'
  )
})

const near = (actual: number | null, expected: number, message?: string) =>
  assert.ok(
    actual !== null && Math.abs(actual - expected) < 1,
    message ?? `${actual} ≈ ${expected}`
  )

test('Android: what is free above the killer’s line less the reserve, at most half the memory, and no LLM on a low-RAM phone or one under 4 GB', () => {
  // 8 GB, 4 GB free, the killer at 0.2 GB: 3.8 GB less its 20 %
  near(budgetOf(android(8 * GB), 'llm'), 3.8 * GB * 0.8)
  near(budgetOf(android(8 * GB, { available: 7.9 * GB, threshold: 0 }), 'llm'), 4 * GB, 'half')
  assert.equal(budgetOf(android(8 * GB, { available: null }), 'llm'), 4 * GB, 'no figure: half')
  assert.equal(budgetOf(android(8 * GB, { available: 0.1 * GB, threshold: 0.3 * GB }), 'llm'), 0)
  assert.equal(budgetOf(android(3 * GB), 'llm'), 0)
  near(budgetOf(android(3 * GB), 'asr'), 1.3 * GB * 0.8, 'Whisper still runs there')
  assert.equal(budgetOf(android(8 * GB, { lowRam: true }), 'embed'), 0)
  assert.equal(budgetOf(android(0), 'asr'), null)
  assert.equal(verdictOf(model('LLAMA_3_2_1B_INST_Q4_0'), android(3 * GB)), 'heavy')
  assert.equal(verdictOf(model('QWEN3_1_7B_INST_Q4'), android(6 * GB)), 'fits')
  assert.equal(verdictOf(model('QWEN3_4B_INST_Q4_K_M'), android(6 * GB)), 'heavy')
  assert.equal(verdictOf(model('QWEN3_4B_INST_Q4_K_M'), android(12 * GB)), 'fits')
})

test('a download needs twice the model and 500 MB free', () => {
  const small = model('WHISPER_SMALL_Q8_0')
  const need = 2 * sizeOf(small) + 500e6
  assert.deepEqual(diskOf(small, iphone(2 * GB, need)), { needs: need, free: need, ok: true })
  assert.equal(diskOf(small, iphone(2 * GB, need - 1)).ok, false)
  assert.equal(diskOf(small, iphone(2 * GB, null)).ok, true, 'no figure: nothing is held back')
  assert.equal(diskOf(small, null).free, null)
})

test('the card recommended: the default where it fits, else the lightest that does', () => {
  assert.equal(recommendedOf('llm', iphone(5.5 * GB))?.id, 'QWEN3_1_7B_INST_Q4')
  assert.equal(recommendedOf('llm', iphone(1.3 * GB))?.id, 'LLAMA_3_2_1B_INST_Q4_0')
  assert.equal(recommendedOf('llm', iphone(0.9 * GB)), null)
  assert.equal(recommendedOf('llm', android(3 * GB)), null)
  assert.equal(recommendedOf('asr', iphone(1.2 * GB))?.id, 'WHISPER_BASE_Q8_0')
  assert.equal(
    recommendedOf('llm', iphone(5.5 * GB), { QWEN3_1_7B_INST_Q4: { closed: true } })?.id,
    'LLAMA_3_2_1B_INST_Q4_0',
    'not one that closed Capy here'
  )
  assert.equal(recommendedOf('llm', null), null)
})

test('Android at load time: room above where the system starts killing apps', () => {
  const qwen = model('QWEN3_1_7B_INST_Q4')
  assert.equal(roomNow(qwen, android(8 * GB, { available: 3 * GB, threshold: 0.3 * GB })), true)
  assert.equal(roomNow(qwen, android(8 * GB, { available: 1.6 * GB, threshold: 0.3 * GB })), false)
  assert.equal(roomNow(qwen, android(8 * GB, { available: null })), true, 'no figure')
  assert.equal(roomNow(qwen, iphone(2 * GB)), true, 'iOS: the verdict is the check')
  assert.equal(roomNow(qwen, null), true)
})

test('the LLM waits for a phone that is hot, saving its battery, or low and unplugged', () => {
  const calm = { lowPower: false, thermal: 'nominal' as const, battery: 0.8, charging: false }
  assert.equal(holdOf(calm), null)
  assert.equal(holdOf(null), null)
  assert.match(holdOf({ ...calm, thermal: 'serious' }) || '', /warm/)
  assert.match(holdOf({ ...calm, thermal: 'critical' }) || '', /warm/)
  assert.equal(holdOf({ ...calm, thermal: 'fair' }), null)
  assert.match(holdOf({ ...calm, lowPower: true }) || '', /saving its battery/)
  assert.match(holdOf({ ...calm, battery: 0.1 }) || '', /battery is low/)
  assert.equal(holdOf({ ...calm, battery: 0.1, charging: true }), null, 'on a charger it runs')
  assert.equal(holdOf({ ...calm, battery: -1 }), null, 'the phone doesn’t say')
})

test('a model at least as heavy as one that closed Capy here is never “should run” (0.0.4 item 18)', () => {
  // the maintainer's iPhone: Llama 3.2 1B closed Capy while Qwen3 1.7B, bigger, read “should run”
  const phone = iphone(2.6 * GB)
  const history = { LLAMA_3_2_1B_INST_Q4_0: { closed: true } }
  const llama = model('LLAMA_3_2_1B_INST_Q4_0')
  const qwen = model('QWEN3_1_7B_INST_Q4')
  assert.equal(verdictOf(llama, phone, history.LLAMA_3_2_1B_INST_Q4_0, history), 'closed')
  assert.equal(verdictOf(qwen, phone, {}, history), 'bigger')
  assert.equal(verdictOf(model('QWEN3_4B_INST_Q4_K_M'), phone, {}, history), 'bigger')
  assert.equal(closedBelow(qwen, phone, history)?.id, 'LLAMA_3_2_1B_INST_Q4_0')
  assert.equal(recommendedOf('llm', phone, history), null, 'none recommended over it')
  // one that ran here keeps its own word; a lighter one isn't judged by a heavier one's close
  assert.equal(verdictOf(qwen, phone, { ran: true }, history), 'runs')
  const heavy = { QWEN3_4B_INST_Q4_K_M: { closed: true } }
  assert.equal(verdictOf(qwen, phone, {}, heavy), 'fits')
  assert.equal(recommendedOf('llm', phone, heavy)?.id, 'QWEN3_1_7B_INST_Q4')
  assert.equal(closedBelow(qwen, phone), null)
  // Whisper's kind is judged by its own
  assert.equal(verdictOf(model('WHISPER_BASE_Q8_0'), phone, {}, history), 'fits')
})

test('only a model that may fit runs by itself after a call', () => {
  assert.equal(mayRun('runs'), true)
  assert.equal(mayRun('fits'), true)
  assert.equal(mayRun('unknown'), true, 'an older build that can’t measure, as before')
  assert.equal(mayRun('heavy'), false)
  assert.equal(mayRun('closed'), false)
  assert.equal(mayRun('bigger'), false)
})

test('the LLM’s context: 4,096 tokens, 2,048 once those didn’t fit here', () => {
  assert.equal(ctxOf(undefined), CTX)
  assert.equal(ctxOf({ ran: true }), CTX)
  assert.equal(ctxOf({ ctx: SMALL_CTX }), 2048)
  assert.equal(ctxOf({ ctx: 999 }), CTX, 'only the one the worker takes')
})
