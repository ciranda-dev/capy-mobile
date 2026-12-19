import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkInvite, parseInvite } from '../src/lib/invite.ts'

const OPEN = 'y'.repeat(106)
const SECURE = 'b'.repeat(112)

test('the bare invite and the capy:// forms read', () => {
  for (const text of [
    OPEN,
    '  ' + OPEN.slice(0, 50) + '\n' + OPEN.slice(50).toUpperCase(),
    'capy://join/' + OPEN,
    'capy://join?invite=' + OPEN,
    'capy://' + OPEN,
    'capy://join#' + OPEN
  ]) {
    assert.equal(parseInvite(text), OPEN, text.slice(0, 24))
  }
  assert.equal(parseInvite('capy://device/' + OPEN), null, 'a device link holds no room invite')
})

test('the web link reads back like the capy:// form', () => {
  for (const text of [
    'https://capy.ciranda.dev/join#' + OPEN,
    '  https://capy.ciranda.dev/join#' + OPEN + '\n',
    'HTTPS://CAPY.CIRANDA.DEV/JOIN#' + OPEN.toUpperCase(),
    'https://capy.ciranda.dev/join/' + OPEN,
    'https://capy.ciranda.dev/join?invite=' + OPEN
  ]) {
    assert.equal(parseInvite(text), OPEN, text.slice(0, 40))
  }
  assert.equal(parseInvite('https://capy.ciranda.dev/join#' + SECURE), SECURE, 'a secure room’s')
})

test('a web link of another page or place is no invite', () => {
  for (const text of [
    'https://capy.ciranda.dev/joinx#' + OPEN,
    'https://capy.ciranda.dev/downloads#' + OPEN,
    'http://capy.ciranda.dev/join#' + OPEN,
    'https://evil.example/join#' + OPEN,
    'https://capy.ciranda.dev.evil.example/join#' + OPEN
  ]) {
    assert.equal(parseInvite(text), null, text.slice(0, 40))
  }
  assert.equal(checkInvite('https://capy.ciranda.dev/join').state, 'alphabet', 'no invite in it')
  assert.equal(
    checkInvite('https://capy.ciranda.dev/join?invite=' + OPEN.slice(0, 30)).state,
    'length',
    'a cut one says how long it is'
  )
})
