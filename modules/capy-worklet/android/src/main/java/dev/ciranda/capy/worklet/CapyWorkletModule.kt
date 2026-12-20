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

    OnCreate { endAll() }

    OnDestroy {
      endAll()
      for (run in wakes.values) waker.removeCallbacks(run)
      wakes.clear()
    }

    Function("create") { id: String, memoryLimit: Int, dropAbove: Int ->
      end(id)
      val context = appContext.reactContext ?: throw CodedException("ERR_WORKLET", "No context", null)
      hosts[id] = CapyWorkletHost(context, maxOf(0, memoryLimit), maxOf(0, dropAbove)) {
        sendEvent("onReadable", mapOf("id" to id))
      }
    }

    AsyncFunction("start") { id: String, filename: String, source: String, args: List<String> ->
      val host = hosts[id] ?: throw CodedException("ERR_WORKLET", "No worklet $id", null)
      host.start(filename, source, args.toTypedArray())
    }

    Function("write") { id: String, data: Uint8Array ->
      val host = hosts[id] ?: return@Function false
      if (data.byteLength == 0) return@Function false
      val copy = ByteBuffer.allocateDirect(data.byteLength)
      copy.put(data.toDirectBuffer())
      copy.flip()
      host.write(copy)
      true
    }

    Function("take") { id: String ->
      val data = hosts[id]?.take() ?: return@Function null
      NativeArrayBuffer(data)
    }

    Function("suspend") { id: String -> hosts[id]?.suspend() }

    Function("resume") { id: String -> hosts[id]?.resume() }

    Function("terminate") { id: String -> end(id) }

    // React Native runs no JavaScript timer in the background, so the linger checks are woken from here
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
    private val hosts = ConcurrentHashMap<String, CapyWorkletHost>()
  }
}
