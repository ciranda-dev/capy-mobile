// This phone's settings that Settings writes and the other areas read, under the desktop's own key
// names (renderer/js/settings.js) so a report's flags, the meetings' reminders and the chat read
// the same words on both. They live in the foundation's store (src/store/settings.ts, a JSON file
// of this phone); a key it has no default for takes the one here. Phone-only keys say so.
import { useSyncExternalStore } from 'react'
import * as settings from '../../store/settings'
import { forgetOpened } from '../../navigation/opened'
import { forgetRoomPrefsMigrated, forgetRoomsHere } from '../../store/rooms'
import { forget as forgetReminders } from '../../store/reminders'

export const DEFAULTS = {
  // Privacy & security: the worker gets these as { type: 'privacy' } (boot.ts)
  readReceipts: true,
  typing: true,
  // Online status before 1.0.12, this phone's own switch (the worker still obeys it). Since then
  // the switch is the Invisible status's lasting form: status.ts turns an old off into Invisible
  // and then this back on, so nothing here hides you by itself any more
  online: true,
  // Link previews (13.17): the sender's worker fetches a typed link's page. Off until the person
  // turns it on (privacy first: no web request by default; the desktop's 1.0.11 default too)
  linkPreviews: false,
  // Ask before opening links (1.0.12, 16h): a message's link opens in the browser only once its
  // person says so in "Open this link?"; its "Don't ask again" turns this off
  askBeforeLinks: true,
  // Download automatically (1.0.12, 16s): off, only messages, stickers and GIFs of up to 8 MB come
  // by themselves, the rest waits for its Download. The worker enforces it ({ type: 'privacy' })
  downloads: true,
  // Lock Capy (15.14, 1.0.12 16d): 'off' or 'biometric' (Face ID / the fingerprint), the desktop's
  // `lock` key ('touchid' there). A PIN that is set locks whatever this says (its record is the
  // lock module's, src/lock), so clearing this file can't turn it off. null until picked: then the
  // switch of before 1.0.12, appLock, is read in its place (lockSetting)
  lock: null as 'off' | 'biometric' | null,
  appLock: false,
  // Phone only: how long Capy may be in the background before the lock asks again, in seconds
  lockAfter: 60,
  // The privacy screen (10.15): messages blurred, tap one to peek. Only this phone changes
  privacyScreen: false,
  // Notifications, while Capy is open (spec §6: no server wakes a phone)
  notifications: true,
  previews: true,
  mentions: true,
  sound: true,
  dnd: false,
  meetingReminder: '10', // 'off' | '0' | '5' | '10' | '15', minutes before (meetings schedules them)
  // Phone only, 0.0.4 (item 17, src/push), both on unless the person turns them off (the
  // maintainer's call: messages and calls should reach a phone). iOS: notifications while Capy is
  // closed (blind-push through Firebase to Apple, nothing readable in them). Android: Stay connected
  // in the background (a foreground service with a wakelock, no Firebase)
  pushWhenClosed: true,
  stayConnected: true,
  // Phone only: a call keeps running when Capy leaves the front (iOS audio mode, Android's
  // foreground service; the call area reads it)
  keepCallInBackground: true,
  // Phone only, 0.0.11 (design-1.0.21/handset-mode.md): in a call with the camera off, held to the
  // ear the sound goes to the earpiece and the screen turns off, and back when it comes away. On by
  // default: it is what a phone does. The proximity sensor is read only then, and nothing of it is
  // kept or sent (media/handset.ts)
  handsetMode: true,
  // 0.0.4 (desktop 1.0.17): the voice filter left Capy, so the voiceFilter, stutterSmooth and
  // voiceFilterLive a phone kept before are read by nothing: voice messages go as recorded
  // A photo or a video message from the front camera goes as the panel shows it (a mirror)
  sendAsSeen: true,
  // Notes & AI: transcribe my voice in calls. Off by default on a phone (battery and heat, spec §2)
  transcribe: false,
  // Notes & AI (0.0.2): after a call this phone writes your minutes, then the suggestions (the
  // desktop's keys and defaults: on, and nothing runs until a minutes model is here); captions shown
  // in calls (the call area's switch too), translated to a language or 'off'; the language you
  // speak, 'auto' to detect it; the model picked of each kind (null until one is downloaded); the
  // model licenses accepted here ({ llama, gemma })
  autoMinutes: true,
  suggestFindings: true,
  suggestQuestions: true,
  captions: false,
  captionLanguage: 'off',
  // 1.0.21: the language a message's Translate goes to (Translate to… sets it too), the desktop's
  // key; null is the app's own language
  translateTo: null as string | null,
  speechLanguage: 'auto',
  asrModel: null as string | null,
  llmModel: null as string | null,
  modelTerms: {} as Record<string, boolean>,
  // Help & feedback: error reports go only when sent, unless this is on
  autoErrorReports: false,
  // Appearance: 0-4, the five looks as accents (the foundation's ThemeProvider paints it)
  accent: 0,
  // identity key -> when its 24 words were last checked (Recovery words → Check 3 words)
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

// One setting, and a redraw when it changes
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

// The lock that was picked here: 'biometric' or 'off' (a PIN is the lock module's, src/lock)
export function lockSetting(): 'off' | 'biometric' {
  const lock = get('lock')
  if (lock === 'off' || lock === 'biometric') return lock
  return get('appLock') === true ? 'biometric' : 'off'
}

export const LOCK_AFTER = [0, 60, 300, 900, 3600] as const

// When the words of an identity were last tested, per identity key so another identity on this
// phone doesn't inherit it (the desktop's ui.js backupCheckedAt)
export function backupCheckedAt(key?: string | null) {
  if (!key) return null
  const at = (get('backupChecked') || {})[key]
  return typeof at === 'number' ? at : null
}

export function markBackupChecked(key: string) {
  set('backupChecked', { ...(get('backupChecked') || {}), [key]: Date.now() })
}

// Log out and erase: the identity's test date goes too
export function forgetBackup(key: string) {
  const { [key]: _gone, ...rest } = get('backupChecked') || {}
  set('backupChecked', rest)
  // …and what the on-device AI kept of it here: the calls it prepared, the suggestions it found
  // (src/ai/after-call.ts; the worklet's own folders go with the worker's erase)
  try {
    require('../../ai/after-call').forgetIdentity(key)
  } catch {}
}

// "Log out and erase": what this phone's settings kept of the identity goes with it (the backup
// check, that it opened here, that its room prefs went to the account, and its rooms' pins, mutes
// and reads)
export function forgetIdentityHere(key: string) {
  forgetBackup(key)
  forgetReminders(key) // where it stood on saving the words, the lock and a device (0.0.4)
  forgetOpened(key)
  forgetRoomPrefsMigrated(key)
  forgetRoomsHere()
}
