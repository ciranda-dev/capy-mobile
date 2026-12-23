import { requireOptionalNativeModule } from 'expo-modules-core'

export type NativeAnswer = {
  ok: boolean
  waitMs: number
  left: number
  broken?: boolean
  damaged?: boolean
  set?: boolean
  reason?: 'invalid' | 'set'
}

export type NativeStatus = {
  set: boolean
  broken: boolean
  damaged?: boolean
  waitMs: number
  left: number
}

export type NativeLock = {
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
  copySecret?(text: string, seconds: number): Promise<boolean>
}

export const native = requireOptionalNativeModule<NativeLock>('CapyLock')
