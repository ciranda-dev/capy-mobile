package dev.ciranda.capy.device

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Debug
import android.os.PowerManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

class CapyDeviceModule : Module() {
  private fun context(): Context = appContext.reactContext ?: throw IllegalStateException("No context")

  override fun definition() = ModuleDefinition {
    Name("CapyDevice")

    AsyncFunction("memory") {
      val manager = context().getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
      val info = ActivityManager.MemoryInfo()
      manager.getMemoryInfo(info)
      val own = Debug.MemoryInfo()
      Debug.getMemoryInfo(own)
      mapOf(
        "platform" to "android",
        "total" to info.totalMem.toDouble(),
        "available" to info.availMem.toDouble(),
        "threshold" to info.threshold.toDouble(),
        "lowMemory" to info.lowMemory,
        "lowRam" to manager.isLowRamDevice,
        "footprint" to own.totalPss.toDouble() * 1024.0
      )
    }

    AsyncFunction("power") {
      val context = context()
      val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
      val sticky = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
      val level = sticky?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
      val scale = sticky?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
      val plugged = sticky?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0
      mapOf(
        "lowPower" to power.isPowerSaveMode,
        "thermal" to thermal(power.currentThermalStatus),
        "battery" to if (level >= 0 && scale > 0) level.toDouble() / scale.toDouble() else -1.0,
        "charging" to (plugged != 0)
      )
    }

    AsyncFunction("aiHome") {
      val context = context()
      val home = context.noBackupFilesDir
      val before = File(context.filesDir, ".qvac")
      val after = File(home, ".qvac")
      if (before.exists() && !after.exists()) {
        home.mkdirs()
        if (!before.renameTo(after) && before.copyRecursively(after, overwrite = false)) {
          before.deleteRecursively()
        }
      }
      home.absolutePath
    }

    AsyncFunction("qvacSize") {
      val qvac = File(context().noBackupFilesDir, ".qvac")
      if (!qvac.exists()) 0.0
      else qvac.walkTopDown().filter { it.isFile }.sumOf { it.length() }.toDouble()
    }

    AsyncFunction("qvacRemove") {
      val qvac = File(context().noBackupFilesDir, ".qvac")
      !qvac.exists() || qvac.deleteRecursively()
    }

    AsyncFunction("qvacCacheRemove") {
      val store = File(File(context().noBackupFilesDir, ".qvac"), "registry-corestore")
      !store.exists() || store.deleteRecursively()
    }

    AsyncFunction("excludeFromBackup") { _: String -> true }
  }

  private fun thermal(status: Int): String =
    when (status) {
      PowerManager.THERMAL_STATUS_NONE -> "nominal"
      PowerManager.THERMAL_STATUS_LIGHT -> "fair"
      PowerManager.THERMAL_STATUS_MODERATE -> "fair"
      PowerManager.THERMAL_STATUS_SEVERE -> "serious"
      else -> "critical"
    }
}
