package dev.ciranda.capy.lock

import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PersistableBundle
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CapyLockModule : Module() {
  private fun lock(): PinLock {
    val context = appContext.reactContext ?: throw IllegalStateException("No context")
    return PinLock.of(context)
  }

  override fun definition() = ModuleDefinition {
    Name("CapyLock")

    Events("onCapture")

    AsyncFunction("status") { -> lock().status() }

    AsyncFunction("set") { pin: String -> lock().set(pin) }

    AsyncFunction("verify") { pin: String -> lock().verify(pin) }

    AsyncFunction("change") { current: String, next: String -> lock().change(current, next) }

    AsyncFunction("remove") { current: String -> lock().remove(current) }

    AsyncFunction("forget") { -> lock().forget() }

    AsyncFunction("seal") { text: String -> CapySeal.seal(text) }

    AsyncFunction("open") { sealed: String -> CapySeal.open(sealed) }

    AsyncFunction("copySecret") { text: String, seconds: Double ->
      val context = appContext.reactContext ?: throw IllegalStateException("No context")
      val manager = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
      val clip = ClipData.newPlainText("", text)
      if (Build.VERSION.SDK_INT >= 33) {
        clip.description.extras = PersistableBundle().apply {
          putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true)
        }
      }
      manager.setPrimaryClip(clip)
      val stamp = if (Build.VERSION.SDK_INT >= 26) manager.primaryClipDescription?.timestamp else null
      Handler(Looper.getMainLooper()).postDelayed({
        try {
          val now = manager.primaryClipDescription
          val ours = stamp == null || now == null ||
            (Build.VERSION.SDK_INT >= 26 && now.timestamp == stamp)
          if (ours) {
            if (Build.VERSION.SDK_INT >= 28) manager.clearPrimaryClip()
            else manager.setPrimaryClip(ClipData.newPlainText("", ""))
          }
        } catch (_: Exception) {}
      }, (seconds.coerceAtLeast(1.0) * 1000).toLong())
      true
    }

    AsyncFunction("isCaptured") { -> false }
  }
}
