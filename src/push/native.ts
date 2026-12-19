import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo-modules-core'

export type NativePush = {
  available(): boolean
  start(apnsHex: string): Promise<boolean>
  subscribe(topic: string): Promise<boolean>
  unsubscribe(topic: string): Promise<boolean>
  stop(): Promise<boolean>
  writeTable(json: string): boolean
  clearTable(): boolean
  writeBadge?(count: number): boolean
}

export type NativeStay = {
  start(title: string, text: string, channel: string): boolean
  stop(): boolean
  running(): boolean
}

export const push =
  Platform.OS === 'ios' ? requireOptionalNativeModule<NativePush>('CapyPush') : null
export const stay =
  Platform.OS === 'android' ? requireOptionalNativeModule<NativeStay>('CapyStay') : null
