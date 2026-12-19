// Stay connected in the background (CapyStayService.kt): started and stopped by src/push/stay.ts as
// the person's switch says, with the notification's words in the app's language.
// Expo Modules API: Module, Function.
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
        // Android refused the start (Capy not in front, Android 12+)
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
