package dev.ciranda.capy.media

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.AutomaticGainControl
import android.media.audiofx.NoiseSuppressor
import android.os.Build
import android.os.Handler
import android.os.Looper
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executor

object CapyAudio {
  const val RATE = 48000
  const val FRAME = 960
  private const val FRAME_NANOS = FRAME * 1_000_000_000L / RATE

  private var context: Context? = null
  private val manager: AudioManager?
    get() = context?.getSystemService(Context.AUDIO_SERVICE) as AudioManager?

  @Volatile var running = false
    private set
  private var capture = false
  @Volatile private var record: AudioRecord? = null
  private var track: AudioTrack? = null
  private var recordThread: Thread? = null
  private var playThread: Thread? = null
  private var effects = mutableListOf<android.media.audiofx.AudioEffect>()
  private var focus: AudioFocusRequest? = null
  private var savedMode = AudioManager.MODE_NORMAL

  private val capturedLock = Any()
  private var captured = ByteArrayOutputStream()
  private var notified = false

  private val peers = HashMap<String, CapyJitter>()

  private val denoiseLock = Any()
  private var denoiseWanted = false
  private var denoiser: CapyDenoise? = null
  private var denoiseSlow = false

  var onCaptured: (() -> Unit)? = null
  var onRoute: ((String, List<String>) -> Unit)? = null
  var onProblem: ((String) -> Unit)? = null

  private val main = Handler(Looper.getMainLooper())
  private val mainExecutor = Executor { main.post(it) }
  private var deviceCallback: AudioDeviceCallback? = null
  private var commListener: AudioManager.OnCommunicationDeviceChangedListener? = null

  fun init(context: Context) {
    this.context = context.applicationContext
  }

  @SuppressLint("MissingPermission")
  @Synchronized
  fun start(capture: Boolean) {
    val manager = manager ?: throw IllegalStateException("No audio")
    if (running) {
      if (capture && record == null) startRecord()
      this.capture = capture || this.capture
      return
    }
    this.capture = capture
    savedMode = manager.mode
    manager.mode = AudioManager.MODE_IN_COMMUNICATION
    val attributes = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
      .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
      .build()
    focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
      .setAudioAttributes(attributes)
      .build()
    focus?.let { manager.requestAudioFocus(it) }
    startTrack(attributes)
    if (capture) startRecord()
    running = true
    observe()
    report()
  }

  // the call's audio runs on without a microphone it wasn't allowed: this adds it, never restarts it
  @Synchronized
  fun takeMic(): Boolean {
    if (!running) return false
    if (record == null) {
      capture = true
      startRecord()
    }
    return record != null
  }

  @Synchronized
  fun stop() {
    if (!running) return
    running = false
    recordThread?.interrupt()
    playThread?.interrupt()
    try { record?.stop() } catch (_: Exception) {}
    record?.release()
    record = null
    val old = synchronized(denoiseLock) {
      denoiseSlow = false
      denoiser.also { denoiser = null }
    }
    old?.release()
    for (effect in effects) effect.release()
    effects.clear()
    try { track?.stop() } catch (_: Exception) {}
    track?.release()
    track = null
    recordThread = null
    playThread = null
    synchronized(peers) { peers.clear() }
    synchronized(capturedLock) {
      captured = ByteArrayOutputStream()
      notified = false
    }
    unobserve()
    val manager = manager
    if (manager != null) {
      if (Build.VERSION.SDK_INT >= 31) manager.clearCommunicationDevice()
      else {
        @Suppress("DEPRECATION")
        manager.isSpeakerphoneOn = false
        @Suppress("DEPRECATION")
        manager.stopBluetoothSco()
      }
      focus?.let { manager.abandonAudioFocusRequest(it) }
      manager.mode = savedMode
    }
    focus = null
  }

