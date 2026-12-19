package dev.ciranda.capy.media

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock

object CapyProximity {
  private const val TAG = "capy:handset"
  private const val TYPICAL_THRESHOLD = 5f
  private const val AWAY_AFTER_MS = 1000L

  private var context: Context? = null
  private val main = Handler(Looper.getMainLooper())
  private var wakeLock: PowerManager.WakeLock? = null
  private var receiver: BroadcastReceiver? = null
  private var wanted = false
  private var reading = false
  private var front = true
  private var near = false
  private var told = false
  private var farAt = 0L

  var onState: ((String) -> Unit)? = null

  fun init(context: Context) {
    this.context = context.applicationContext
  }

  private val power: PowerManager?
    get() = context?.getSystemService(Context.POWER_SERVICE) as PowerManager?
  private val sensors: SensorManager?
    get() = context?.getSystemService(Context.SENSOR_SERVICE) as SensorManager?

  fun supported(): Boolean {
    val power = power ?: return false
    val sensor = sensors?.getDefaultSensor(Sensor.TYPE_PROXIMITY) ?: return false
    return sensor.maximumRange > 0f &&
      power.isWakeLockLevelSupported(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK)
  }

  fun start(): Boolean {
    if (!supported()) return false
    wanted = true
    listenSleep()
    if (!front || reading) return true
    if (activate()) return true
    stop()
    return false
  }

  fun stop() {
    wanted = false
    deactivate()
    unlistenSleep()
  }

  fun stopSoon() {
    main.post { stop() }
  }

  private fun onMain(fn: () -> Unit) {
    if (Looper.myLooper() == Looper.getMainLooper()) fn() else main.post(fn)
  }

  fun paused() = onMain { pause() }

  fun resumed() = onMain { resume() }

  private fun pause() {
    front = false
    if (!reading) return
    if (power?.isInteractive != true) return away()
    checkAway()
  }

  private fun resume() {
    front = true
    main.removeCallbacks(awayCheck)
    if (!wanted) return
    if (reading) return reread()
    if (!activate()) {
      stop()
      onState?.invoke("error")
    }
  }

  // Android 9+ sends no on-change sensor events in the background, so the state is asked again
  private fun reread() {
    val sensors = sensors ?: return
    val sensor = sensors.getDefaultSensor(Sensor.TYPE_PROXIMITY) ?: return
    sensors.unregisterListener(listener)
    told = false
    if (!sensors.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_NORMAL, main)) {
      reading = false
      stop()
      onState?.invoke("error")
    }
  }

  private val listener = object : SensorEventListener {
    override fun onSensorChanged(event: SensorEvent) {
      if (!reading) return
      val distance = event.values.firstOrNull() ?: return
      val threshold = minOf(event.sensor.maximumRange, TYPICAL_THRESHOLD)
      val now = distance >= 0f && distance < threshold
      if (!now) farAt = SystemClock.uptimeMillis()
      if (told && now == near) return
      told = true
      near = now
      onState?.invoke(if (now) "near" else "far")
      if (!now && !front) checkAway()
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
  }

  private fun activate(): Boolean {
    val sensors = sensors ?: return false
    val sensor = sensors.getDefaultSensor(Sensor.TYPE_PROXIMITY) ?: return false
    val power = power ?: return false
    try {
      val lock = wakeLock
        ?: power.newWakeLock(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK, TAG).also {
          it.setReferenceCounted(false)
          wakeLock = it
        }
      if (!lock.isHeld) lock.acquire()
    } catch (_: Exception) {
      return false
    }
    told = false
    near = false
    if (!sensors.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_NORMAL, main)) {
      release()
      return false
    }
    reading = true
    return true
  }

  private fun deactivate() {
    main.removeCallbacks(awayCheck)
    if (reading) sensors?.unregisterListener(listener)
    reading = false
    near = false
    release()
  }

  private fun release() {
    val lock = wakeLock ?: return
    try {
      if (lock.isHeld) lock.release()
    } catch (_: Exception) {}
  }

  private fun away() {
    if (!reading) return
    deactivate()
    onState?.invoke("away")
  }

  private val awayCheck = Runnable {
    if (front || !reading || near) return@Runnable
    if (SystemClock.uptimeMillis() - farAt < AWAY_AFTER_MS) return@Runnable checkAway()
    away()
  }

  private fun checkAway() {
    main.removeCallbacks(awayCheck)
    main.postDelayed(awayCheck, AWAY_AFTER_MS)
  }

  private fun listenSleep() {
    if (receiver != null) return
    val context = context ?: return
    val made = object : BroadcastReceiver() {
      override fun onReceive(context: Context?, intent: Intent?) {
        if (intent?.action == Intent.ACTION_SCREEN_OFF) away()
      }
    }
    val filter = IntentFilter(Intent.ACTION_SCREEN_OFF)
    try {
      if (Build.VERSION.SDK_INT >= 33) {
        context.registerReceiver(made, filter, Context.RECEIVER_NOT_EXPORTED)
      } else {
        context.registerReceiver(made, filter)
      }
      receiver = made
    } catch (_: Exception) {}
  }

  private fun unlistenSleep() {
    val made = receiver ?: return
    receiver = null
    try {
      context?.unregisterReceiver(made)
    } catch (_: Exception) {}
  }
}
