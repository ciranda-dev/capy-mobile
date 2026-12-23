import { useSyncExternalStore } from 'react'
import * as settings from '../../store/settings'
import { forgetOpened } from '../../navigation/opened'
import { forgetRoomsHere } from '../../store/rooms'
import { forgetRoomPrefsMigrated } from '../../store/roomPrefs'
import { forget as forgetReminders } from '../../store/reminders'
import { forgetMissed } from '../call/state/missed'

export const DEFAULTS = {
  readReceipts: true,
  typing: true,
  online: true,
  linkPreviews: false,
  askBeforeLinks: true,
  downloads: true,
  // a set PIN locks whatever this says, so clearing this file can't turn the lock off
  lock: null as 'off' | 'biometric' | null,
  appLock: false,
  lockAfter: 60,
  privacyScreen: false,
  notifications: true,
  previews: true,
  mentions: true,
  sound: true,
  dnd: false,
  meetingReminder: '10',
  pushWhenClosed: true,
  stayConnected: true,
  keepCallInBackground: true,
  handsetMode: true,
  audioOnly: false,
  noiseSuppression: true,
  sendAsSeen: true,
  transcribe: false,
  autoMinutes: true,
  suggestFindings: true,
  suggestQuestions: true,
  captions: false,
  captionLanguage: 'off',
  translateTo: null as string | null,
  readAloudSpeed: 1,
  readAloudVoices: {} as Record<string, string>,
  readAloudHere: false,
  speechLanguage: 'auto',
  asrModel: null as string | null,
  llmModel: null as string | null,
  modelTerms: {} as Record<string, boolean>,
  autoErrorReports: false,
  accent: 0,
  backupChecked: {} as Record<string, number>
}

export type PrefKey = keyof typeof DEFAULTS

export function get<K extends PrefKey>(key: K): (typeof DEFAULTS)[K] {
  const value = settings.get(key)
  return value === undefined || value === null ? DEFAULTS[key] : value
}

export function set<K extends PrefKey>(key: K, value: (typeof DEFAULTS)[K]) {
  settings.set(key, value)
}

export function usePref<K extends PrefKey>(key: K): (typeof DEFAULTS)[K] {
  return useSyncExternalStore(settings.subscribe, () => get(key))
}

export function privacy() {
  return {
    readReceipts: get('readReceipts') !== false,
    typing: get('typing') !== false,
    online: get('online') !== false,
    linkPreviews: get('linkPreviews') === true,
    downloads: get('downloads') !== false
  }
}

export function lockSetting(): 'off' | 'biometric' {
  const lock = get('lock')
  if (lock === 'off' || lock === 'biometric') return lock
  return get('appLock') === true ? 'biometric' : 'off'
}

export const LOCK_AFTER = [0, 60, 300, 900, 3600] as const

export function backupCheckedAt(key?: string | null) {
  if (!key) return null
  const at = (get('backupChecked') || {})[key]
  return typeof at === 'number' ? at : null
}

export function markBackupChecked(key: string) {
  set('backupChecked', { ...(get('backupChecked') || {}), [key]: Date.now() })
}

export function forgetBackup(key: string) {
  const { [key]: _gone, ...rest } = get('backupChecked') || {}
  set('backupChecked', rest)
  try {
    require('../../ai/after-call').forgetIdentity(key)
  } catch {}
}

export function forgetIdentityHere(key: string) {
  forgetBackup(key)
  forgetReminders(key)
  forgetMissed(key)
  forgetOpened(key)
  forgetRoomPrefsMigrated(key)
  forgetRoomsHere()
}
