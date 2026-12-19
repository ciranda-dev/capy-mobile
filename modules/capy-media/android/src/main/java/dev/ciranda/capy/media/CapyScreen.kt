// since Android 14 a MediaProjection.Callback must be registered before createVirtualDisplay
package dev.ciranda.capy.media

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.Image
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.util.DisplayMetrics
import android.view.Display

object CapyScreen {
  const val REQUEST = 4209
  private const val REPEAT_MS = 1000L

  private var context: Context? = null
  private var thread: HandlerThread? = null
  private var handler: Handler? = null
  private var projection: MediaProjection? = null
  private var display: VirtualDisplay? = null
  private var reader: ImageReader? = null
  private var callback: MediaProjection.Callback? = null
  private var width = 0
  private var height = 0
  private var longest = 1280
  private var fps = 10
  private var lastAt = 0L
  private var grabbing = false
  private var asking: ((String?) -> Unit)? = null

  private val frameLock = Any()
  private var latest: ByteArray? = null
  private var last: ByteArray? = null
  private var notified = false

  @Volatile var running = false
    private set
  @Volatile var wantFrames = true

  var onFrame: (() -> Unit)? = null
  var onState: ((String, String) -> Unit)? = null

  fun init(context: Context) {
    this.context = context.applicationContext
  }

  fun ask(activity: Activity, longest: Int, fps: Int, done: (String?) -> Unit) {
    if (running || asking != null) return done("busy")
    val manager = activity.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
    this.longest = longest.coerceIn(320, 1920)
    this.fps = fps.coerceIn(1, 30)
    asking = done
    try {
      activity.startActivityForResult(manager.createScreenCaptureIntent(), REQUEST)
    } catch (err: Exception) {
      asking = null
      done(err.message ?: "The system didn't ask")
    }
  }

  fun answered(resultCode: Int, data: Intent?) {
    val done = asking ?: return
    if (resultCode != Activity.RESULT_OK || data == null) {
      asking = null
      return done("denied")
    }
    val context = context ?: run {
      asking = null
      return done("No context")
    }
    pendingResult = resultCode
    pendingData = data
    try {
      CapyCallService.share(context)
    } catch (err: Exception) {
      pendingResult = 0
      pendingData = null
      asking = null
      done(err.message ?: "The service didn't start")
    }
  }

  private var pendingResult = 0
  private var pendingData: Intent? = null

  fun begin(service: Context) {
    val done = asking
    asking = null
    val data = pendingData
    val code = pendingResult
    pendingData = null
    pendingResult = 0
    if (data == null) {
      done?.invoke("No consent")
      return
    }
    try {
      val manager = service.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
      val made = manager.getMediaProjection(code, data) ?: throw IllegalStateException("No projection")
      start(service, made)
      done?.invoke(null)
      onState?.invoke("on", "")
    } catch (err: Exception) {
      teardown()
      done?.invoke(err.message ?: "The capture didn't start")
    }
  }

  fun failed(why: String) {
    val done = asking ?: return
    asking = null
    pendingData = null
    pendingResult = 0
    done(why)
  }

  private fun start(context: Context, made: MediaProjection) {
    val worker = HandlerThread("capy-screen").also { it.start() }
    thread = worker
    val h = Handler(worker.looper)
    handler = h
    projection = made
    val stopped = object : MediaProjection.Callback() {
      override fun onStop() {
        h.post { end("system") }
      }

      override fun onCapturedContentResize(width: Int, height: Int) {
        h.post { resize(width, height) }
      }
    }
    callback = stopped
    made.registerCallback(stopped, h)
    val (screenWidth, screenHeight) = realSize(context)
    val (w, h2) = fit(screenWidth, screenHeight)
    width = w
    height = h2
    val made2 = ImageReader.newInstance(w, h2, PixelFormat.RGBA_8888, 3)
    made2.setOnImageAvailableListener({ arrived() }, h)
    reader = made2
    display = made.createVirtualDisplay(
      "capy-screen", w, h2, dpiFor(context, w, screenWidth),
      DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, made2.surface, null, h
    )
    if (Build.VERSION.SDK_INT < 34) {
      val manager = context.getSystemService(Context.DISPLAY_SERVICE) as DisplayManager
      val turned = object : DisplayManager.DisplayListener {
        override fun onDisplayAdded(id: Int) {}
        override fun onDisplayRemoved(id: Int) {}
        override fun onDisplayChanged(id: Int) {
          if (id != Display.DEFAULT_DISPLAY) return
          val (nowWidth, nowHeight) = realSize(context)
          resize(nowWidth, nowHeight)
        }
      }
      manager.registerDisplayListener(turned, h)
      displays = manager
      turnedListener = turned
    }
    lastAt = 0L
    running = true
    h.postDelayed(repeat, REPEAT_MS)
  }

