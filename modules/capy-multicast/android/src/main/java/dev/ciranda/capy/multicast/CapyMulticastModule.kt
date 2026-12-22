package dev.ciranda.capy.multicast

import android.content.Context
import android.net.wifi.WifiManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class CapyMulticastModule : Module() {
  private var lock: WifiManager.MulticastLock? = null

  override fun definition() = ModuleDefinition {
    Name("CapyMulticast")

    Function("hold") {
      val context = appContext.reactContext?.applicationContext ?: throw IllegalStateException("No context")
      val wifi = context.getSystemService(Context.WIFI_SERVICE) as WifiManager
      // not counted: hold and release come from state changes, not in pairs
      val held = lock ?: wifi.createMulticastLock("capy-nearby").apply { setReferenceCounted(false) }
      lock = held
      held.acquire()
    }

    Function("release") { release() }

    OnDestroy { release() }
  }

  private fun release() {
    lock?.release()
  }
}
