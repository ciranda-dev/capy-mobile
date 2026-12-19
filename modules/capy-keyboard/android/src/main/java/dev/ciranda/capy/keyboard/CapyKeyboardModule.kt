// The keyboard on Android (src/ui/keyboard.ts useKeyboardLift). Edge to edge (React Native 0.83's
// edgeToEdgeEnabled; Android 15 and later enforce it) the activity's window no longer resizes for
// the keyboard, and React Native says the keyboard's height once, in keyboardDidShow, to a
// JavaScript thread that may be busy: a screen that pads itself by that height in JavaScript sits
// under the keyboard until JavaScript gets to it (on a phone catching up with its rooms, seconds),
// and keeps a height read mid-way for as long as the keyboard stays. Here Android itself does what
// adjustResize used to: while a screen asks for it, the app's content ends where the keyboard
// begins, from the window's own insets each time they change, so React Native lays the screen out
// above the keyboard as it opens, on the UI thread, whatever JavaScript is doing. A Modal is a
// window of its own and keeps its own padding (ui/Chrome.tsx Sheet).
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

    // on: the app's content ends where the keyboard begins; off: it runs to the screen's bottom,
    // under the keyboard, as before
    Function("lift") { on: Boolean ->
      wanted = on
      val activity = appContext.currentActivity ?: return@Function false
      activity.runOnUiThread { apply(activity) }
      true
    }

    // A new activity's content (the old one went with its views) gets what the screens asked for
    OnActivityEntersForeground {
      val activity = appContext.currentActivity ?: return@OnActivityEntersForeground
      activity.runOnUiThread { apply(activity) }
    }
  }

  private fun apply(activity: Activity) {
    val content = activity.findViewById<ViewGroup>(android.R.id.content) ?: return
    if (wanted) {
      // The insets go on to the views inside unchanged: only the content's own bottom moves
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
    // What the screens asked for, kept for an activity that comes after
    @Volatile private var wanted = false
  }
}
