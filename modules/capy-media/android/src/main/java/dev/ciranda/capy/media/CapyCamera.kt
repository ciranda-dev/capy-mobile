package dev.ciranda.capy.media

import android.content.Context
import android.media.ExifInterface
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.util.Range
import android.util.Size
import androidx.camera.core.CameraSelector
import androidx.camera.core.ExperimentalSessionConfig
import androidx.camera.core.SessionConfig
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import dev.ciranda.backdrop.BackdropEffect
import dev.ciranda.backdrop.BackdropFrameView
import dev.ciranda.backdrop.BackdropResult
import java.io.File
import java.util.UUID
import java.util.concurrent.Executors

object CapyCamera {
  private var context: Context? = null
  private val main = Handler(Looper.getMainLooper())
  private val analysisExecutor = Executors.newSingleThreadExecutor()
  private var provider: ProcessCameraProvider? = null
  private var owner: CameraOwner? = null
  val preview: Preview = Preview.Builder().build()
  private var analysis: ImageAnalysis? = null
  private var capture: ImageCapture? = null
  var facing = "front"
    private set
  @Volatile var running = false
    private set
  @Volatile private var fps = 15
  private var lastAt = 0L

  private val statsLock = Any()
  private var captured = 0
  private var packedCount = 0
  private var startedAt = 0L
  private var firstFrameMs: Long? = null
  private var frameAt = 0L
  private var cadence = 0.0
  private var lastError: String? = null
  private var range: Range<Int>? = null
  private var heat = 0
  private var watchingHeat = false
  private var size = Pair(360, 640)

  private val frameLock = Any()
  private var latest: ByteArray? = null
  private var latestRaw: Int? = null
  private var notified = false
  private var selfAt = 0L
  var onFrame: (() -> Unit)? = null
  @Volatile var wantFrames = false

  fun init(context: Context) {
    this.context = context.applicationContext
    BackdropEffect.init(context.applicationContext)
  }

  // a Preview left on a view that is gone has no surface, and then the camera session doesn't start at all
  private val selfViews = mutableListOf<PreviewView>()

  fun showOn(view: PreviewView) {
    selfViews.remove(view)
    selfViews.add(view)
    preview.setSurfaceProvider(view.surfaceProvider)
  }

  fun hideFrom(view: PreviewView) {
    val shown = selfViews.lastOrNull() === view
    selfViews.remove(view)
    if (shown) preview.setSurfaceProvider(selfViews.lastOrNull()?.surfaceProvider)
  }

  private val frameViews = mutableListOf<BackdropFrameView>()
  @Volatile private var frameView: BackdropFrameView? = null

  fun showFramesOn(view: BackdropFrameView) {
    frameViews.remove(view)
    frameViews.add(view)
    frameView = view
  }

  fun hideFramesFrom(view: BackdropFrameView) {
    frameViews.remove(view)
    frameView = frameViews.lastOrNull()
  }

  private class CameraOwner : LifecycleOwner {
    val registry = LifecycleRegistry(this)
    override val lifecycle: Lifecycle
      get() = registry
  }

  fun start(facing: String, width: Int, height: Int, fps: Int, done: (String?) -> Unit) {
    val context = context ?: return done("No camera")
    this.fps = fps.coerceIn(1, 30)
    synchronized(statsLock) {
      captured = 0
      packedCount = 0
      firstFrameMs = null
      startedAt = SystemClock.uptimeMillis()
      lastError = null
    }
    main.post {
      val future = ProcessCameraProvider.getInstance(context)
      future.addListener({
        try {
          val provider = future.get()
          this.provider = provider
          bind(provider, facing, width, height)
          running = true
          done(null)
        } catch (err: Exception) {
          synchronized(statsLock) { lastError = err.message ?: "bind" }
          done(err.message ?: "The camera didn't open")
        }
      }, ContextCompat.getMainExecutor(context))
    }
  }

  fun setFrameRate(next: Int) {
    fps = next.coerceIn(1, 30)
  }

  fun stats(): Map<String, Any?> = synchronized(statsLock) {
    mapOf(
      "running" to running,
      "captured" to captured,
      "packed" to packedCount,
      "sensorFps" to (if (cadence > 0) 1000.0 / cadence else 0.0),
      "firstFrameMs" to firstFrameMs,
      "interrupted" to null,
      "error" to lastError,
      "pressure" to heatName(heat),
      "range" to range?.let { "${it.lower}-${it.upper}" }
    )
  }

  private fun capFor(status: Int): Int = when {
    Build.VERSION.SDK_INT < Build.VERSION_CODES.Q -> 60
    status >= PowerManager.THERMAL_STATUS_CRITICAL -> 15
    status >= PowerManager.THERMAL_STATUS_SEVERE -> 30
    else -> 60
  }

