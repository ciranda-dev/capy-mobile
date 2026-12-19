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
