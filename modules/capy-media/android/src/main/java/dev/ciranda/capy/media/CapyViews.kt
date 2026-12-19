// The module's views (ios/CapyViews.swift on iOS): someone's picture (RGBA frames from the codec
// worklet, drawn into a TextureView), your own camera (CameraX's PreviewView, mirrored for the
// front camera as CameraX does) and a video message playing from a file (MediaPlayer on a
// TextureView; Android plays WebM with VP8 and Opus itself). Android docs: TextureView,
// PreviewView, MediaPlayer.
package dev.ciranda.capy.media

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.SurfaceTexture
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.os.Handler
import android.os.Looper
import android.view.Surface
import android.view.TextureView
import androidx.camera.view.PreviewView
import dev.ciranda.backdrop.BackdropEffect
import dev.ciranda.backdrop.BackdropFrameView
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import java.lang.ref.WeakReference
import java.nio.ByteBuffer

// The pictures by stream ("<identity key>|camera" or "|screen"), and the views showing each
object CapyFrames {
  private val views = HashMap<String, MutableList<WeakReference<CapyVideoView>>>()
  private val last = HashMap<String, Bitmap>()
  private val main = Handler(Looper.getMainLooper())

  @Synchronized
  fun add(view: CapyVideoView, key: String) {
    views.getOrPut(key) { mutableListOf() }.add(WeakReference(view))
    last[key]?.let { frame -> main.post { view.show(frame) } }
  }

  @Synchronized
  fun remove(view: CapyVideoView, key: String) {
    views[key]?.removeAll { it.get() == null || it.get() === view }
  }

  @Synchronized
  fun clear(key: String) {
    last.remove(key)
    val targets = views[key]?.mapNotNull { it.get() } ?: emptyList()
    main.post { for (view in targets) view.blank() }
  }

  // Every stream's picture goes (a new JavaScript runtime shows none of them)
  fun reset() {
    val keys = synchronized(this) { last.keys.toList() }
    for (key in keys) clear(key)
  }

  // An RGBA frame (width x height x 4 bytes), copied into the stream's bitmap before this returns
  fun push(key: String, width: Int, height: Int, bytes: ByteBuffer) {
    if (width < 2 || height < 2 || bytes.remaining() < width * height * 4) return
    val targets: List<CapyVideoView>
    val bitmap: Bitmap
    synchronized(this) {
      val old = last[key]
      bitmap = if (old != null && old.width == width && old.height == height && !old.isRecycled) old
      else Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
      bytes.limit(bytes.position() + width * height * 4)
      bitmap.copyPixelsFromBuffer(bytes)
      last[key] = bitmap
      targets = views[key]?.mapNotNull { it.get() } ?: emptyList()
    }
    if (targets.isEmpty()) return
    main.post { for (view in targets) view.show(bitmap) }
  }
}

class CapyVideoView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override val shouldUseAndroidLayout = true
  private val texture = TextureView(context)
  private val paint = Paint(Paint.FILTER_BITMAP_FLAG)
  private var key: String? = null
  private var fit = "cover"
  private var mirror = false

  init {
    texture.isOpaque = false
    addView(texture, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    super.onLayout(changed, l, t, r, b)
    texture.layout(0, 0, r - l, b - t)
  }

  fun setStream(next: String?) {
    if (next == key) return
    key?.let { CapyFrames.remove(this, it) }
    blank()
    key = next
    next?.let { CapyFrames.add(this, it) }
  }

  fun setFit(value: String?) {
    fit = if (value == "contain") "contain" else "cover"
  }

  fun setMirror(value: Boolean) {
    mirror = value
  }

  fun show(bitmap: Bitmap) {
    if (!texture.isAvailable || bitmap.isRecycled) return
    val canvas = texture.lockCanvas() ?: return
    try {
      canvas.drawColor(0, android.graphics.PorterDuff.Mode.CLEAR)
      val w = texture.width.toFloat()
      val h = texture.height.toFloat()
      val scale = if (fit == "contain") minOf(w / bitmap.width, h / bitmap.height) else maxOf(w / bitmap.width, h / bitmap.height)
      val dw = bitmap.width * scale
      val dh = bitmap.height * scale
      val left = (w - dw) / 2
      val top = (h - dh) / 2
      if (mirror) {
        canvas.save()
        canvas.scale(-1f, 1f, w / 2, h / 2)
      }
      canvas.drawBitmap(bitmap, null, RectF(left, top, left + dw, top + dh), paint)
      if (mirror) canvas.restore()
    } finally {
      texture.unlockCanvasAndPost(canvas)
    }
  }

  fun blank() {
    if (!texture.isAvailable) return
    val canvas = texture.lockCanvas() ?: return
    canvas.drawColor(0, android.graphics.PorterDuff.Mode.CLEAR)
    texture.unlockCanvasAndPost(canvas)
  }

  override fun onDetachedFromWindow() {
    key?.let { CapyFrames.remove(this, it) }
    super.onDetachedFromWindow()
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    key?.let { CapyFrames.add(this, it) }
  }
}

