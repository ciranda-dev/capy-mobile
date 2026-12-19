// A call ringing on the phone (0.0.3 item 10; ios/CapyRinger.swift on iOS): the ring tone
// JavaScript rendered (the desktop's tones.js chime) looped in CapyPlayers' AudioTrack with the
// ringtone usage, and a vibration with the ringtone usage, for at most `timeoutMs` even if
// JavaScript never says stop (its timers pause with Capy in the background). It does only what the
// phone allows: nothing with Do Not Disturb on (Capy's calls are no priority interruption), the
// vibration alone in Vibrate mode, nothing in Silent mode or with the ring volume at 0; the system
// applies its own ring vibration setting on top (the ringtone usage). Android docs: AudioManager
// getRingerMode / getStreamVolume(STREAM_RING), NotificationManager getCurrentInterruptionFilter,
// Vibrator / VibratorManager with VibrationEffect.createWaveform and VibrationAttributes.
package dev.ciranda.capy.media

import android.app.NotificationManager
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager

object CapyRinger {
  private var context: Context? = null
  private var current: String? = null
  private val main = Handler(Looper.getMainLooper())
  private var deadline: Runnable? = null
  var onEnded: ((String) -> Unit)? = null

  fun init(context: Context) {
    this.context = context.applicationContext
  }

  private fun vibrator(): Vibrator? {
    val context = context ?: return null
    return if (Build.VERSION.SDK_INT >= 31) {
      (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager?)?.defaultVibrator
    } else {
      @Suppress("DEPRECATION")
      context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator?
    }
  }

  // What the phone lets a ring do now: Do Not Disturb, the ringer mode and the ring volume
  fun policy(): Map<String, Any> {
    val context = context ?: return mapOf("sound" to false, "vibrate" to false, "why" to "none")
    val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager?
    val notifications = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager?
    val filter = notifications?.currentInterruptionFilter ?: NotificationManager.INTERRUPTION_FILTER_UNKNOWN
    val dnd = filter != NotificationManager.INTERRUPTION_FILTER_ALL &&
      filter != NotificationManager.INTERRUPTION_FILTER_UNKNOWN
    val mode = audio?.ringerMode ?: AudioManager.RINGER_MODE_NORMAL
    val volume = audio?.getStreamVolume(AudioManager.STREAM_RING) ?: 0
    val hasVibrator = vibrator()?.hasVibrator() == true
    val why = when {
      dnd -> "dnd"
      mode == AudioManager.RINGER_MODE_SILENT -> "silent"
      mode == AudioManager.RINGER_MODE_VIBRATE -> "vibrate"
      volume == 0 -> "volume"
      else -> "ring"
    }
    return mapOf(
      "sound" to (why == "ring"),
      "vibrate" to (hasVibrator && (why == "ring" || why == "vibrate" || why == "volume")),
      "why" to why
    )
  }

  @Synchronized
  fun start(id: String, pcm: ByteArray, sound: Boolean, vibrate: Boolean, period: Double, timeoutMs: Int): Map<String, Any> {
    stop(null)
    current = id
    val allowed = policy()
    val withSound = sound && allowed["sound"] == true
    val withVibration = vibrate && allowed["vibrate"] == true
    if (withSound) {
      try {
        CapyPlayers.tone(toneId(id), pcm, true, true)
      } catch (_: Exception) {}
    }
    if (withVibration) buzz(period)
    val end = Runnable {
      if (stopIf(id)) onEnded?.invoke(id)
    }
    deadline = end
    main.postDelayed(end, maxOf(1000, timeoutMs).toLong())
    return mapOf("sound" to withSound, "vibrate" to withVibration, "why" to (allowed["why"] ?: "ring"))
  }

  // A buzz at the start of every loop of the tone, the rest of it still
  private fun buzz(period: Double) {
    val vibrator = vibrator() ?: return
    val cycle = (period * 1000).toLong().coerceAtLeast(1000)
    val on = 800L.coerceAtMost(cycle / 2)
    val effect = VibrationEffect.createWaveform(longArrayOf(0, on, cycle - on), 0)
    try {
      if (Build.VERSION.SDK_INT >= 33) {
        vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_RINGTONE))
      } else {
        @Suppress("DEPRECATION")
        vibrator.vibrate(
          effect,
          AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
        )
      }
    } catch (_: Exception) {}
  }

  @Synchronized
  private fun stopIf(id: String): Boolean {
    if (current != id) return false
    stop(id)
    return true
  }

  // null: whatever rings
  @Synchronized
  fun stop(id: String?) {
    val ringing = current ?: return
    if (id != null && id != ringing) return
    current = null
    deadline?.let { main.removeCallbacks(it) }
    deadline = null
    CapyPlayers.stopTone(toneId(ringing))
    try {
      vibrator()?.cancel()
    } catch (_: Exception) {}
  }

  private fun toneId(id: String) = "ring:$id"
}
