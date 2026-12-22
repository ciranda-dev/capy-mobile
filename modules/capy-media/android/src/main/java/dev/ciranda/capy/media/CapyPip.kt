package dev.ciranda.capy.media

import android.app.Activity
import android.app.PictureInPictureParams
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import android.util.Rational
import androidx.core.app.OnPictureInPictureModeChangedProvider
import androidx.core.app.PictureInPictureModeChangedInfo
import androidx.core.util.Consumer
import java.lang.ref.WeakReference

object CapyPip {
  private const val TAG = "CapyMedia"
  private var inCall = false
  private var portrait = true
  private var watched: WeakReference<OnPictureInPictureModeChangedProvider>? = null
  private val changed = Consumer<PictureInPictureModeChangedInfo> { info ->
    onState?.invoke(info.isInPictureInPictureMode)
  }

  var onState: ((Boolean) -> Unit)? = null

  fun supported(activity: Activity?): Boolean =
    activity?.packageManager?.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE) == true

  fun set(activity: Activity?, on: Boolean, wide: Boolean) {
    inCall = on
    portrait = !wide
    if (activity == null || !supported(activity)) return
    activity.runOnUiThread {
      watch(activity)
      apply(activity)
      if (!on && activity.isInPictureInPictureMode) activity.moveTaskToBack(false)
    }
  }

  // Android 12 enters by itself (setAutoEnterEnabled); before it, on the user's leave hint
  fun leaving(activity: Activity?) {
    if (activity == null || !inCall || Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) return
    if (!supported(activity)) return
    try {
      activity.enterPictureInPictureMode(params())
    } catch (e: IllegalStateException) {
      Log.w(TAG, "no picture in picture: ${e.message}")
    }
  }

  // the params and the listener belong to one activity, and Android may make it again
  fun resumed(activity: Activity?) {
    if (activity == null || !inCall || !supported(activity)) return
    watch(activity)
    apply(activity)
  }

  fun letGo(activity: Activity?) {
    inCall = false
    if (activity == null || !supported(activity)) return
    activity.runOnUiThread { apply(activity) }
  }

  private fun params(): PictureInPictureParams {
    val builder = PictureInPictureParams.Builder()
      .setAspectRatio(if (portrait) Rational(9, 16) else Rational(16, 9))
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) builder.setAutoEnterEnabled(inCall)
    return builder.build()
  }

  // an android/ folder made before plugins/with-picture-in-picture.js has no supportsPictureInPicture
  private fun apply(activity: Activity) {
    try {
      activity.setPictureInPictureParams(params())
    } catch (e: IllegalStateException) {
      Log.w(TAG, "no picture in picture: ${e.message}")
    }
  }

  private fun watch(activity: Activity) {
    val provider = activity as? OnPictureInPictureModeChangedProvider ?: return
    if (watched?.get() === provider) return
    watched?.get()?.removeOnPictureInPictureModeChangedListener(changed)
    provider.addOnPictureInPictureModeChangedListener(changed)
    watched = WeakReference(provider)
  }
}
