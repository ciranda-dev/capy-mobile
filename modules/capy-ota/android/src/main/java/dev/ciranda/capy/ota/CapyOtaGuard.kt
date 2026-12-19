// Capy's boot guard for the over-the-air bundle (STRUCTURE.md, "Over-the-air updates"). pear-runtime-react-native's
// boot code (patched into MainApplication.kt at prebuild) picks pear-runtime/ota/app.bundle when its
// version is newer than the app's, and a release build stops on any error that bundle throws while
// it loads: a broken bundle would then stop Capy at every launch, with nothing to boot the app's own
// bundle again. Capy's plugin (plugins/with-ota-guard.js) passes that pick through choose():
// - each launch of an OTA bundle is written down first (capy-boot: its version and the launches),
// - the view says the bundle started once its first screen is up (src/lib/ota.ts → confirm), which
//   clears it,
// - a bundle that was launched TRIES times without saying so is given up on: its version goes into
//   capy-rejected and the app's own bundle boots, now and at every launch after. The worker then
//   skips that version (capy-worker's lib/phone-ota.js); the next one comes as usual, into a new
//   pear-runtime/ota folder where neither file is.
// Debug builds never get here (Metro). Anything that goes wrong here leaves pear's pick as it was.
package dev.ciranda.capy.ota

import android.content.Context
import java.io.File

object CapyOtaGuard {
  // Launches an OTA bundle gets without saying it started: the first is the reload right after the
  // person pressed Restart, so one that stops there boots the app's own bundle at the next launch
  const val TRIES = 1
  const val BOOT = "capy-boot"
  const val REJECTED = "capy-rejected"

  // The version this process already launched: a reload of the same bundle (a new language) or the
  // pick asked twice in one start counts once
  @Volatile private var launched: String? = null

  private fun dir(context: Context) = File(context.filesDir, "pear-runtime/ota")

  @JvmStatic
  fun choose(context: Context, bundle: String, version: String): String? {
    if (launched == version) return bundle
    return try {
      val dir = dir(context)
      val rejected = File(dir, REJECTED)
      if (rejected.exists() && rejected.readText().trim() == version) return null
      val boot = File(dir, BOOT)
      val launches = if (boot.exists()) launchesOf(boot.readText(), version) else 0
      if (launches >= TRIES) {
        rejected.writeText(version)
        boot.delete()
        return null
      }
      boot.writeText(version + "\n" + (launches + 1))
      launched = version
      bundle
    } catch (e: Exception) {
      bundle
    }
  }

  // The bundle of this version started: its launches are cleared. False when there was nothing to
  // clear (the app's own bundle, a debug build, or one already confirmed)
  @JvmStatic
  fun confirm(context: Context, version: String): Boolean {
    return try {
      val boot = File(dir(context), BOOT)
      if (!boot.exists() || boot.readText().lineSequence().firstOrNull()?.trim() != version) {
        return false
      }
      boot.delete()
    } catch (e: Exception) {
      false
    }
  }

  // "<version>\n<launches>"; a file of another version is another bundle's, and one that can't be
  // read counts as a launch that never said it started
  private fun launchesOf(text: String, version: String): Int {
    val lines = text.lines()
    if (lines.firstOrNull()?.trim() != version) return 0
    return lines.getOrNull(1)?.trim()?.toIntOrNull() ?: TRIES
  }
}
