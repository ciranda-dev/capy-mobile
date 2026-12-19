// Capy's worklets (src/worker/worklet.ts; ios/CapyWorkletModule.swift is the same API on iOS):
// Bare Kit's own Worklet and IPC, each pipe read and written off the JavaScript thread
// (CapyWorkletHost). react-native-bare-kit's binding calls JavaScript back for every wake of a
// pipe, and a pipe stays readable until JavaScript gets to it, so a busy JavaScript thread was
// handed callback after callback and a call froze the app; here JavaScript hears once per batch.
package dev.ciranda.capy.worklet

import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.jni.NativeArrayBuffer
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.typedarray.Uint8Array
import java.nio.ByteBuffer
import java.util.concurrent.ConcurrentHashMap

class CapyWorkletModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CapyWorklet")

    Events("onReadable", "onWake")

    // A JavaScript runtime starts (the app opened, or reloaded for an update or a language) or
    // ends: the worklets an earlier one started end with it, as react-native-bare-kit's did
    OnCreate { endAll() }

    OnDestroy {
      endAll()
      for (run in wakes.values) waker.removeCallbacks(run)
      wakes.clear()
    }

    // A worklet with its pipe, not started yet (writes wait for it)
    Function("create") { id: String, memoryLimit: Int, dropAbove: Int ->
      end(id)
      hosts[id] = CapyWorkletHost(maxOf(0, memoryLimit), maxOf(0, dropAbove)) {
        sendEvent("onReadable", mapOf("id" to id))
      }
    }

    // Off the JavaScript thread: Bare loads the bundle before this resolves
    AsyncFunction("start") { id: String, filename: String, source: String, args: List<String> ->
      val host = hosts[id] ?: throw CodedException("ERR_WORKLET", "No worklet $id", null)
      host.start(filename, source, args.toTypedArray())
    }

    // One copy, out of the JavaScript array's memory into a direct buffer: no Java array per
    // message for the collector (a call writes 100-200 a second, camera frames of 345 KB among them)
    Function("write") { id: String, data: Uint8Array ->
      val host = hosts[id] ?: return@Function false
      if (data.byteLength == 0) return@Function false
      val copy = ByteBuffer.allocateDirect(data.byteLength)
      copy.put(data.toDirectBuffer())
      copy.flip()
      host.write(copy)
      true
    }

    // Every byte the worklet wrote since the last take, or null
    Function("take") { id: String ->
      val data = hosts[id]?.take() ?: return@Function null
      NativeArrayBuffer(data)
    }

    Function("suspend") { id: String -> hosts[id]?.suspend() }

    Function("resume") { id: String -> hosts[id]?.resume() }

    Function("terminate") { id: String -> end(id) }

    // Capy leaving the screen with something on its way (src/worker/linger.ts): React Native runs
    // no JavaScript timer while the app is in the background, so its checks are woken from here
    Function("wakeIn") { id: Int, ms: Int ->
      val run = Runnable {
        wakes.remove(id)
        sendEvent("onWake", mapOf("id" to id))
      }
      wakes.put(id, run)?.let { waker.removeCallbacks(it) }
      waker.postDelayed(run, maxOf(0, ms).toLong())
    }

    Function("cancelWake") { id: Int -> wakes.remove(id)?.let { waker.removeCallbacks(it) } }
  }

  private val waker = Handler(Looper.getMainLooper())
  private val wakes = ConcurrentHashMap<Int, Runnable>()

  private fun end(id: String) {
    hosts.remove(id)?.terminate()
  }

  private fun endAll() {
    val all = hosts.values.toList()
    hosts.clear()
    for (host in all) host.terminate()
  }

  companion object {
    // The worklets by id, for every runtime of this process
    private val hosts = ConcurrentHashMap<String, CapyWorkletHost>()
  }
}
