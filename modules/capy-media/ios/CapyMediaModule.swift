// Capy's media module (src/media/README.md): only what the Pear/Bare stack can't do on a phone.
// The codecs (Opus, VP8, WebM) run in Bare, in src/media/worklet; this opens the microphone, the
// speaker and the camera, draws pictures and plays files. Expo Modules API: Module, Function,
// AsyncFunction, Events, View; Uint8Array in and ArrayBuffer out for bytes without base64.
import ExpoModulesCore

public class CapyMediaModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CapyMedia")

    Events(
      "onAudio", "onVideoFrame", "onRoute", "onProblem", "onPlayer", "onRingEnded", "onScreenFrame",
      "onScreen", "onProximity")

    // A JavaScript runtime starts (the app opened, or reloaded for an update or a language) or
    // ends: whatever an earlier one opened is let go, so no microphone or camera stays on, and no
    // sound plays, with nobody holding it (the media is opened again by whoever needs it)
    OnCreate {
      letGo()
      CapyAudio.shared.onCaptured = { [weak self] in self?.sendEvent("onAudio", [:]) }
      CapyAudio.shared.onRoute = { [weak self] route, routes in
        self?.sendEvent("onRoute", ["route": route, "routes": routes])
      }
      CapyAudio.shared.onProblem = { [weak self] what in self?.sendEvent("onProblem", ["what": what]) }
      CapyCamera.shared.onFrame = { [weak self] in self?.sendEvent("onVideoFrame", [:]) }
      CapyPlayers.shared.onPlayer = { [weak self] id, state in
        self?.sendEvent("onPlayer", ["id": id, "state": state])
      }
      CapyRinger.shared.onEnded = { [weak self] id in self?.sendEvent("onRingEnded", ["id": id]) }
      CapyScreen.shared.onFrame = { [weak self] in self?.sendEvent("onScreenFrame", [:]) }
      CapyScreen.shared.onState = { [weak self] state, why in
        self?.sendEvent("onScreen", ["state": state, "why": why])
      }
      CapyProximity.shared.onState = { [weak self] state in
        self?.sendEvent("onProximity", ["state": state])
      }
    }

    OnDestroy {
      letGo()
    }

    // MARK: sound

    // On the audio's own queue, never the main thread (CapyAudio.queue)
    AsyncFunction("startAudio") { (capture: Bool, promise: Promise) in
      let audio = CapyAudio.shared
      audio.queue.async {
        do {
          try audio.start(capture: capture)
          let (route, routes) = audio.routeState()
          promise.resolve(["route": route, "routes": routes])
        } catch {
          promise.reject("ERR_AUDIO", error.localizedDescription)
        }
      }
    }

    // Returns at once: the engine and the session stop on the audio's queue, in order with a start
    Function("stopAudio") {
      let audio = CapyAudio.shared
      audio.queue.async { audio.stop() }
    }

    Function("setKeepAlive") { (on: Bool) in
      CapyAudio.shared.setKeepAlive(on)
    }

    // The microphone's 20 ms frames since the last call: [u32 at][960 x i16] each
    Function("drainAudio") { () -> ArrayBuffer in
      return copied(CapyAudio.shared.drain())
    }

    Function("playPcm") { (key: String, pcm: Uint8Array) in
      CapyAudio.shared.play(key, UnsafeRawBufferPointer(start: pcm.rawPointer, count: pcm.byteLength))
    }

    Function("forgetPeer") { (key: String) in
      CapyAudio.shared.forget(key)
    }

    Function("getRoute") { () -> [String: Any] in
      let (route, routes) = CapyAudio.shared.routeState()
      return ["route": route, "routes": routes]
    }

    AsyncFunction("setRoute") { (route: String, promise: Promise) in
      let audio = CapyAudio.shared
      audio.queue.async {
        do {
          try audio.setRoute(route)
          promise.resolve(nil)
        } catch {
          promise.reject("ERR_AUDIO", error.localizedDescription)
        }
      }
    }

    // MARK: handset mode (0.0.11, CapyProximity): the proximity sensor while a call asks for it,
    // on the main thread as UIDevice wants; its readings come as onProximity

    AsyncFunction("hasProximity") { () -> Bool in
      return CapyProximity.shared.supported()
    }.runOnQueue(.main)

    AsyncFunction("startProximity") { () -> Bool in
      return CapyProximity.shared.start()
    }.runOnQueue(.main)

    // Returns at once: monitoring stops on the main thread, in order with a start
    Function("stopProximity") {
      DispatchQueue.main.async { CapyProximity.shared.stop() }
    }

    // iOS keeps a call alive through the audio background mode while the engine runs; Android
    // needs a foreground service, so these are for its sake
    Function("startService") { (_: String, _: String, _: Bool) in }
    Function("stopService") {}

    // MARK: camera

    // On a queue of the camera's calls (they wait on the camera's own queue, where startRunning and
    // a stop that runs before them take a while), never Expo's one queue for every module's
    // AsyncFunction, which they held for as long
    AsyncFunction("startCamera") {
      (facing: String, width: Int, height: Int, fps: Int) -> [String: Any] in
      try CapyCamera.shared.start(facing: facing, width: width, height: height, fps: fps)
      return ["facing": CapyCamera.shared.facing]
    }.runOnQueue(CapyCamera.calls)

    // Returns at once: the session stops on the camera's queue (stopRunning blocks for a while)
    Function("stopCamera") {
      CapyCamera.shared.stop()
    }

    AsyncFunction("flipCamera") { () -> String in
      return try CapyCamera.shared.flip()
    }.runOnQueue(CapyCamera.calls)

    // Whether JavaScript takes the camera's frames: while it doesn't, none is packed or told
    Function("wantFrames") { (on: Bool) in
      CapyCamera.shared.wantFrames = on
    }

    // 0.0.4: how many frames a second are packed and told at most, while the camera runs
    Function("setFrameRate") { (fps: Int) in
      CapyCamera.shared.setFrameRate(fps)
    }

    // 0.0.4: what the camera did since it started, for the call's log (counts and states only)
    Function("cameraStats") { () -> [String: Any] in
      return CapyCamera.shared.stats()
    }

    // The newest camera frame since the last call (16-byte header, then NV12), empty if none
    Function("takeVideoFrame") { () -> ArrayBuffer in
      return copied(CapyCamera.shared.take())
    }

    AsyncFunction("takePhoto") { (promise: Promise) in
      CapyCamera.shared.takePhoto { result in
        switch result {
        case .success(let photo): promise.resolve(photo)
        case .failure(let error): promise.reject("ERR_PHOTO", error.localizedDescription)
        }
      }
    }

    // MARK: your screen (0.0.4 item 6)

    Function("screenSupported") { () -> Bool in
      return CapyScreen.shared.supported()
    }

    // iOS's broadcast sheet, with Capy's extension picked: resolves 'asked' once it is up (iOS
    // says nothing more until the broadcast starts: onScreen 'on'). words.ended: what iOS's alert
    // says when Capy ends the broadcast
    AsyncFunction("startScreen") { (longest: Int, fps: Int, words: [String: String]) -> String in
      try CapyScreen.shared.ask(longest: longest, fps: fps, ended: words["ended"] ?? "")
      return "asked"
    }

    Function("stopScreen") {
      CapyScreen.shared.stop()
    }

    // Whether JavaScript takes the screen's frames (nobody takes it: none is kept or told)
    Function("wantScreenFrames") { (on: Bool) in
      CapyScreen.shared.wantFrames = on
    }

    // The newest screen frame since the last call (16-byte header, then NV12), empty if none
    Function("takeScreenFrame") { () -> ArrayBuffer in
      return copied(CapyScreen.shared.take())
    }

    // MARK: pictures

    // Someone's frame (NV12) for the views showing `key`
    Function("pushFrame") { (key: String, width: Int, height: Int, data: Uint8Array) in
      CapyFrames.shared.push(
        key, width, height, UnsafeRawBufferPointer(start: data.rawPointer, count: data.byteLength))
    }

    Function("clearFrames") { (key: String) in
      CapyFrames.shared.clear(key)
    }

    // MARK: files and tones

    AsyncFunction("playerLoad") { (id: String, path: String) -> Double in
      return try CapyPlayers.shared.load(id, path)
    }.runOnQueue(.main)

    Function("playerPlay") { (id: String) in CapyPlayers.shared.play(id) }
    Function("playerPause") { (id: String) in CapyPlayers.shared.pause(id) }
    Function("playerSeek") { (id: String, ms: Double) in CapyPlayers.shared.seek(id, ms) }
    Function("playerRate") { (id: String, rate: Double) in CapyPlayers.shared.setRate(id, rate) }
    Function("playerState") { (id: String) -> [String: Any] in CapyPlayers.shared.state(id) }
    Function("playerRelease") { (id: String) in CapyPlayers.shared.release(id) }

    Function("playTone") { (id: String, pcm: Uint8Array, loop: Bool, ring: Bool) in
      let data = Data(bytes: pcm.rawPointer, count: pcm.byteLength)
      try CapyPlayers.shared.tone(id, data, loop: loop, ring: ring)
    }

    Function("stopTone") { (id: String) in CapyPlayers.shared.stopTone(id) }

    // A call ringing (CapyRinger): the tone looped, a vibration each `period` seconds, ended by
    // stopRing or by itself after timeoutMs (then onRingEnded). Says what it does
    Function("startRing") {
      (id: String, pcm: Uint8Array, sound: Bool, vibrate: Bool, period: Double, timeoutMs: Int)
        -> [String: Any] in
      let data = Data(bytes: pcm.rawPointer, count: pcm.byteLength)
      return CapyRinger.shared.start(
        id, data, sound: sound, vibrate: vibrate, period: period, timeoutMs: timeoutMs)
    }

    Function("stopRing") { (id: String) in CapyRinger.shared.stop(id) }

    // MARK: views

    View(CapyVideoView.self) {
      Prop("streamKey") { (view: CapyVideoView, key: String?) in view.setStream(key) }
      Prop("fit") { (view: CapyVideoView, fit: String?) in view.setFit(fit) }
      Prop("mirror") { (view: CapyVideoView, mirror: Bool?) in view.setMirror(mirror ?? false) }
    }

    View(CapySelfView.self) {
      Prop("fit") { (view: CapySelfView, fit: String?) in view.setFit(fit) }
    }

    View(CapyClipView.self) {
      Events("onEnded", "onSize", "onClipError")
      Prop("path") { (view: CapyClipView, path: String?) in view.setPath(path) }
      Prop("playing") { (view: CapyClipView, playing: Bool?) in view.setPlaying(playing ?? false) }
      Prop("fit") { (view: CapyClipView, fit: String?) in view.setFit(fit) }
    }
  }
}

private func letGo() {
  let audio = CapyAudio.shared
  audio.queue.async { audio.stop() }
  DispatchQueue.main.async { CapyProximity.shared.stop() }
  CapyCamera.shared.stop()
  CapyScreen.shared.stop()
  CapyRinger.shared.stop(nil)
  CapyPlayers.shared.reset()
  CapyFrames.shared.reset()
}

// Data handed to JavaScript as an ArrayBuffer without a copy (as expo's own fetch module does)
// (never an empty one: an empty Data may have no bytes to point at; JavaScript reads a buffer
// shorter than one frame as none)
private func copied(_ data: Data?) -> ArrayBuffer {
  guard let bytes = data, !bytes.isEmpty else { return ArrayBuffer.wrap(dataWithoutCopy: Data(count: 1)) }
  return ArrayBuffer.wrap(dataWithoutCopy: bytes)
}
