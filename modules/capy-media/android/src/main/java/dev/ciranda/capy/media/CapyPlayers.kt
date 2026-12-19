// Voice messages and the call's sounds (ios/CapyPlayers.swift on iOS): a voice message plays from
// the WAV file the codec worklet decoded it into (MediaPlayer, with seek and PlaybackParams'
// speed); a tone is the PCM JavaScript synthesized as the desktop's tones.js does, in a static
// AudioTrack, played once or looped. Android docs: MediaPlayer, PlaybackParams, AudioTrack.
package dev.ciranda.capy.media

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.media.MediaPlayer
import android.media.PlaybackParams
import android.os.Handler
import android.os.Looper

object CapyPlayers {
  private class Entry(val player: MediaPlayer) {
    var rate = 1f
  }

  private val players = HashMap<String, Entry>()
  private val tones = HashMap<String, AudioTrack>()
  private val main = Handler(Looper.getMainLooper())
  var onPlayer: ((String, String) -> Unit)? = null

  // Resolves the length in ms, on the main thread
  fun load(id: String, path: String, done: (Double?, String?) -> Unit) {
    main.post {
      try {
        release(id)
        val player = MediaPlayer()
        player.setAudioAttributes(
          AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
        )
        player.setDataSource(path.removePrefix("file://"))
        player.prepare()
        player.setOnCompletionListener {
          it.seekTo(0)
          onPlayer?.invoke(id, "ended")
        }
        players[id] = Entry(player)
        done(player.duration.toDouble(), null)
      } catch (err: Exception) {
        done(null, err.message ?: "Can't play")
      }
    }
  }

  fun play(id: String) {
    main.post {
      val entry = players[id] ?: return@post
      try {
        // Setting the speed starts a paused player, so it is set as it starts
        entry.player.playbackParams = PlaybackParams().setSpeed(entry.rate)
        if (!entry.player.isPlaying) entry.player.start()
        onPlayer?.invoke(id, "playing")
      } catch (_: Exception) {}
    }
  }

  fun pause(id: String) {
    main.post {
      val entry = players[id] ?: return@post
      if (entry.player.isPlaying) entry.player.pause()
      onPlayer?.invoke(id, "paused")
    }
  }

  fun seek(id: String, ms: Double) {
    main.post { players[id]?.player?.seekTo(ms.toInt()) }
  }

  fun setRate(id: String, rate: Double) {
    main.post {
      val entry = players[id] ?: return@post
      entry.rate = rate.toFloat().coerceIn(0.5f, 2f)
      if (entry.player.isPlaying) entry.player.playbackParams = PlaybackParams().setSpeed(entry.rate)
    }
  }

  fun state(id: String): Map<String, Any> {
    val entry = players[id] ?: return mapOf("position" to 0, "duration" to 0, "playing" to false)
    return try {
      mapOf(
        "position" to entry.player.currentPosition.toDouble(),
        "duration" to entry.player.duration.toDouble(),
        "playing" to entry.player.isPlaying
      )
    } catch (_: Exception) {
      mapOf("position" to 0, "duration" to 0, "playing" to false)
    }
  }

  fun release(id: String) {
    players.remove(id)?.player?.release()
  }

  // Every player and tone stops (a new JavaScript runtime holds none of them)
  fun reset() {
    main.post {
      for (entry in players.values) entry.player.release()
      players.clear()
    }
    synchronized(this) { for (id in tones.keys.toList()) stopTone(id) }
  }

  // pcm: mono 48 kHz s16le; a loop repeats it whole
  @Synchronized
  fun tone(id: String, pcm: ByteArray, loop: Boolean, ring: Boolean) {
    stopTone(id)
    val usage = if (ring) AudioAttributes.USAGE_NOTIFICATION_RINGTONE
    else AudioAttributes.USAGE_VOICE_COMMUNICATION_SIGNALLING
    val track = AudioTrack.Builder()
      .setAudioAttributes(AudioAttributes.Builder().setUsage(usage).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
      .setAudioFormat(
        AudioFormat.Builder().setSampleRate(48000).setEncoding(AudioFormat.ENCODING_PCM_16BIT)
          .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build()
      )
      .setBufferSizeInBytes(maxOf(pcm.size, 2))
      .setTransferMode(AudioTrack.MODE_STATIC)
      .build()
    track.write(pcm, 0, pcm.size)
    if (loop) track.setLoopPoints(0, pcm.size / 2, -1)
    track.play()
    tones[id] = track
    if (!loop) main.postDelayed({ if (tones[id] === track) stopTone(id) }, pcm.size / 96L + 200)
  }

  @Synchronized
  fun stopTone(id: String) {
    val track = tones.remove(id) ?: return
    try { track.stop() } catch (_: Exception) {}
    track.release()
  }
}
