// The boot guard's word that this bundle started (modules/capy-ota): said once
// the first screen is up (App.tsx, when the splash goes: the fonts and assets loaded and the worker
// answered). An over-the-air bundle that is launched and never gets here is given up on at the next
// launch, which boots the app's own bundle. The version is this bundle's own (package.json, built
// into it), so the app's own bundle never confirms an over-the-air one. A build without the module
// (0.0.2 and older) has no guard, and nothing happens.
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
