// The local Expo modules behind notifications while Capy is closed (src/push/index.ts): CapyPush on
// iOS (modules/capy-push: Firebase's topics and the extension's table), CapyStay on Android
// (modules/capy-stay: the foreground service that keeps the worker connected). Null in a build that
// has neither (an update of the JavaScript reaching an older app, or a build without the
// maintainer's Firebase config): then Settings says this build can't, and nothing else changes.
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
  // 0.0.5: the count the app put on the icon, which the extension adds a push's one to while Capy
  // is closed (src/store/badge.ts). Missing in a 0.0.4 build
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