  private var displays: DisplayManager? = null
  private var turnedListener: DisplayManager.DisplayListener? = null

  private fun realSize(context: Context): Pair<Int, Int> {
    val metrics = context.resources.displayMetrics
    try {
      val screen = (context.getSystemService(Context.DISPLAY_SERVICE) as DisplayManager)
        .getDisplay(Display.DEFAULT_DISPLAY)
      val real = DisplayMetrics()
      @Suppress("DEPRECATION")
      screen?.getRealMetrics(real)
      if (real.widthPixels > 1 && real.heightPixels > 1) return Pair(real.widthPixels, real.heightPixels)
    } catch (_: Exception) {}
    return Pair(metrics.widthPixels, metrics.heightPixels)
  }

  private fun dpiFor(context: Context, width: Int, screenWidth: Int): Int {
    return maxOf(1, context.resources.displayMetrics.densityDpi * width / maxOf(1, screenWidth))
  }

  private fun fit(sourceWidth: Int, sourceHeight: Int): Pair<Int, Int> {
    val long = maxOf(sourceWidth, sourceHeight).coerceAtLeast(2)
    val scale = minOf(1.0, longest.toDouble() / long)
    val w = maxOf(2, ((sourceWidth * scale) / 2).toInt() * 2)
    val h = maxOf(2, ((sourceHeight * scale) / 2).toInt() * 2)
    return Pair(w, h)
  }

  private fun resize(sourceWidth: Int, sourceHeight: Int) {
    if (!running || sourceWidth < 2 || sourceHeight < 2) return
    val (w, h) = fit(sourceWidth, sourceHeight)
    if (w == width && h == height) return
    val old = reader
    val made = ImageReader.newInstance(w, h, PixelFormat.RGBA_8888, 3)
    made.setOnImageAvailableListener({ arrived() }, handler)
    reader = made
    width = w
    height = h
    val dpi = context?.let { dpiFor(it, w, sourceWidth) } ?: 320
    display?.surface = made.surface
    display?.resize(w, h, dpi)
    old?.close()
  }

  private fun arrived() {
    if (grabbing) return
    val wait = lastAt + 1000L / fps - SystemClock.uptimeMillis()
    if (wait <= 0) grab() else {
      grabbing = true
      handler?.postDelayed({
        grabbing = false
        grab()
      }, wait)
    }
  }

  private fun grab() {
    val image = try {
      reader?.acquireLatestImage()
    } catch (_: Exception) {
      null
    } ?: return
    try {
      lastAt = SystemClock.uptimeMillis()
      if (!wantFrames) return
      val packed = pack(image) ?: return
      deliver(packed)
    } finally {
      image.close()
    }
  }

  private fun deliver(packed: ByteArray) {
    var notify = false
    synchronized(frameLock) {
      latest = packed
      last = packed
      if (!notified) {
        notified = true
        notify = true
      }
    }
    if (notify) onFrame?.invoke()
    handler?.removeCallbacks(repeat)
    handler?.postDelayed(repeat, REPEAT_MS)
  }

  private val repeat = object : Runnable {
    override fun run() {
      if (!running) return
      val again = synchronized(frameLock) { last }
      if (again != null && wantFrames) {
        val copy = again.copyOf()
        stamp(copy, System.currentTimeMillis())
        deliver(copy)
      } else {
        handler?.postDelayed(this, REPEAT_MS)
      }
    }
  }

