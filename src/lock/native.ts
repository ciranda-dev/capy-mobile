// The local Expo module (modules/capy-lock): the PIN's record and tries in the platform's keystore,
// and its seal. Null in a build that has no module (an update of the JavaScript reaching an older
// app): then no PIN can be set here, and what the worker asks to seal stays plain, as on a
// computer with no keychain.
import { requireOptionalNativeModule } from 'expo-modules-core'

// What the module answers: never the PIN or its record, only whether a try opened it, the wait
// it started and the tries left before one (broken: a record that can't be read or checked)
export type NativeAnswer = {
  ok: boolean
  waitMs: number
  left: number
  broken?: boolean
  set?: boolean
  reason?: 'invalid' | 'set'
}

export type NativeStatus = { set: boolean; broken: boolean; waitMs: number; left: number }

export type NativeLock = {
  // The capture signal (iOS; always false on Android, whose FLAG_SECURE covers it): the screen is
  // being recorded, mirrored, sent over AirPlay or remote-controlled now; onCapture when it changes
  isCaptured?(): Promise<boolean>
  addListener?(
    event: 'onCapture',
    listener: (event: { captured?: boolean }) => void
  ): { remove(): void }
  status(): Promise<NativeStatus>
  set(pin: string): Promise<{ ok: boolean; reason?: 'invalid' | 'set' }>
  verify(pin: string): Promise<NativeAnswer>
  change(current: string, next: string): Promise<NativeAnswer>
  remove(current: string): Promise<NativeAnswer>
  forget(): Promise<boolean>
  seal(text: string): Promise<string | null>
  open(sealed: string): Promise<string | null>
  // 0.0.2: a secret on the clipboard for `seconds`, on this phone only (iOS: never Handoff's
  // Universal Clipboard; Android: marked sensitive) and cleared by itself when they are up.
  // Missing in a build from before: then nothing offers to copy a secret
  copySecret?(text: string, seconds: number): Promise<boolean>
}

export const native = requireOptionalNativeModule<NativeLock>('CapyLock')