  @SuppressLint("MissingPermission")
  private fun startRecord() {
    val min = AudioRecord.getMinBufferSize(RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    val made = AudioRecord(
      MediaRecorder.AudioSource.VOICE_COMMUNICATION, RATE, AudioFormat.CHANNEL_IN_MONO,
      AudioFormat.ENCODING_PCM_16BIT, maxOf(min, FRAME * 2 * 4)
    )
    if (made.state != AudioRecord.STATE_INITIALIZED) {
      made.release()
      onProblem?.invoke("mic-gone")
      return
    }
    val session = made.audioSessionId
    if (AcousticEchoCanceler.isAvailable()) AcousticEchoCanceler.create(session)?.let { it.enabled = true; effects.add(it) }
    if (NoiseSuppressor.isAvailable()) NoiseSuppressor.create(session)?.let { it.enabled = true; effects.add(it) }
    if (AutomaticGainControl.isAvailable()) AutomaticGainControl.create(session)?.let { it.enabled = true; effects.add(it) }
    record = made
    made.startRecording()
    makeDenoiser()
    val thread = Thread({
      android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_URGENT_AUDIO)
      val frame = ShortArray(FRAME)
      val samples = FloatArray(FRAME)
      val bytes = ByteArray(4 + FRAME * 2)
      while (!Thread.currentThread().isInterrupted && record === made) {
        var filled = 0
        while (filled < FRAME) {
          val read = made.read(frame, filled, FRAME - filled)
          if (read <= 0) break
          filled += read
        }
        if (filled < FRAME) {
          if (running && record === made) onProblem?.invoke("mic-gone")
          break
        }
        if (!denoise(frame, samples)) onProblem?.invoke("noise-off")
        val at = (System.currentTimeMillis() and 0xffffffffL).toInt()
        bytes[0] = (at and 0xff).toByte()
        bytes[1] = ((at shr 8) and 0xff).toByte()
        bytes[2] = ((at shr 16) and 0xff).toByte()
        bytes[3] = ((at ushr 24) and 0xff).toByte()
        for (i in 0 until FRAME) {
          val value = frame[i].toInt()
          bytes[4 + i * 2] = (value and 0xff).toByte()
          bytes[5 + i * 2] = ((value shr 8) and 0xff).toByte()
        }
        var notify = false
        synchronized(capturedLock) {
          if (captured.size() > (4 + FRAME * 2) * 100) captured = ByteArrayOutputStream()
          captured.write(bytes)
          if (!notified) {
            notified = true
            notify = true
          }
        }
        if (notify) onCaptured?.invoke()
      }
    }, "capy-mic")
    recordThread = thread
    thread.start()
  }

  @Synchronized
  fun setNoiseSuppression(on: Boolean) {
    val old = synchronized(denoiseLock) {
      if (on == denoiseWanted) return
      denoiseWanted = on
      denoiser.also { if (!on) denoiser = null }
    }
    // taken out under the lock, so the microphone's thread no longer uses it
    if (!on) old?.release()
    if (on) makeDenoiser()
  }

  // loading the model takes hundreds of ms: on a thread of its own, never the microphone's
  private fun makeDenoiser() {
    val needed = synchronized(denoiseLock) { denoiseWanted && !denoiseSlow && denoiser == null }
    if (!needed || record == null) return
    Thread({
      val made = CapyDenoise.create()
      if (made == null) {
        if (CapyDenoise.supported) onProblem?.invoke("noise-off")
        return@Thread
      }
      synchronized(denoiseLock) {
        if (denoiseWanted && record != null && denoiser == null) denoiser = made else made.release()
      }
    }, "capy-denoise").start()
  }

  // false once it failed or couldn't keep up, and the microphone goes on as it is
  private fun denoise(frame: ShortArray, samples: FloatArray): Boolean {
    synchronized(denoiseLock) {
      val denoise = denoiser ?: return true
      for (i in 0 until FRAME) samples[i] = frame[i] / 32768f
      val kept = denoise.process(samples, FRAME_NANOS)
      for (i in 0 until FRAME) frame[i] = (samples[i].coerceIn(-1f, 1f) * 32767f).toInt().toShort()
      if (kept) return true
      denoise.release()
      denoiser = null
      denoiseSlow = true
      return false
    }
  }

