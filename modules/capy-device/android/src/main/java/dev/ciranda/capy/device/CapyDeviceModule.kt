// Capy's device module (src/ai/README.md): what this phone can give the on-device AI right now, read
// here because JavaScript and the worklet can't. Android has no per-app memory cap like iOS's: the
// low-memory killer acts on the whole system (QVAC budgets Android on it too), so this says the
// phone's memory, what the system has free and the line under which it starts killing
// (ActivityManager.MemoryInfo), whether the phone calls itself a low-RAM device, and the app's own
// PSS. Also the heat (PowerManager's thermal status, API 29+, Capy's minimum), Battery Saver, the
// battery, and the directory QVAC keeps its models in: the app's no-backup files directory
// (Context.getNoBackupFilesDir: "files that should not be automatically backed up"), so a model never
// goes into Auto Backup and never pushes the app's own data past its 25 MB. Everything is read on the
// phone and goes nowhere. Expo Modules API: Module, AsyncFunction.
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

    // { platform, total, available, threshold, lowMemory, lowRam, footprint }: bytes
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

    // { lowPower, thermal, battery, charging }: Battery Saver, 'nominal' | 'fair' | 'serious' |
    // 'critical' (the thermal status in iOS's four words), 0-1 or -1, plugged in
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

    // QVAC's HOME_DIR: the no-backup files directory. Models an earlier Capy kept under the files
    // directory (in Auto Backup) are moved there once, a rename on the same disk
    AsyncFunction("aiHome") {
      val context = context()
      val home = context.noBackupFilesDir
      val before = File(context.filesDir, ".qvac")
      val after = File(home, ".qvac")
      if (before.exists() && !after.exists()) {
        home.mkdirs()
        // another volume can't take a rename: a copy, and the old one goes only once it's whole
        if (!before.renameTo(after) && before.copyRecursively(after, overwrite = false)) {
          before.deleteRecursively()
        }
      }
      home.absolutePath
    }

    // The bytes QVAC's folder takes (every file under .qvac)
    AsyncFunction("qvacSize") {
      val qvac = File(context().noBackupFilesDir, ".qvac")
      if (!qvac.exists()) 0.0
      else qvac.walkTopDown().filter { it.isFile }.sumOf { it.length() }.toDouble()
    }

    // "Remove all models from this phone": QVAC's whole folder, once the worklet has let go of it
    AsyncFunction("qvacRemove") {
      val qvac = File(context().noBackupFilesDir, ".qvac")
      !qvac.exists() || qvac.deleteRecursively()
    }

    // QVAC's registry store, with the worklet stopped: a download's blocks stay in its RocksDB log
    // and blob files after its client clears them; the models need none of it
    AsyncFunction("qvacCacheRemove") {
      val store = File(File(context().noBackupFilesDir, ".qvac"), "registry-corestore")
      !store.exists() || store.deleteRecursively()
    }

    // Nothing to mark on Android: the directory itself is out of the backups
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
