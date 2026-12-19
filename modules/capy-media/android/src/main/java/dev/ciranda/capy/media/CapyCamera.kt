// The camera (ios/CapyCamera.swift is the same on iOS): CameraX bound to a lifecycle of its own,
// so a call's camera doesn't stop when the screen locks (the foreground service of type camera
// keeps it allowed). Three use cases: Preview for your own picture (CapySelfView), ImageAnalysis for
// the frames (YUV_420_888, turned upright by CameraX, handed to JavaScript as I420, the newest one
// only) and ImageCapture for photos. Frames are never mirrored; the codec worklet scales them.
// Android docs: CameraX ProcessCameraProvider, ImageAnalysis, ImageCapture, Preview, SessionConfig,
// CameraInfo.getSupportedFrameRateRanges; PowerManager's thermal status.
//
// 0.0.4: the session runs at the best frame rate range CameraX says these three use cases support
// together (up to 60, as iOS), lower while the phone is hot (severe: 30, critical: 15), so your own
// picture moves smoothly; only the frames the call takes are packed for JavaScript, evenly
// (setFrameRate). A phone that answers no range, or refuses the one picked, binds as before
//
// 1.0.20: the background effect (@ciranda/backdrop-react-native's BackdropEffect, LiteRT). While
// one is picked, every frame is packed, then drawn by the engine in place before anyone sees it:
// only what it drew is kept (header byte 10 = 1); a frame it refused is dropped (fail closed), a
// raw frame packed before a pick is dropped at takeFrame(), and the self views show the processed
// frames (BackdropFrameView) over the capture preview, at up to 24 a second
package dev.ciranda.capy.media

import android.content.Context
import android.media.ExifInterface
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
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

  // What it did, for the call's log (cameraStats): never a picture, only counts (0.0.4)
  private val statsLock = Any()
  private var captured = 0 // frames the camera gave since start
  private var packedCount = 0 // frames packed for JavaScript since start
  private var startedAt = 0L
  private var firstFrameMs: Long? = null
  private var frameAt = 0L
  private var cadence = 0.0 // ms between the camera's frames, smoothed
  private var lastError: String? = null
  private var range: Range<Int>? = null // the frame rate range the session runs at, null: CameraX's
  private var heat = 0 // PowerManager's thermal status
  private var watchingHeat = false
  private var size = Pair(360, 640)

  private val frameLock = Any()
  private var latest: ByteArray? = null
  private var latestRaw: Int? = null // the effect's generation a raw `latest` was packed under
  private var notified = false
  private var selfAt = 0L // when a self view last got a processed frame (1.0.20)
  var onFrame: (() -> Unit)? = null
  // Whether JavaScript takes the frames (a call's camera, a video message)
  @Volatile var wantFrames = false

  fun init(context: Context) {
    this.context = context.applicationContext
    BackdropEffect.init(context.applicationContext)
  }

  // Your own picture goes to the newest self view on screen, and to none once none is: a Preview
  // left pointing at a view that is gone has no surface, and then the camera's session doesn't
  // start at all, so a call's (or a video message's) frames would stop with it. On the main thread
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

  // The self views' processed pictures (1.0.20): the newest on screen gets them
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
    override fun getLifecycle(): Lifecycle = registry
  }

  // done(error message or null), on the main thread
  fun start(facing: String, width: Int, height: Int, fps: Int, done: (String?) -> Unit) {
    val context = context ?: return done("No camera")
    this.fps = fps.coerceIn(1, 30)
    synchronized(statsLock) {
      captured = 0
      packedCount = 0
      firstFrameMs = null
      startedAt = System.currentTimeMillis()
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

  // How many frames a second go to JavaScript at most, while the camera runs (0.0.4)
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

  // The most frames a second the phone's heat allows, as on iOS: 60, 30 while severe, 15 from
  // critical (PowerManager's statuses, Android 10 and later)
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

  // The phone's heat, watched once: a step that changes the most frames a second binds the camera
  // again at the new range while it runs (on the main thread, as every bind)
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

  // The best of the ranges CameraX says this session supports, at most `cap` a second: the highest
  // top, then the steadiest one that still lets the exposure lengthen down to 30 in a dim room
  // ([30, 60] before [60, 60]; [30, 30] before [15, 30])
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
    // The frames: about the size asked for (portrait: the long side is the height)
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
      // The other camera, when this phone has only one
      val other = if (wanted == "back") CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
      bindAt(provider, life, other, made, photo)
      facing = if (wanted == "back") "front" else "back"
    }
    analysis = made
    capture = photo
  }

  // The three use cases bound at the best frame rate range this camera supports for them together
  // (CameraInfo.getSupportedFrameRateRanges(SessionConfig): guaranteed for that session, where the
  // plain getSupportedFrameRateRanges() isn't for a combination of use cases; a range outside it
  // throws at bind). SessionConfig is experimental in CameraX 1.5.1, hence the opt-in. None
  // answered, or the bind refused: as before, CameraX's own rate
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
        provider.unbindAll() // refused: the same camera at CameraX's own rate, below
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
      val now = System.currentTimeMillis()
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
      // nobody takes frames (a preview alone: the lobby, the composer before recording): none
      // is packed or told
      if (!wantFrames) return
      // at most `fps` a second, evenly (of a 30 fps camera every second frame for 15 or 20)
      if (now - lastAt < 900L / fps) return
      lastAt = now
      deliver(pack(image, now), generation)
    } finally {
      image.close()
    }
  }

  // A frame with the background effect on (1.0.20): packed, then drawn in place by the engine when
  // the call takes one or a self view shows one (at most 24 a second for the self view); a frame it
  // refused goes nowhere
  private fun effectFrame(image: ImageProxy, now: Long) {
    val forCall = wantFrames && now - lastAt >= 900L / fps
    val view = frameView
    val forSelf = view != null && now - selfAt >= 37L
    if (!forCall && !forSelf) return
    val packed = pack(image, now)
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

  // raw: the effect's generation a raw frame was packed under; null for a processed one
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

  // [u16 width][u16 height][u32 at][u8 format 0 = I420][u8 facing 0 front, 1 back][u16 0][u32 0],
  // then Y, U and V (each row packed)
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
    // Y: row by row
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
    // U, then V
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
      // a raw frame packed before an effect was picked never goes (1.0.20, fail closed)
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
