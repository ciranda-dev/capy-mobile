// Capy's lock module (src/lock/README.md): the PIN of Lock Capy and the keystore's seal, the two
// things of the lock JavaScript must never hold. The PIN's record (a slow hash, its salt and
// parameters, the tries and the wait) is a file sealed by a key of the Android Keystore and is
// checked here; JavaScript sends the six digits it drew on Capy's keypad and hears back only
// { ok, waitMs, left } (and whether one is set, or can't be read). The seal is AES-GCM under
// another Keystore key, for what the worker asks main to seal on a computer (a secure room's
// file, a linked device's own key: capy-worker's seal.js). Expo Modules API: Module, AsyncFunction.
// The capture signal is iOS's (CaptureWatch.swift): on Android the screens that show the words set
// FLAG_SECURE (expo-screen-capture), which keeps them out of screenshots, recordings, casting and
// the recent apps, so nothing here watches for one and isCaptured is always false.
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

    // "Forgot your PIN?": only on the worker's word that a reset was proved (another device
    // approved, the 24 words checked) or that a Log out and erase finished (src/lock/pin.ts)
    AsyncFunction("forget") { -> lock().forget() }

    // The seal: base64 of the nonce and the text sealed with its tag, or null when it can't be done
    AsyncFunction("seal") { text: String -> CapySeal.seal(text) }

    AsyncFunction("open") { sealed: String -> CapySeal.open(sealed) }

    // A secret on the clipboard for a while (Settings → Recovery words, Copy words): marked
    // sensitive (Android 13+ shows no preview of it), and cleared when its time is up, if it is
    // still the clip there (a later copy of something else is left alone); nothing of it is kept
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