// 1.0.20: with a background effect on, the processed frames (BackdropFrameView) show over the
// capture preview, which is kept on screen but clear: a preview whose view is gone has no surface,
// and then the camera's session doesn't start at all. Off shows the capture preview as before
class CapySelfView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  override val shouldUseAndroidLayout = true
  private val preview = PreviewView(context)
  private val frames = BackdropFrameView(context)
  private var watch: Int? = null

  init {
    preview.implementationMode = PreviewView.ImplementationMode.COMPATIBLE
    preview.scaleType = PreviewView.ScaleType.FILL_CENTER
    addView(preview, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    addView(frames, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    effect(BackdropEffect.isOn)
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    super.onLayout(changed, l, t, r, b)
    preview.layout(0, 0, r - l, b - t)
    frames.layout(0, 0, r - l, b - t)
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    CapyCamera.showOn(preview)
    CapyCamera.showFramesOn(frames)
    effect(BackdropEffect.isOn)
    watch = BackdropEffect.observe { status ->
      val on = (status["mode"] as? String ?: "off") != "off"
      post { effect(on) }
    }
  }

  override fun onDetachedFromWindow() {
    watch?.let { BackdropEffect.unobserve(it) }
    watch = null
    CapyCamera.hideFramesFrom(frames)
    CapyCamera.hideFrom(preview)
    super.onDetachedFromWindow()
  }

  private fun effect(on: Boolean) {
    if (on && preview.alpha != 0f) frames.clear()
    preview.alpha = if (on) 0f else 1f
    frames.visibility = if (on) VISIBLE else INVISIBLE
  }

  fun setFit(value: String?) {
    preview.scaleType = if (value == "contain") PreviewView.ScaleType.FIT_CENTER else PreviewView.ScaleType.FILL_CENTER
    frames.fit = if (value == "contain") "contain" else "cover"
  }
}

class CapyClipView(context: Context, appContext: AppContext) : ExpoView(context, appContext), TextureView.SurfaceTextureListener {
  override val shouldUseAndroidLayout = true
  private val onEnded by EventDispatcher<Map<String, Any>>()
  private val onSize by EventDispatcher<Map<String, Any>>()
  private val onClipError by EventDispatcher<Map<String, Any>>()
  private val texture = TextureView(context)
  private var player: MediaPlayer? = null
  private var surface: Surface? = null
  private var path: String? = null
  private var playing = false
  private var prepared = false
  private var fit = "cover"
  private var videoWidth = 0
  private var videoHeight = 0

  init {
    texture.surfaceTextureListener = this
    addView(texture, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
  }

  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
    super.onLayout(changed, l, t, r, b)
    texture.layout(0, 0, r - l, b - t)
    transform()
  }

  fun setPath(next: String?) {
    if (next == path) return
    path = next
    open()
  }

  fun setPlaying(value: Boolean) {
    playing = value
    val player = player ?: return
    if (!prepared) return
    if (value && !player.isPlaying) player.start()
    if (!value && player.isPlaying) player.pause()
  }

  fun setFit(value: String?) {
    fit = if (value == "contain") "contain" else "cover"
    transform()
  }

  private fun open() {
    release()
    val file = path ?: return
    val target = surface ?: return
    val made = MediaPlayer()
    player = made
    try {
      made.setAudioAttributes(
        AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_MOVIE).build()
      )
      made.setDataSource(file.removePrefix("file://"))
      made.setSurface(target)
      made.setOnPreparedListener {
        prepared = true
        if (playing) it.start()
      }
      made.setOnVideoSizeChangedListener { _, width, height ->
        videoWidth = width
        videoHeight = height
        transform()
        if (width > 0 && height > 0) onSize(mapOf("width" to width, "height" to height))
      }
      made.setOnCompletionListener {
        it.seekTo(0)
        playing = false
        onEnded(mapOf())
      }
      made.setOnErrorListener { _, what, extra ->
        onClipError(mapOf("message" to "Can't play ($what, $extra)"))
        true
      }
      made.prepareAsync()
    } catch (err: Exception) {
      onClipError(mapOf("message" to (err.message ?: "Can't play")))
    }
  }

  private fun release() {
    prepared = false
    player?.release()
    player = null
  }

  private fun transform() {
    val w = texture.width.toFloat()
    val h = texture.height.toFloat()
    if (w <= 0 || h <= 0 || videoWidth <= 0 || videoHeight <= 0) return
    val scale = if (fit == "contain") minOf(w / videoWidth, h / videoHeight) else maxOf(w / videoWidth, h / videoHeight)
    val matrix = Matrix()
    matrix.setScale(videoWidth * scale / w, videoHeight * scale / h, w / 2, h / 2)
    texture.setTransform(matrix)
  }

  override fun onSurfaceTextureAvailable(texture: SurfaceTexture, width: Int, height: Int) {
    surface = Surface(texture)
    open()
  }

  override fun onSurfaceTextureSizeChanged(texture: SurfaceTexture, width: Int, height: Int) {
    transform()
  }

  override fun onSurfaceTextureDestroyed(texture: SurfaceTexture): Boolean {
    release()
    surface?.release()
    surface = null
    return true
  }

  override fun onSurfaceTextureUpdated(texture: SurfaceTexture) {}
}
