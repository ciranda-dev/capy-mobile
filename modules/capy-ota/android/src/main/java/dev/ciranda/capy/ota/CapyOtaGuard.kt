package dev.ciranda.capy.ota

import android.content.Context
import java.io.File

object CapyOtaGuard {
  const val TRIES = 1
  const val BOOT = "capy-boot"
  const val REJECTED = "capy-rejected"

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

  private fun launchesOf(text: String, version: String): Int {
    val lines = text.lines()
    if (lines.firstOrNull()?.trim() != version) return 0
    return lines.getOrNull(1)?.trim()?.toIntOrNull() ?: TRIES
  }
}
