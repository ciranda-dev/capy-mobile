/* global __DEV__ */
import { useRoute } from '@react-navigation/native'
import type { Params } from '../navigation/types'
import * as Clipboard from 'expo-clipboard'
import * as DocumentPicker from 'expo-document-picker'
import * as Sharing from 'expo-sharing'
import { File, Paths } from 'expo-file-system'
import * as bus from '../worker/bus'
import * as i18n from '../i18n'
import * as ui from '../ui'
import { useTheme } from '../theme/theme'
import { useRoom } from '../store/rooms'
import { unreadCount } from '../store/roomList'
import { askWordsGate } from '../lock/gate'
import { toast } from '../screens/call/state/toast'
import { opened, PickError } from '../lib/picking'
import { Page, Note } from '../screens/settings/parts/Page'
import { ChoiceSheet } from '../screens/settings/parts/ChoiceSheet'
import { QrCode } from '../ui/QrCode'

async function pickText() {
  let result
  try {
    result = await opened(
      'extension',
      () => DocumentPicker.getDocumentAsync({ multiple: false, copyToCacheDirectory: true }),
      () => i18n.t('Capy couldn’t open your files. Try again.')
    )
  } catch (err) {
    if (!(err instanceof PickError)) throw err
    toast(err.message)
    return null
  }
  const asset = result && !result.canceled ? result.assets?.[0] : null
  if (!asset) return null
  const file = new File(asset.uri)
  try {
    return await file.text()
  } finally {
    file.delete()
  }
}

async function shareText(name: string, text: string, mimeType: string) {
  const file = new File(Paths.cache, name)
  if (file.exists) file.delete()
  file.create()
  file.write(text)
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: name })
}

// the pipe is lent for organizations and the little of the core their screens read, never the words or the devices
const CORE = new Set([
  'identity',
  'error',
  'get-contacts',
  'contacts',
  'test-bootstrap-node',
  'bootstrap-node'
])
const lent = (type: string) => CORE.has(type) || /(^|-)orgs?(-|$)/.test(type)

let identity: bus.Message | null = null
bus.on((message) => {
  if (message.type === 'identity') identity = message
})

export const host = {
  send: (type: string, payload: object = {}) => {
    if (!lent(type)) throw new Error(type + ' is not lent to the extension')
    bus.send({ ...payload, type })
  },
  on: (type: string, fn: (message: bus.Message) => void) =>
    bus.on((message) => {
      if (message.type === type && lent(type)) fn(message)
    }),
  identity: () => identity,
  lang: () => i18n.lang,
  rtl: () => i18n.rtl,
  form: i18n.form,
  navigate: (name: string, params?: Params) => require('../navigation').navigate(name, params),
  goBack: () => require('../navigation').goBack(),
  useParams: () => (useRoute().params ?? {}) as Record<string, any>,
  useTheme,
  useRoom,
  unread: unreadCount,
  unlock: (reason: string) => askWordsGate('confirm', reason),
  copy: (text: string) => Clipboard.setStringAsync(text).then(() => {}),
  paste: () => Clipboard.getStringAsync(),
  pickText,
  shareText,
  toast,
  dev: __DEV__,
  ui: { ...ui, QrCode, Page, Note, ChoiceSheet }
}

export type Host = typeof host
