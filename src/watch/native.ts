import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo-modules-core'

export type WatchStatus = {
  supported: boolean
  paired: boolean
  installed: boolean
  reachable: boolean
}
export type WatchCode = { nameplate: string; secret: string }

type Native = {
  status(): Promise<WatchStatus>
  newCode(): Promise<WatchCode>
  sendLink(nameplate: string, secret: string, again: boolean): Promise<boolean>
  cancelLink(): Promise<void>
  setGateways(json: string): Promise<void>
  addListener(name: 'status', fn: (status: WatchStatus) => void): { remove(): void }
}

// an Apple Watch pairs only with an iPhone
export const native =
  Platform.OS === 'ios' ? requireOptionalNativeModule<Native>('CapyWatch') : null

export const NO_WATCH: WatchStatus = {
  supported: false,
  paired: false,
  installed: false,
  reachable: false
}
