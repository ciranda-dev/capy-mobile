import { requireOptionalNativeModule } from 'expo-modules-core'
import pkg from '../../package.json'

const native = requireOptionalNativeModule<{ confirm(version: string): boolean }>('CapyOta')
let confirmed = false

export function confirmBoot() {
  if (confirmed) return
  confirmed = true
  try {
    native?.confirm(pkg.version)
  } catch (err) {
    console.error('ota confirm:', err)
  }
}