  private fun heatName(status: Int): String? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return null
    return when {
      status >= PowerManager.THERMAL_STATUS_EMERGENCY -> "shutdown"
      status >= PowerManager.THERMAL_STATUS_CRITICAL -> "critical"
      status >= PowerManager.THERMAL_STATUS_SEVERE -> "serious"
      status >= PowerManager.THERMAL_STATUS_LIGHT -> "fair"
      else -> "nominal"
    }
  }

  private fun watchHeat(context: Context) {
    if (watchingHeat || Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
    val power = context.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
    watchingHeat = true
    heat = power.currentThermalStatus
    power.addThermalStatusListener(ContextCompat.getMainExecutor(context)) { status ->
      val before = capFor(heat)
      synchronized(statsLock) { heat = status }
      val provider = provider
      if (capFor(status) != before && running && provider != null) {
        try {
          bind(provider, facing, size.first, size.second)
        } catch (err: Exception) {
          synchronized(statsLock) { lastError = err.message ?: "bind" }
        }
      }
    }
  }

  private fun bestRange(ranges: Set<Range<Int>>, cap: Int): Range<Int>? {
    val fits = ranges.filter { it.upper <= cap && it.lower >= 1 }
    val top = fits.maxOfOrNull { it.upper } ?: return null
    val atTop = fits.filter { it.upper == top }
    val steady = atTop.filter { it.lower >= minOf(30, top) }
    return steady.minByOrNull { it.lower } ?: atTop.maxByOrNull { it.lower }
  }

  private fun bind(provider: ProcessCameraProvider, wanted: String, width: Int, height: Int) {
    provider.unbindAll()
    val selector = if (wanted == "back") CameraSelector.DEFAULT_BACK_CAMERA else CameraSelector.DEFAULT_FRONT_CAMERA
    val long = maxOf(width, height)
    val short = minOf(width, height)
    val resolution = ResolutionSelector.Builder()
      .setResolutionStrategy(
        ResolutionStrategy(Size(long, short), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER)
      )
      .build()
    val made = ImageAnalysis.Builder()
      .setResolutionSelector(resolution)
      .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
      .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_YUV_420_888)
      .setOutputImageRotationEnabled(true)
      .build()
    made.setAnalyzer(analysisExecutor) { image -> take(image) }
    val photo = ImageCapture.Builder()
      .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
      .build()
    val life = owner ?: CameraOwner().also { owner = it }
    life.registry.currentState = Lifecycle.State.RESUMED
    size = Pair(width, height)
    context?.let { watchHeat(it) }
    try {
      bindAt(provider, life, selector, made, photo)
      facing = if (wanted == "back") "back" else "front"
    } catch (err: Exception) {
      val other = if (wanted == "back") CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
      bindAt(provider, life, other, made, photo)
      facing = if (wanted == "back") "front" else "back"
    }
    analysis = made
    capture = photo
  }

  @kotlin.OptIn(ExperimentalSessionConfig::class)
  private fun bindAt(
    provider: ProcessCameraProvider,
    life: LifecycleOwner,
    selector: CameraSelector,
    made: ImageAnalysis,
    photo: ImageCapture
  ) {
    val picked = try {
      val ranges = provider.getCameraInfo(selector)
        .getSupportedFrameRateRanges(SessionConfig.Builder(preview, made, photo).build())
      bestRange(ranges, capFor(heat))
    } catch (_: Exception) {
      null
    }
    if (picked != null) {
      try {
        provider.unbindAll()
        provider.bindToLifecycle(
          life,
          selector,
          SessionConfig.Builder(preview, made, photo).setFrameRateRange(picked).build()
        )
        synchronized(statsLock) { range = picked }
        return
      } catch (_: Exception) {
        provider.unbindAll()
      }
    }
    provider.bindToLifecycle(life, selector, preview, made, photo)
    synchronized(statsLock) { range = null }
  }

  fun stop() {
    main.post {
      provider?.unbindAll()
      owner?.registry?.currentState = Lifecycle.State.CREATED
      running = false
    }
    synchronized(frameLock) {
      latest = null
      latestRaw = null
      notified = false
    }
  }

  fun flip(width: Int, height: Int, done: (String?) -> Unit) {
    val provider = provider ?: return done(facing)
    main.post {
      try {
        bind(provider, if (facing == "front") "back" else "front", width, height)
      } catch (_: Exception) {}
      done(facing)
    }
  }

  private fun take(image: ImageProxy) {
    try {
      val now = SystemClock.uptimeMillis()
      synchronized(statsLock) {
        captured++
        if (firstFrameMs == null) firstFrameMs = now - startedAt
        val gap = now - frameAt
        if (frameAt > 0 && gap in 1L..249L) cadence = if (cadence > 0) cadence * 0.9 + gap * 0.1 else gap.toDouble()
        frameAt = now
      }
      val generation = BackdropEffect.generation()
      if (BackdropEffect.isOn) {
        effectFrame(image, now)
        return
      }
      if (!wantFrames) return
      if (now - lastAt < 900L / fps) return
      lastAt = now
      deliver(pack(image, System.currentTimeMillis()), generation)
    } finally {
      image.close()
    }
  }

  private fun effectFrame(image: ImageProxy, now: Long) {
    val forCall = wantFrames && now - lastAt >= 900L / fps
    val view = frameView
    val forSelf = view != null && now - selfAt >= 37L
    if (!forCall && !forSelf) return
    val packed = pack(image, System.currentTimeMillis())
    val width = packed[0].toInt() and 0xff or ((packed[1].toInt() and 0xff) shl 8)
    val height = packed[2].toInt() and 0xff or ((packed[3].toInt() and 0xff) shl 8)
    if (BackdropEffect.process(packed, 16, width, height) != BackdropResult.PROCESSED) return
    packed[10] = 1
    val shown = if (forSelf) view else null
    if (shown != null) {
      selfAt = now
      shown.mirrored = facing == "front"
      shown.show(packed, 16, width, height)
    }
    if (forCall) {
      lastAt = now
      deliver(packed, null)
    }
  }

  private fun deliver(packed: ByteArray, raw: Int?) {
    synchronized(statsLock) { packedCount++ }
    var notify = false
    synchronized(frameLock) {
      latest = packed
      latestRaw = raw
      if (!notified) {
        notified = true
        notify = true
      }
    }
    if (notify) onFrame?.invoke()
  }

  private fun pack(image: ImageProxy, now: Long): ByteArray {
    val width = image.width and 1.inv()
    val height = image.height and 1.inv()
    val chromaWidth = width / 2
    val chromaHeight = height / 2
    val out = ByteArray(16 + width * height + chromaWidth * chromaHeight * 2)
    out[0] = (width and 0xff).toByte()
    out[1] = (width shr 8).toByte()
    out[2] = (height and 0xff).toByte()
    out[3] = (height shr 8).toByte()
    val at = (now and 0xffffffffL).toInt()
    out[4] = (at and 0xff).toByte()
    out[5] = ((at shr 8) and 0xff).toByte()
    out[6] = ((at shr 16) and 0xff).toByte()
    out[7] = ((at ushr 24) and 0xff).toByte()
    out[8] = 0
    out[9] = if (facing == "back") 1 else 0
    val planes = image.planes
    var at2 = 16
    val y = planes[0]
    val yBuffer = y.buffer
    for (row in 0 until height) {
      yBuffer.position(row * y.rowStride)
      if (y.pixelStride == 1) {
        yBuffer.get(out, at2, width)
      } else {
        for (col in 0 until width) out[at2 + col] = yBuffer.get(row * y.rowStride + col * y.pixelStride)
      }
      at2 += width
    }
    for (index in 1..2) {
      val plane = planes[index]
      val buffer = plane.buffer
      val limit = buffer.limit()
      for (row in 0 until chromaHeight) {
        val base = row * plane.rowStride
        if (plane.pixelStride == 1) {
          buffer.position(base)
          buffer.get(out, at2, chromaWidth)
        } else {
          for (col in 0 until chromaWidth) {
            val i = base + col * plane.pixelStride
            out[at2 + col] = if (i < limit) buffer.get(i) else 128.toByte()
          }
        }
        at2 += chromaWidth
      }
    }
    return out
  }

  fun takeFrame(): ByteArray? {
    synchronized(frameLock) {
      notified = false
      val frame = latest
      val raw = latestRaw
      latest = null
      latestRaw = null
      if (raw != null && !BackdropEffect.rawAllowed(raw)) return null
      return frame
    }
  }

  fun takePhoto(done: (Map<String, Any>?, String?) -> Unit) {
    val context = context ?: return done(null, "No camera")
    val capture = capture ?: return done(null, "The camera is off")
    val file = File(context.cacheDir, "capy-photo-${UUID.randomUUID()}.jpg")
    val options = ImageCapture.OutputFileOptions.Builder(file).build()
    capture.takePicture(options, ContextCompat.getMainExecutor(context), object : ImageCapture.OnImageSavedCallback {
      override fun onImageSaved(result: ImageCapture.OutputFileResults) {
        var width = 0
        var height = 0
        try {
          val exif = ExifInterface(file.absolutePath)
          width = exif.getAttributeInt(ExifInterface.TAG_IMAGE_WIDTH, 0)
          height = exif.getAttributeInt(ExifInterface.TAG_IMAGE_LENGTH, 0)
          val turned = when (exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
            ExifInterface.ORIENTATION_ROTATE_90, ExifInterface.ORIENTATION_ROTATE_270 -> true
            else -> false
          }
          if (turned) width = height.also { height = width }
        } catch (_: Exception) {}
        done(mapOf("uri" to "file://${file.absolutePath}", "width" to width, "height" to height), null)
      }

      override fun onError(error: ImageCaptureException) {
        done(null, error.message ?: "No photo")
      }
    })
  }
}
