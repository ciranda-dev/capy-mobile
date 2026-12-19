package dev.ciranda.capy.stay

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CapyStayModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CapyStay")

    Function("start") { title: String, text: String, channel: String ->
      val context = appContext.reactContext ?: return@Function false
      try {
        CapyStayService.start(context, title, text, channel)
        true
      } catch (err: Exception) {
        false
      }
    }

    Function("stop") {
      appContext.reactContext?.let { CapyStayService.stop(it) }
      true
    }

    Function("running") { CapyStayService.running }
  }
}
