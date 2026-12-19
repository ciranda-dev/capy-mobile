// Stay connected in the background (mobile 0.0.4, item 17; src/push/index.ts), Android's half of
// notifications while Capy isn't in front. Holepunch's advice for a Pear app on Android (mafintosh,
// as Keet does it): keep the app alive with a wakelock behind a setting, instead of a push service.
// Capy has no Firebase on Android at all, so this is the one way a message or a call reaches the
// phone with Capy behind other apps: the worker (a Bare worklet in this process) stays connected to
// the rooms' peers and the app posts local notifications.
// A foreground service of type specialUse (Android 14+; nothing else fits a peer-to-peer
// connection the person asked to keep) with the ongoing notification Android requires, and a
// partial wakelock so the CPU keeps the connections answered with the screen off. Started only
// from Capy in front (Android forbids a background start); not sticky: a process Android kills
// stays stopped until Capy is opened again, which the switch's note says.
// Android docs: foreground services (types, specialUse), PowerManager.PARTIAL_WAKE_LOCK.
package dev.ciranda.capy.stay

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager

class CapyStayService : Service() {
  companion object {
    private const val CHANNEL = "capy-stay"
    private const val ID = 4208
    private const val LOCK = "capy:stay"

    @Volatile var running = false
      private set

    fun start(context: Context, title: String, text: String, channel: String) {
      val intent = Intent(context, CapyStayService::class.java)
        .putExtra("title", title)
        .putExtra("text", text)
        .putExtra("channel", channel)
      context.startForegroundService(intent)
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, CapyStayService::class.java))
    }
  }

  private var wakeLock: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val title = intent?.getStringExtra("title") ?: "Capy"
    val text = intent?.getStringExtra("text") ?: ""
    val channelName = intent?.getStringExtra("channel") ?: title
    val manager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
    // The channel's name follows the app's language: it is set again at each start
    val channel = NotificationChannel(CHANNEL, channelName, NotificationManager.IMPORTANCE_LOW)
    channel.setShowBadge(false)
    channel.setSound(null, null)
    channel.enableVibration(false)
    manager.createNotificationChannel(channel)
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    val tap = launch?.let {
      PendingIntent.getActivity(this, 0, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    val notification = Notification.Builder(this, CHANNEL)
      .setContentTitle(title)
      .setContentText(text)
      .setSmallIcon(applicationInfo.icon)
      .setOngoing(true)
      .setCategory(Notification.CATEGORY_SERVICE)
      .apply { if (tap != null) setContentIntent(tap) }
      .build()
    try {
      if (Build.VERSION.SDK_INT >= 34) {
        startForeground(ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
      } else {
        startForeground(ID, notification)
      }
    } catch (err: Exception) {
      // Not allowed now (started from the background, the notification permission missing)
      running = false
      stopSelf()
      return START_NOT_STICKY
    }
    if (wakeLock == null) {
      val power = getSystemService(POWER_SERVICE) as PowerManager
      wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, LOCK).apply {
        setReferenceCounted(false)
        acquire()
      }
    }
    running = true
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    running = false
    wakeLock?.let { if (it.isHeld) it.release() }
    wakeLock = null
    super.onDestroy()
  }
}
