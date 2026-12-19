// edge to edge the window no longer resizes for the keyboard, so the content's bottom follows the IME inset here
package dev.ciranda.capy.keyboard

import android.app.Activity
import android.view.ViewGroup
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CapyKeyboardModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CapyKeyboard")

    Function("lift") { on: Boolean ->
      wanted = on
      val activity = appContext.currentActivity ?: return@Function false
      activity.runOnUiThread { apply(activity) }
      true
    }

    OnActivityEntersForeground {
      val activity = appContext.currentActivity ?: return@OnActivityEntersForeground
      activity.runOnUiThread { apply(activity) }
    }
  }

  private fun apply(activity: Activity) {
    val content = activity.findViewById<ViewGroup>(android.R.id.content) ?: return
    if (wanted) {
      ViewCompat.setOnApplyWindowInsetsListener(content) { view, insets ->
        val ime = WindowInsetsCompat.Type.ime()
        val keyboard = if (insets.isVisible(ime)) insets.getInsets(ime).bottom else 0
        if (view.paddingBottom != keyboard) {
          view.setPadding(view.paddingLeft, view.paddingTop, view.paddingRight, keyboard)
        }
        insets
      }
    } else {
      ViewCompat.setOnApplyWindowInsetsListener(content, null)
      if (content.paddingBottom != 0) {
        content.setPadding(content.paddingLeft, content.paddingTop, content.paddingRight, 0)
      }
    }
    ViewCompat.requestApplyInsets(content)
  }

  companion object {
    @Volatile private var wanted = false
  }
}
