// Handset mode (0.0.11, design-1.0.21/handset-mode.md; ios/CapyProximity.swift is the same on iOS):
// the proximity sensor, read only while a call asks for it (src/media/call.ts: the call runs,
// Settings' Handset mode is on, the camera is off). PowerManager's PROXIMITY_SCREEN_OFF_WAKE_LOCK
// turns the screen off at the ear and on again by itself, the system's own behaviour for a call
// held to the ear; SensorManager's TYPE_PROXIMITY says near or far to JavaScript, which moves the
// sound to the earpiece and back. Nothing is kept: no reading is stored, logged or sent anywhere.
//
// The wake lock is held only while JavaScript asks and Capy is in front. It is let go when
// JavaScript stops (the call ended, the switch went off, the camera came on), when the phone goes
// to sleep (its power button: ACTION_SCREEN_OFF, which the sensor's own screen-off doesn't send),
// when another app takes the front, and when a JavaScript runtime starts or ends (letGo). Android
// stops Capy's activity while the sensor has the screen off, as it stops the dialer's: AOSP's
// InCallUI ProximitySensor still counts that as showing (PowerManager.isInteractive stays true), and
// so does this: a pause with the phone at the ear keeps both. No permission is asked: WAKE_LOCK is a
// normal one, granted at install. Android docs: PowerManager.newWakeLock, isWakeLockLevelSupported,
// isInteractive, WakeLock.release, SensorManager.getDefaultSensor, Sensor.TYPE_PROXIMITY,
// Intent.ACTION_SCREEN_OFF. Everything here runs on the main thread.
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
  // Android's own reading of a proximity sensor (DisplayPowerController): near is nearer than
  // 5 cm, or than the sensor's range when that is shorter (many only say 0 or their range)
  private const val TYPICAL_THRESHOLD = 5f
  // Capy paused with the phone away from the ear for this long: another app is in front
  private const val AWAY_AFTER_MS = 1000L

  private var context: Context? = null
  private val main = Handler(Looper.getMainLooper())
  private var wakeLock: PowerManager.WakeLock? = null
  private var receiver: BroadcastReceiver? = null
  private var wanted = false // JavaScript asked for it
  private var reading = false // the sensor listened to and the wake lock held
  private var front = true // Capy's activity in front (or stopped by the sensor at the ear)
  private var near = false
  private var told = false
  private var farAt = 0L

  // 'near', 'far', 'away' (Capy left the front: nothing is read until it is back), 'error' (it
  // couldn't be held again: the call stops asking)
  var onState: ((String) -> Unit)? = null

  fun init(context: Context) {
    this.context = context.applicationContext
  }

  private val power: PowerManager?
    get() = context?.getSystemService(Context.POWER_SERVICE) as PowerManager?
  private val sensors: SensorManager?
    get() = context?.getSystemService(Context.SENSOR_SERVICE) as SensorManager?

  // Whether this phone has the sensor, and lets the screen go off with it
  fun supported(): Boolean {
    val power = power ?: return false
    val sensor = sensors?.getDefaultSensor(Sensor.TYPE_PROXIMITY) ?: return false
    return sensor.maximumRange > 0f &&
      power.isWakeLockLevelSupported(PowerManager.PROXIMITY_SCREEN_OFF_WAKE_LOCK)
  }

  // JavaScript asks for the sensor: false when this phone has none or it couldn't be held
  fun start(): Boolean {
    if (!supported()) return false
    wanted = true
    listenSleep()
    if (!front || reading) return true
    if (activate()) return true
    stop()
    return false
  }

  // The call let go (it ended, the switch went off, the camera came on): the screen comes back on
  // at once, also at the ear
  fun stop() {
    wanted = false
    deactivate()
    unlistenSleep()
  }

  // From any thread: in order on the main one
  fun stopSoon() {
    main.post { stop() }
  }

  // On the main thread, at once when already there (the activity's own callbacks are)
  private fun onMain(fn: () -> Unit) {
    if (Looper.myLooper() == Looper.getMainLooper()) fn() else main.post(fn)
  }

  // Capy's activity paused (the module's OnActivityEntersBackground)
  fun paused() = onMain { pause() }

  // Capy's activity in front again (OnActivityEntersForeground)
  fun resumed() = onMain { resume() }

  private fun pause() {
    front = false
    if (!reading) return
    // asleep already: let go now; else it may be the sensor's own screen-off at the ear
    if (power?.isInteractive != true) return away()
    checkAway()
  }

  // The sensor is read again if a call still asks, and says its state as it stands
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

  // Back in front from the ear: the state is asked again (registering says it at once), in case
  // Android held a reading back while Capy's activity was stopped (Android 9 and later give an app
  // in the background no on-change sensor events)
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
      // the first reading after it starts is always said (Android gives the state at once)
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
      // for as long as the call asks and Capy is in front: every way out lets it go (deactivate)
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

  // At once (no RELEASE_FLAG_WAIT_FOR_NO_PROXIMITY): the screen comes back even at the ear
  private fun release() {
    val lock = wakeLock ?: return
    try {
      if (lock.isHeld) lock.release()
    } catch (_: Exception) {}
  }

  // Capy left the front for real: nothing is read until it is back
  private fun away() {
    if (!reading) return
    deactivate()
    onState?.invoke("away")
  }

  // Paused with the phone away from the ear (and not just come away from it: the screen is coming
  // back) for AWAY_AFTER_MS: another app is in front
  private val awayCheck = Runnable {
    if (front || !reading || near) return@Runnable
    if (SystemClock.uptimeMillis() - farAt < AWAY_AFTER_MS) return@Runnable checkAway()
    away()
  }

  private fun checkAway() {
    main.removeCallbacks(awayCheck)
    main.postDelayed(awayCheck, AWAY_AFTER_MS)
  }

  // The phone going to sleep (its power button, or the screen's timeout with the phone away from
  // the ear: at the ear it doesn't sleep). Not sent for the sensor's own screen-off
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
