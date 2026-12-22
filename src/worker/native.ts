import { Platform } from 'react-native'
import { requireOptionalNativeModule } from 'expo-modules-core'

export type MulticastLock = { hold(): void; release(): void }

// iOS waits for Apple's multicast entitlement, and an Android build from before the module has no lock
export const multicastLock =
  Platform.OS === 'android' ? requireOptionalNativeModule<MulticastLock>('CapyMulticast') : null