  private fun startTrack(attributes: AudioAttributes) {
    val format = AudioFormat.Builder()
      .setSampleRate(RATE)
      .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
      .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
      .build()
    val min = AudioTrack.getMinBufferSize(RATE, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
    val made = AudioTrack.Builder()
      .setAudioAttributes(attributes)
      .setAudioFormat(format)
      .setBufferSizeInBytes(maxOf(min, FRAME * 2 * 3))
      .setTransferMode(AudioTrack.MODE_STREAM)
      .setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY)
      .build()
    track = made
    made.play()
    val thread = Thread({
      android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_URGENT_AUDIO)
      val mix = FloatArray(FRAME)
      val out = ShortArray(FRAME)
      while (!Thread.currentThread().isInterrupted && track === made) {
        java.util.Arrays.fill(mix, 0f)
        synchronized(peers) { for (jitter in peers.values) jitter.pull(mix, FRAME) }
        for (i in 0 until FRAME) {
          val value = mix[i].coerceIn(-1f, 1f)
          out[i] = (value * 32767).toInt().toShort()
        }
        val written = made.write(out, 0, FRAME)
        if (written < 0) break
      }
    }, "capy-speaker")
    playThread = thread
    thread.start()
  }

  fun drain(): ByteArray? {
    synchronized(capturedLock) {
      notified = false
      if (captured.size() == 0) return null
      val bytes = captured.toByteArray()
      captured = ByteArrayOutputStream()
      return bytes
    }
  }

  fun play(key: String, pcm: ByteArray) {
    val count = pcm.size / 2
    if (count == 0) return
    val floats = FloatArray(count)
    for (i in 0 until count) {
      val value = (pcm[i * 2].toInt() and 0xff) or (pcm[i * 2 + 1].toInt() shl 8)
      floats[i] = value.toShort() / 32768f
    }
    synchronized(peers) {
      val jitter = peers.getOrPut(key) { CapyJitter() }
      jitter.push(floats, count)
    }
  }

  fun forget(key: String) {
    synchronized(peers) { peers.remove(key) }
  }

  private fun nameOf(type: Int): String? = when (type) {
    AudioDeviceInfo.TYPE_BUILTIN_EARPIECE -> "earpiece"
    AudioDeviceInfo.TYPE_BUILTIN_SPEAKER -> "speaker"
    AudioDeviceInfo.TYPE_BLUETOOTH_SCO, AudioDeviceInfo.TYPE_BLE_HEADSET -> "bluetooth"
    AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
    AudioDeviceInfo.TYPE_USB_HEADSET -> "wired"
    else -> null
  }

  fun routeState(): Pair<String, List<String>> {
    val manager = manager ?: return Pair("speaker", listOf("speaker"))
    if (Build.VERSION.SDK_INT >= 31) {
      val routes = manager.availableCommunicationDevices.mapNotNull { nameOf(it.type) }.distinct()
      val current = manager.communicationDevice?.let { nameOf(it.type) } ?: "earpiece"
      return Pair(current, order(routes))
    }
    val outputs = manager.getDevices(AudioManager.GET_DEVICES_OUTPUTS).mapNotNull { nameOf(it.type) }
    val routes = mutableListOf<String>()
    val wired = outputs.contains("wired")
    if (!wired) routes.add("earpiece")
    routes.add("speaker")
    if (wired) routes.add("wired")
    if (outputs.contains("bluetooth")) routes.add("bluetooth")
    @Suppress("DEPRECATION")
    val current = when {
      manager.isSpeakerphoneOn -> "speaker"
      manager.isBluetoothScoOn -> "bluetooth"
      wired -> "wired"
      else -> "earpiece"
    }
    return Pair(current, routes)
  }

  private fun order(routes: List<String>): List<String> =
    listOf("earpiece", "speaker", "wired", "bluetooth").filter { routes.contains(it) }

  fun setRoute(route: String) {
    val manager = manager ?: return
    if (Build.VERSION.SDK_INT >= 31) {
      val device = manager.availableCommunicationDevices.firstOrNull { nameOf(it.type) == route }
      if (device != null) manager.setCommunicationDevice(device)
      else if (route == "earpiece") manager.clearCommunicationDevice()
    } else {
      @Suppress("DEPRECATION")
      when (route) {
        "speaker" -> { manager.stopBluetoothSco(); manager.isBluetoothScoOn = false; manager.isSpeakerphoneOn = true }
        "bluetooth" -> { manager.isSpeakerphoneOn = false; manager.startBluetoothSco(); manager.isBluetoothScoOn = true }
        else -> { manager.stopBluetoothSco(); manager.isBluetoothScoOn = false; manager.isSpeakerphoneOn = false }
      }
    }
    main.postDelayed({ report() }, 300)
  }

  private fun report() {
    val (route, routes) = routeState()
    onRoute?.invoke(route, routes)
  }

  private fun observe() {
    val manager = manager ?: return
    val callback = object : AudioDeviceCallback() {
      override fun onAudioDevicesAdded(added: Array<out AudioDeviceInfo>?) { report() }
      override fun onAudioDevicesRemoved(removed: Array<out AudioDeviceInfo>?) { report() }
    }
    manager.registerAudioDeviceCallback(callback, main)
    deviceCallback = callback
    if (Build.VERSION.SDK_INT >= 31) {
      val listener = AudioManager.OnCommunicationDeviceChangedListener { report() }
      manager.addOnCommunicationDeviceChangedListener(mainExecutor, listener)
      commListener = listener
    }
  }

  private fun unobserve() {
    val manager = manager ?: return
    deviceCallback?.let { manager.unregisterAudioDeviceCallback(it) }
    deviceCallback = null
    if (Build.VERSION.SDK_INT >= 31) {
      commListener?.let { manager.removeOnCommunicationDeviceChangedListener(it) }
    }
    commListener = null
  }
}
