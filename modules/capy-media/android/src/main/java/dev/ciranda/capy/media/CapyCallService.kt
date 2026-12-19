// A call goes on with the screen locked or another app in front (spec §6): a foreground service
// of type microphone (and camera while it's on), with the ongoing notification Android requires.
// While you share your screen (0.0.4 item 6) it is of type mediaProjection too, its notification
// says so and has Stop sharing: Android asks that the service be in the foreground with that type
// before the projection starts (CapyScreen.begin), and the share keeps it running even when the
// call alone wouldn't (Keep the call on in the background off).
// Android docs: foreground services, foregroundServiceType microphone / camera / mediaProjection.
package dev.ciranda.capy.media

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

class CapyCallService : Service() {
  companion object {
    private const val CHANNEL = "capy-call"
    private const val ID = 4207
    private const val SHARE = "dev.ciranda.capy.media.SHARE"
    private const val UNSHARE = "dev.ciranda.capy.media.UNSHARE"
    private const val STOP_SHARING = "dev.ciranda.capy.media.STOP_SHARING"

    // What the notification says: the call's words (startService), and while you share your
    // screen the share's (CapyScreen's caller, in the app's language)
    @Volatile private var title = "Capy"
    @Volatile private var text = ""
    @Volatile private var camera = false
    @Volatile private var sharing = false
    @Volatile private var shareText = ""
    @Volatile private var stopLabel = ""
    // The call itself wants the service (Keep the call on in the background): a share that ends
    // leaves it running only then
    @Volatile private var kept = false

    fun start(context: Context, title: String, text: String, camera: Boolean) {
      this.title = title
      this.text = text
      this.camera = camera
      kept = true
      context.startForegroundService(Intent(context, CapyCallService::class.java))
    }

    fun stop(context: Context) {
      kept = false
      // a share holds it (Android stops a projection whose service is gone)
      if (sharing || CapyScreen.running) return
      context.stopService(Intent(context, CapyCallService::class.java))
    }

    fun shareWords(text: String, stop: String) {
      shareText = text
      stopLabel = stop
    }

    // The person said yes to the consent dialog: in the foreground as mediaProjection, then the
    // capture starts (CapyScreen.begin)
    fun share(context: Context) {
      sharing = true
      context.startForegroundService(Intent(context, CapyCallService::class.java).setAction(SHARE))
    }

    // The share ended: the notification and the type go back to the call's, or the service goes
    fun unshare(context: Context) {
      if (!sharing) return
      sharing = false
      if (kept) {
        context.startForegroundService(Intent(context, CapyCallService::class.java).setAction(UNSHARE))
      } else {
        context.stopService(Intent(context, CapyCallService::class.java))
      }
    }

    // A JavaScript runtime ends (the module's OnDestroy)
    fun reset(context: Context) {
      kept = false
      sharing = false
      context.stopService(Intent(context, CapyCallService::class.java))
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  // The shade's small icon is drawn from its alpha only: the launcher icon (a full square) shows as
  // a hollow shape there. The app's notification icon is the Capy mark, white on transparent
  // (assets/notification-icon.png, which expo-notifications' plugin writes as @drawable/
  // notification_icon and names in the manifest's meta-data), the one every other notification of
  // Capy's uses, and its accent with it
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
      if (Build.VERSION.SDK_INT >= 30) {
        var type = ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        if (camera) type = type or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
        if (screen) type = type or ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
        startForeground(ID, notification, type)
      } else {
        startForeground(ID, notification)
      }
    } catch (err: Exception) {
      // Not allowed now (started from the background, a permission missing): the call goes on
      // while Capy is in front, as it would without the service; a share can't start without it
      if (intent?.action == SHARE) {
        sharing = false
        CapyScreen.failed(err.message ?: "The service didn't start")
        if (!kept) stopSelf()
        return START_NOT_STICKY
      }
      stopSelf()
      return START_NOT_STICKY
    }
    if (intent?.action == SHARE) CapyScreen.begin(this)
    return START_NOT_STICKY
  }
}
