package dev.ciranda.capy.media

import android.util.Log

// DeepFilterNet3 on this phone, on the microphone before it is encoded
class CapyDenoise private constructor(private var handle: Long) {
  private var busy = 0L
  private var frames = 0
  private var slowWindows = 0

  // false once it failed, or this phone can't keep up: two 2 s windows in a row over half of real time
  fun process(samples: FloatArray, nanos: Long): Boolean {
    if (handle == 0L) return false
    val started = System.nanoTime()
    if (!nativeProcess(handle, samples)) {
      Log.w("capy-media", "noise suppression failed on a frame")
      return false
    }
    busy += System.nanoTime() - started
    if (++frames < WINDOW) return true
    slowWindows = if (busy > nanos * WINDOW / 2) slowWindows + 1 else 0
    busy = 0L
    frames = 0
    return slowWindows < 2
  }

  fun release() {
    if (handle == 0L) return
    nativeFree(handle)
    handle = 0L
  }

  companion object {
    // at most 25 dB off, the desktop's limit while someone speaks; no pause gate here
    private const val LIMIT = 25f
    private const val WINDOW = 100

    val supported: Boolean = try {
      System.loadLibrary("capydenoise")
      true
    } catch (err: UnsatisfiedLinkError) {
      Log.w("capy-media", "no noise suppression in this build: ${err.message}")
      false
    }

    fun create(): CapyDenoise? {
      if (!supported) return null
      val handle = nativeCreate(LIMIT)
      if (handle == 0L) {
        Log.w("capy-media", "noise suppression couldn't start")
        return null
      }
      Log.i("capy-media", "noise suppression on")
      return CapyDenoise(handle)
    }

    @JvmStatic private external fun nativeCreate(limit: Float): Long
    @JvmStatic private external fun nativeProcess(handle: Long, samples: FloatArray): Boolean
    @JvmStatic private external fun nativeFree(handle: Long)
  }
}
