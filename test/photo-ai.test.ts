import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MAX_INSTRUCTION, STYLES, fitOf, nextDownload, sayOf } from '../src/ai/photo.ts'

test('the worker’s fit answer is read as fits, too large or unknown, never more', () => {
  assert.deepEqual(
    fitOf({ verdict: 'fits', need: null, free: 9e9, size: 5125796238, cached: true }),
    { verdict: 'fits', need: null, free: 9e9, size: 5125796238, cached: true }
  )
  assert.deepEqual(fitOf({ verdict: 'too-large', need: 6e9, free: 3e9, size: 5e9 }), {
    verdict: 'too-large',
    need: 6e9,
    free: 3e9,
    size: 5e9,
    cached: false
  })
  assert.equal(
    fitOf({ verdict: 'unavailable' }).verdict,
    'unavailable',
    'a build without the model'
  )
  for (const said of [null, undefined, {}, { verdict: 'tight' }, { verdict: 'checking' }]) {
    assert.equal(fitOf(said).verdict, 'unknown', JSON.stringify(said))
  }
  assert.deepEqual(fitOf({ verdict: 'fits', need: -1, free: 'lots', size: Infinity }), {
    verdict: 'fits',
    need: null,
    free: null,
    size: null,
    cached: false
  })
})

test('a style sends its English words, typed words go as typed', () => {
  const cartoon = STYLES[0]
  assert.equal(sayOf('Desenho animado', cartoon, 'Desenho animado'), cartoon.say)
  assert.equal(
    sayOf('Desenho animado, de óculos', cartoon, 'Desenho animado'),
    'Desenho animado, de óculos'
  )
  assert.equal(sayOf('  deixa em estilo animado ', null, ''), 'deixa em estilo animado')
  assert.equal(sayOf('   ', null, ''), '')
  assert.equal(
    new Set(STYLES.map((style) => style.label)).size,
    STYLES.length,
    'one chip per style'
  )
  assert.ok(STYLES.every((style) => style.say.length <= MAX_INSTRUCTION))
})

test('the download line follows the summed progress, waits and ends at 100%', () => {
  const size = 5125796238
  const going = nextDownload(
    null,
    { t: 'progress', percentage: 40, downloaded: 2e9, total: size },
    size
  )
  assert.deepEqual(going, { percentage: 40, downloaded: 2e9, total: size, waiting: false })
  const waiting = nextDownload(going, { t: 'waiting', kind: 'image' }, size)
  assert.deepEqual(
    waiting,
    { ...going, waiting: true },
    'the numbers stay while it looks for the source'
  )
  assert.deepEqual(nextDownload(waiting, { t: 'resumed', kind: 'image' }, size), going)
  assert.equal(
    nextDownload(going, { t: 'progress', percentage: 100 }, size),
    null,
    'loading, not downloading'
  )
  assert.deepEqual(nextDownload(null, { t: 'progress', percentage: 5 }, size), {
    percentage: 5,
    downloaded: 0,
    total: size,
    waiting: false
  })
  assert.equal(nextDownload(null, { t: 'waiting' }, null)?.total, 0)
})
