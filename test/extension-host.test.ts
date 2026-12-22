import './ts-imports.ts'
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const src = (path: string) => {
  const ts = new URL('../src/' + path + '.ts', import.meta.url)
  return existsSync(fileURLToPath(ts)) ? ts.href : ts.href + 'x'
}
const sent: any[] = []
const listeners: ((message: any) => void)[] = []
;(globalThis as any).__DEV__ = false
for (const name of ['expo-clipboard', 'expo-document-picker', 'expo-sharing']) {
  mock.module(name, { exports: {} })
}
mock.module('@react-navigation/native', { exports: { useRoute() {} } })
mock.module('expo-file-system', { exports: { File: class {}, Paths: {} } })
mock.module(src('worker/bus'), {
  exports: {
    send: (message: any) => sent.push(message),
    on: (fn: (message: any) => void) => {
      listeners.push(fn)
      return () => {}
    }
  }
})
mock.module(src('i18n'), {
  exports: { t: (text: string) => text, lang: 'en', rtl: false, form() {} }
})
mock.module(src('ui/index'), { exports: {} })
mock.module(src('theme/theme'), { exports: { useTheme() {} } })
mock.module(src('store/rooms'), { exports: { useRoom() {} } })
mock.module(src('store/roomList'), { exports: { unreadCount() {} } })
mock.module(src('lock/gate'), { exports: { askWordsGate: async () => true } })
mock.module(src('screens/call/state/toast'), { exports: { toast() {} } })
mock.module(src('lib/picking'), { exports: { opened() {}, PickError: class {} } })
mock.module(src('screens/settings/parts/Page'), { exports: { Page() {}, Note() {} } })
mock.module(src('screens/settings/parts/ChoiceSheet'), { exports: { ChoiceSheet() {} } })
mock.module(src('ui/QrCode'), { exports: { QrCode() {} } })

const { host } = await import('../src/extension/host.ts')

test('the extension gets the organizations’ pipe and the contacts, never the words or the devices', () => {
  host.send('create-org-invite', { orgId: 'a' })
  host.send('get-room-org', { roomId: 'r' })
  host.send('get-contacts')
  assert.deepEqual(
    sent.map((message) => message.type),
    ['create-org-invite', 'get-room-org', 'get-contacts']
  )
  for (const type of [
    'words-send-start',
    'words-offer-accept',
    'add-device',
    'get-devices',
    'logout'
  ]) {
    assert.throws(() => host.send(type), /not lent/, type)
  }
  const heard: string[] = []
  for (const type of ['words-send-state', 'devices', 'org']) host.on(type, () => heard.push(type))
  for (const type of ['words-send-state', 'devices', 'org']) {
    for (const fn of listeners) fn({ type })
  }
  assert.deepEqual(heard, ['org'])
})