  private fun pack(image: Image): ByteArray? {
    val plane = image.planes.firstOrNull() ?: return null
    val w = image.width and 1.inv()
    val h = image.height and 1.inv()
    if (w < 2 || h < 2) return null
    val buffer = plane.buffer
    val rowStride = plane.rowStride
    val pixelStride = plane.pixelStride
    if (pixelStride != 4) return null
    val cw = w / 2
    val out = ByteArray(16 + w * h + cw * (h / 2) * 2)
    stamp(out, System.currentTimeMillis())
    out[0] = (w and 0xff).toByte()
    out[1] = (w shr 8).toByte()
    out[2] = (h and 0xff).toByte()
    out[3] = (h shr 8).toByte()
    out[8] = 0
    val rowBytes = w * 4
    val top = ByteArray(rowBytes)
    val bottom = ByteArray(rowBytes)
    val yAt = 16
    val uAt = 16 + w * h
    val vAt = uAt + cw * (h / 2)
    var y = 0
    while (y < h) {
      buffer.position(y * rowStride)
      buffer.get(top, 0, rowBytes)
      buffer.position((y + 1) * rowStride)
      buffer.get(bottom, 0, rowBytes)
      val y0 = yAt + y * w
      val y1 = y0 + w
      val c = (y / 2) * cw
      var x = 0
      while (x < w) {
        val i = x * 4
        var r = 0
        var g = 0
        var b = 0
        for (k in 0..1) {
          val p = i + k * 4
          val r0 = top[p].toInt() and 0xff
          val g0 = top[p + 1].toInt() and 0xff
          val b0 = top[p + 2].toInt() and 0xff
          val r1 = bottom[p].toInt() and 0xff
          val g1 = bottom[p + 1].toInt() and 0xff
          val b1 = bottom[p + 2].toInt() and 0xff
          out[y0 + x + k] = luma(r0, g0, b0)
          out[y1 + x + k] = luma(r1, g1, b1)
          r += r0 + r1
          g += g0 + g1
          b += b0 + b1
        }
        r = r shr 2
        g = g shr 2
        b = b shr 2
        out[uAt + c + x / 2] = (((-38 * r - 74 * g + 112 * b + 128) shr 8) + 128).toByte()
        out[vAt + c + x / 2] = (((112 * r - 94 * g - 18 * b + 128) shr 8) + 128).toByte()
        x += 2
      }
      y += 2
    }
    return out
  }

  private fun luma(r: Int, g: Int, b: Int): Byte = (((66 * r + 129 * g + 25 * b + 128) shr 8) + 16).toByte()

  private fun stamp(out: ByteArray, now: Long) {
    val at = (now and 0xffffffffL).toInt()
    out[4] = (at and 0xff).toByte()
    out[5] = ((at shr 8) and 0xff).toByte()
    out[6] = ((at shr 16) and 0xff).toByte()
    out[7] = ((at ushr 24) and 0xff).toByte()
  }

  fun takeFrame(): ByteArray? {
    synchronized(frameLock) {
      notified = false
      val frame = latest
      latest = null
      return frame
    }
  }

  fun stop() {
    val h = handler
    if (h == null) {
      val done = asking
      asking = null
      pendingData = null
      pendingResult = 0
      done?.invoke("denied")
      teardown()
      return
    }
    h.post { end("user") }
  }

  private fun end(why: String) {
    if (!running && projection == null) return
    teardown()
    onState?.invoke("off", why)
    context?.let { CapyCallService.unshare(it) }
  }

  private fun teardown() {
    running = false
    grabbing = false
    turnedListener?.let { displays?.unregisterDisplayListener(it) }
    turnedListener = null
    displays = null
    handler?.removeCallbacksAndMessages(null)
    try {
      display?.release()
    } catch (_: Exception) {}
    display = null
    try {
      reader?.close()
    } catch (_: Exception) {}
    reader = null
    val made = projection
    projection = null
    callback?.let { made?.unregisterCallback(it) }
    callback = null
    try {
      made?.stop()
    } catch (_: Exception) {}
    synchronized(frameLock) {
      latest = null
      last = null
      notified = false
    }
    thread?.quitSafely()
    thread = null
    handler = null
  }

  fun letGo() {
    asking = null
    pendingData = null
    pendingResult = 0
    if (running || projection != null) {
      teardown()
      context?.let { CapyCallService.unshare(it) }
    }
  }

  fun supported(): Boolean = Build.VERSION.SDK_INT >= 29
}
