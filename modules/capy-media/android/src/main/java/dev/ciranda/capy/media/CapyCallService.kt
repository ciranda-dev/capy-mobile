package dev.ciranda.capy.media

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import java.util.concurrent.atomic.AtomicInteger

class CapyCallService : Service() {
  companion object {
    private const val CHANNEL = "capy-call"
    private const val ID = 4207
    private const val SHARE = "dev.ciranda.capy.media.SHARE"
    private const val UNSHARE = "dev.ciranda.capy.media.UNSHARE"
    private const val STOP_SHARING = "dev.ciranda.capy.media.STOP_SHARING"
    private const val TYPES = "dev.ciranda.capy.media.TYPES"

    @Volatile private var title = "Capy"
    @Volatile private var text = ""
    @Volatile private var camera = false
    @Volatile private var sharing = false
    @Volatile private var shareText = ""
    @Volatile private var stopLabel = ""
    @Volatile private var kept = false
    private val starting = AtomicInteger()

    fun start(context: Context, title: String, text: String, camera: Boolean) {
      this.title = title
      this.text = text
      this.camera = camera
      kept = true
      launch(context, null)
    }

    fun stop(context: Context) {
      kept = false
      // Android stops a projection whose service is gone
      if (sharing || CapyScreen.running) return
      halt(context)
    }

    fun shareWords(text: String, stop: String) {
      shareText = text
      stopLabel = stop
    }

    // Android requires the mediaProjection foreground service before the projection starts
    fun share(context: Context) {
      sharing = true
      launch(context, SHARE)
    }

    fun unshare(context: Context) {
      if (!sharing) return
      sharing = false
      if (kept) {
        launch(context, UNSHARE)
      } else {
        halt(context)
      }
    }

    fun reset(context: Context) {
      kept = false
      sharing = false
      halt(context)
    }

    private fun typesFor(mic: Boolean, camera: Boolean, screen: Boolean): Int {
      var type = 0
      if (mic) type = type or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
      if (camera) type = type or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
      if (screen) type = type or ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
      return type
    }

    // from Android 14 a type needs its permission granted, before it the type alone keeps a call
    private fun granted(context: Context, permission: String) = Build.VERSION.SDK_INT < 34 ||
      ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

    private fun types(context: Context) = typesFor(
      granted(context, Manifest.permission.RECORD_AUDIO),
      camera && granted(context, Manifest.permission.CAMERA),
      sharing
    )

    @Synchronized
    private fun launch(context: Context, action: String?) {
      val type = types(context)
      val intent = Intent(context, CapyCallService::class.java).setAction(action)
      if (type != 0) {
        starting.incrementAndGet()
        try {
          context.startForegroundService(intent.putExtra(TYPES, type))
        } catch (err: Exception) {
          starting.decrementAndGet()
          throw err
        }
      } else {
        halt(context)
      }
    }

    // a start on its way stops itself once in the foreground: stopped before, it crashes the app
    @Synchronized
    private fun halt(context: Context) {
      if (starting.get() == 0) context.stopService(Intent(context, CapyCallService::class.java))
    }

    private fun unwanted(context: Context) =
      types(context) == 0 || (!kept && !sharing && !CapyScreen.running)
  }

  override fun onBind(intent: Intent?): IBinder? = null

  private fun meta(): android.os.Bundle? = try {
    packageManager.getApplicationInfo(packageName, PackageManager.GET_META_DATA).metaData
  } catch (_: Exception) {
    null
  }

  private fun smallIcon(): Int {
    val icon = meta()?.getInt("expo.modules.notifications.default_notification_icon", 0) ?: 0
    return if (icon != 0) icon else applicationInfo.icon
  }

  private fun accent(): Int? {
    val color = meta()?.getInt("expo.modules.notifications.default_notification_color", 0) ?: 0
    if (color == 0) return null
    return try {
      getColor(color)
    } catch (_: Exception) {
      null
    }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    if (intent?.action == STOP_SHARING) {
      CapyScreen.stop()
      return START_NOT_STICKY
    }
    val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
    if (manager.getNotificationChannel(CHANNEL) == null) {
      val channel = NotificationChannel(CHANNEL, title, NotificationManager.IMPORTANCE_LOW)
      channel.setShowBadge(false)
      manager.createNotificationChannel(channel)
    }
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    val tap = launch?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    val screen = sharing
    val builder = Notification.Builder(this, CHANNEL)
      .setContentTitle(title)
      .setContentText(if (screen && shareText.isNotEmpty()) shareText else text)
      .setSmallIcon(smallIcon())
      .apply { accent()?.let { setColor(it) } }
      .setOngoing(true)
      .setCategory(Notification.CATEGORY_CALL)
      .apply { if (tap != null) setContentIntent(tap) }
    if (screen && stopLabel.isNotEmpty()) {
      val stop = PendingIntent.getService(
        this, 1, Intent(this, CapyCallService::class.java).setAction(STOP_SHARING),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
      )
      builder.addAction(Notification.Action.Builder(null, stopLabel, stop).build())
    }
    val notification = builder.build()
    try {
      ServiceCompat.startForeground(this, ID, notification, intent?.getIntExtra(TYPES, 0) ?: 0)
    } catch (err: Exception) {
      starting.decrementAndGet()
      Log.w("CapyCallService", "startForeground failed", err)
      if (intent?.action == SHARE) {
        sharing = false
        CapyScreen.failed(err.message ?: "The service didn't start")
        if (!kept) stopSelfResult(startId)
        return START_NOT_STICKY
      }
      stopSelfResult(startId)
      return START_NOT_STICKY
    }
    if (starting.decrementAndGet() == 0 && unwanted(this)) stopSelfResult(startId)
    if (intent?.action == SHARE) CapyScreen.begin(this)
    return START_NOT_STICKY
  }
}
