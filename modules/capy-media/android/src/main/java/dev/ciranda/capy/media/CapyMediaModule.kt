// Capy's media module (src/media/README.md; ios/CapyMediaModule.swift is the same API on iOS):
// only what the Pear/Bare stack can't do on a phone. The codecs run in Bare (src/media/worklet).
// Expo Modules API: Module, Function, AsyncFunction, Events, View; Uint8Array in and
// NativeArrayBuffer out for bytes without base64.
package dev.ciranda.capy.media

import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.jni.NativeArrayBuffer
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.typedarray.Uint8Array
import java.nio.ByteBuffer

class CapyMediaModule : Module() {
  private var cameraWidth = 360
  private var cameraHeight = 640

  override fun definition() = ModuleDefinition {
    Name("CapyMedia")

    Events(
      "onAudio", "onVideoFrame", "onRoute", "onProblem", "onPlayer", "onRingEnded", "onScreenFrame",
      "onScreen", "onProximity"
    )

    // A JavaScript runtime starts (the app opened, or reloaded for an update or a language) or
    // ends: whatever an earlier one opened is let go, so no microphone, camera or call service stays
    // on, and no sound plays, with nobody holding it (the media is opened again by whoever needs it)
    OnCreate {
      val context = appContext.reactContext ?: return@OnCreate
      CapyAudio.init(context)
      CapyCamera.init(context)
      CapyRinger.init(context)
      CapyScreen.init(context)
      CapyProximity.init(context)
      letGo()
      CapyAudio.onCaptured = { sendEvent("onAudio", mapOf<String, Any>()) }
      CapyAudio.onRoute = { route, routes -> sendEvent("onRoute", mapOf("route" to route, "routes" to routes)) }
      CapyAudio.onProblem = { what -> sendEvent("onProblem", mapOf("what" to what)) }
      CapyCamera.onFrame = { sendEvent("onVideoFrame", mapOf<String, Any>()) }
      CapyPlayers.onPlayer = { id, state -> sendEvent("onPlayer", mapOf("id" to id, "state" to state)) }
      CapyRinger.onEnded = { id -> sendEvent("onRingEnded", mapOf("id" to id)) }
      CapyScreen.onFrame = { sendEvent("onScreenFrame", mapOf<String, Any>()) }
      CapyScreen.onState = { state, why -> sendEvent("onScreen", mapOf("state" to state, "why" to why)) }
      CapyProximity.onState = { state -> sendEvent("onProximity", mapOf("state" to state)) }
    }

    // Handset mode (0.0.11, CapyProximity): Capy's activity leaving the front (the sensor's own
    // screen-off at the ear does that too, and keeps the sensor) and coming back
    OnActivityEntersBackground { CapyProximity.paused() }
    OnActivityEntersForeground { CapyProximity.resumed() }

    // The screen's consent dialog answered (CapyScreen.ask)
    OnActivityResult { _, payload ->
      if (payload.requestCode == CapyScreen.REQUEST) CapyScreen.answered(payload.resultCode, payload.data)
    }

    OnDestroy {
      letGo()
    }

    // MARK: sound

    AsyncFunction("startAudio") { capture: Boolean ->
      CapyAudio.start(capture)
      val (route, routes) = CapyAudio.routeState()
      mapOf("route" to route, "routes" to routes)
    }

    Function("stopAudio") { CapyAudio.stop() }

    // Android keeps a call alive with the foreground service (startService)
    Function("setKeepAlive") { _: Boolean -> }

    // The microphone's 20 ms frames since the last call: [u32 at][960 x i16] each
    Function("drainAudio") { -> buffer(CapyAudio.drain()) }

    Function("playPcm") { key: String, pcm: Uint8Array ->
      CapyAudio.play(key, bytesOf(pcm))
    }

    Function("forgetPeer") { key: String -> CapyAudio.forget(key) }

    Function("getRoute") {
      val (route, routes) = CapyAudio.routeState()
      mapOf("route" to route, "routes" to routes)
    }

    AsyncFunction("setRoute") { route: String -> CapyAudio.setRoute(route) }

    // MARK: handset mode (0.0.11, CapyProximity): the proximity sensor while a call asks for it,
    // on the main thread; its readings come as onProximity

    AsyncFunction("hasProximity") { CapyProximity.supported() }

    AsyncFunction("startProximity") { CapyProximity.start() }.runOnQueue(Queues.MAIN)

    // Returns at once: the sensor and the wake lock are let go on the main thread, after a start
    Function("stopProximity") { CapyProximity.stopSoon() }

    Function("startService") { title: String, text: String, camera: Boolean ->
      appContext.reactContext?.let { CapyCallService.start(it, title, text, camera) }
      Unit
    }

    Function("stopService") {
      appContext.reactContext?.let { CapyCallService.stop(it) }
      Unit
    }

    // MARK: camera

    AsyncFunction("startCamera") { facing: String, width: Int, height: Int, fps: Int, promise: Promise ->
      cameraWidth = width
      cameraHeight = height
      CapyCamera.start(facing, width, height, fps) { error ->
        if (error != null) promise.reject("ERR_CAMERA", error, null)
        else promise.resolve(mapOf("facing" to CapyCamera.facing))
      }
    }

    Function("stopCamera") { CapyCamera.stop() }

    AsyncFunction("flipCamera") { promise: Promise ->
      CapyCamera.flip(cameraWidth, cameraHeight) { facing -> promise.resolve(facing) }
    }

    // Whether JavaScript takes the camera's frames: while it doesn't, none is packed or told
    Function("wantFrames") { on: Boolean -> CapyCamera.wantFrames = on }

    // 0.0.4: how many frames a second are packed and told at most, while the camera runs
    Function("setFrameRate") { fps: Int -> CapyCamera.setFrameRate(fps) }

    // 0.0.4: what the camera did since it started, for the call's log (counts and states only)
    Function("cameraStats") { -> CapyCamera.stats() }

    // The newest camera frame since the last call (16-byte header, then I420), empty if none
    Function("takeVideoFrame") { -> buffer(CapyCamera.takeFrame()) }

    AsyncFunction("takePhoto") { promise: Promise ->
      CapyCamera.takePhoto { photo, error ->
        if (photo != null) promise.resolve(photo) else promise.reject("ERR_PHOTO", error ?: "No photo", null)
      }
    }

    // MARK: your screen (0.0.4 item 6)

    Function("screenSupported") { CapyScreen.supported() }

    // The system's consent dialog, then the capture: resolves 'on' once it runs, 'denied' when the
    // person said no; rejects when it couldn't start. words: the notification's text and its Stop
    // sharing while it lasts
    AsyncFunction("startScreen") { longest: Int, fps: Int, words: Map<String, String>, promise: Promise ->
      val activity = appContext.currentActivity
        ?: return@AsyncFunction promise.reject("ERR_SCREEN", "Capy isn't in front", null)
      CapyCallService.shareWords(words["notification"] ?: "", words["stop"] ?: "")
      CapyScreen.wantFrames = true
      CapyScreen.ask(activity, longest, fps) { why ->
        when (why) {
          null -> promise.resolve("on")
          "denied" -> promise.resolve("denied")
          else -> promise.reject("ERR_SCREEN", why, null)
        }
      }
    }.runOnQueue(Queues.MAIN)

    Function("stopScreen") { CapyScreen.stop() }

    // Whether JavaScript takes the screen's frames (nobody takes it: none is packed)
    Function("wantScreenFrames") { on: Boolean -> CapyScreen.wantFrames = on }

    // The newest screen frame since the last call (16-byte header, then I420), empty if none
    Function("takeScreenFrame") { -> buffer(CapyScreen.takeFrame()) }

    // MARK: pictures

    // Someone's frame (RGBA) for the views showing `key`
    // Read in place from the JavaScript array (no 920 KB Java array per picture for the collector)
    Function("pushFrame") { key: String, width: Int, height: Int, data: Uint8Array ->
      CapyFrames.push(key, width, height, data.toDirectBuffer())
    }

    Function("clearFrames") { key: String -> CapyFrames.clear(key) }

    // MARK: files and tones

    AsyncFunction("playerLoad") { id: String, path: String, promise: Promise ->
      CapyPlayers.load(id, path) { duration, error ->
        if (duration != null) promise.resolve(duration) else promise.reject("ERR_PLAYER", error ?: "Can't play", null)
      }
    }

    Function("playerPlay") { id: String -> CapyPlayers.play(id) }
    Function("playerPause") { id: String -> CapyPlayers.pause(id) }
    Function("playerSeek") { id: String, ms: Double -> CapyPlayers.seek(id, ms) }
    Function("playerRate") { id: String, rate: Double -> CapyPlayers.setRate(id, rate) }
    Function("playerState") { id: String -> CapyPlayers.state(id) }
    Function("playerRelease") { id: String -> CapyPlayers.release(id) }

    Function("playTone") { id: String, pcm: Uint8Array, loop: Boolean, ring: Boolean ->
      CapyPlayers.tone(id, bytesOf(pcm), loop, ring)
    }

    Function("stopTone") { id: String -> CapyPlayers.stopTone(id) }

    // A call ringing (CapyRinger): the tone looped and a vibration each `period` seconds, as far
    // as Do Not Disturb and the ringer mode allow, ended by stopRing or by itself after timeoutMs
    // (then onRingEnded). Says what it does
    Function("startRing") { id: String, pcm: Uint8Array, sound: Boolean, vibrate: Boolean, period: Double, timeoutMs: Int ->
      CapyRinger.start(id, bytesOf(pcm), sound, vibrate, period, timeoutMs)
    }

    Function("stopRing") { id: String -> CapyRinger.stop(id) }

    // MARK: views

    View(CapyVideoView::class) {
      Prop("streamKey") { view: CapyVideoView, key: String? -> view.setStream(key) }
      Prop("fit") { view: CapyVideoView, fit: String? -> view.setFit(fit) }
      Prop("mirror") { view: CapyVideoView, mirror: Boolean? -> view.setMirror(mirror ?: false) }
    }

    View(CapySelfView::class) {
      Prop("fit") { view: CapySelfView, fit: String? -> view.setFit(fit) }
    }

    View(CapyClipView::class) {
      Events("onEnded", "onSize", "onClipError")
      Prop("path") { view: CapyClipView, path: String? -> view.setPath(path) }
      Prop("playing") { view: CapyClipView, playing: Boolean? -> view.setPlaying(playing ?: false) }
      Prop("fit") { view: CapyClipView, fit: String? -> view.setFit(fit) }
    }
  }

  private fun letGo() {
    CapyProximity.stopSoon()
    CapyRinger.stop(null)
    CapyAudio.stop()
    CapyCamera.stop()
    CapyScreen.letGo()
    CapyPlayers.reset()
    CapyFrames.reset()
    appContext.reactContext?.let { CapyCallService.reset(it) }
  }

  private fun bytesOf(array: Uint8Array): ByteArray {
    val bytes = ByteArray(array.byteLength)
    if (bytes.isNotEmpty()) array.read(bytes, 0, bytes.size)
    return bytes
  }

  private fun buffer(bytes: ByteArray?): NativeArrayBuffer {
    val data = bytes ?: ByteArray(0)
    val direct = ByteBuffer.allocateDirect(data.size)
    direct.put(data)
    direct.rewind()
    return NativeArrayBuffer(direct)
  }
}
