// Capy's boot guard (CapyOtaGuard.kt) as JavaScript sees it: confirm(version), said once the view's
// first screen is up (src/lib/ota.ts). Expo Modules API: Module, Function.
package dev.ciranda.capy.ota

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CapyOtaModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CapyOta")

    Function("confirm") { version: String ->
      val context = appContext.reactContext ?: return@Function false
      CapyOtaGuard.confirm(context, version)
    }
  }
}
