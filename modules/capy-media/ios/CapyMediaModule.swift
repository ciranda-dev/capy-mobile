import ExpoModulesCore

public class CapyMediaModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CapyMedia")

    Events(
      "onAudio", "onVideoFrame", "onRoute", "onProblem", "onPlayer", "onRingEnded", "onScreenFrame",
      "onScreen", "onProximity", "onPip", "onCallKit", "onVoipToken", "onCameraInterrupted")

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
      CapyPip.shared.onState = { [weak self] on in self?.sendEvent("onPip", ["on": on]) }
      CapyCamera.shared.onInterrupted = { [weak self] reason in
        self?.sendEvent("onCameraInterrupted", ["reason": reason as Any])
      }
      CapyCallKit.shared.onAction = { [weak self] action, more in
        self?.sendEvent("onCallKit", more.merging(["action": action]) { kept, _ in kept })
      }
      CapyVoip.shared.onToken = { [weak self] token in self?.sendEvent("onVoipToken", ["token": token]) }
    }

    OnDestroy {
      letGo()
    }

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

    Function("stopAudio") {
      let audio = CapyAudio.shared
      audio.queue.async { audio.stop() }
    }

    Function("setKeepAlive") { (on: Bool) in
      CapyAudio.shared.setKeepAlive(on)
    }

    Function("noiseSupported") { () -> Bool in
      return CapyDenoise.supported
    }

    Function("setNoiseSuppression") { (on: Bool) in
      CapyAudio.shared.setNoiseSuppression(on)
    }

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

    AsyncFunction("hasProximity") { () -> Bool in
      return CapyProximity.shared.supported()
    }.runOnQueue(.main)

    AsyncFunction("startProximity") { () -> Bool in
      return CapyProximity.shared.start()
    }.runOnQueue(.main)

    Function("stopProximity") {
      DispatchQueue.main.async { CapyProximity.shared.stop() }
    }

    Function("setPip") { (on: Bool, stream: String?, name: String, wide: Bool, recording: String) in
      DispatchQueue.main.async {
        CapyPip.shared.set(on: on, stream: stream, name: name, wide: wide, recording: recording)
      }
    }

    // on the JavaScript thread, so the session is CallKit's before the call's startAudio asks for it
    Function("callStart") { (room: String, name: String, video: Bool, incoming: Bool) in
      CapyAudio.shared.setCallKit(true)
      DispatchQueue.main.async {
        CapyCallKit.shared.start(room: room, name: name, video: video, incoming: incoming)
      }
    }

    Function("callEnd") {
      CapyAudio.shared.setCallKit(false)
      DispatchQueue.main.async { CapyCallKit.shared.end() }
    }

    Function("callMuted") { (muted: Bool) in
      DispatchQueue.main.async { CapyCallKit.shared.mute(muted) }
    }

    AsyncFunction("takeCallAnswer") { () -> [String: Any]? in
      return CapyCallKit.shared.takeAnswer()
    }.runOnQueue(.main)

    AsyncFunction("rungCall") { () -> String? in
      return CapyCallKit.shared.rung
    }.runOnQueue(.main)

    Function("endRing") { (room: String) in
      DispatchQueue.main.async { CapyCallKit.shared.endRing(room) }
    }

    Function("setVoip") { (on: Bool) in
      DispatchQueue.main.async { CapyVoip.shared.set(on) }
    }

    AsyncFunction("voipToken") { () -> String in
      return CapyVoip.shared.token
    }.runOnQueue(.main)

    Function("multitaskingCamera") { () -> Bool in
      return CapyCamera.shared.session.isMultitaskingCameraAccessSupported
    }

    Function("startService") { (_: String, _: String, _: Bool) in }
    Function("stopService") {}

    // not Expo's one AsyncFunction queue for every module, which the camera's slow start held
    AsyncFunction("startCamera") {
      (facing: String, width: Int, height: Int, fps: Int) -> [String: Any] in
      try CapyCamera.shared.start(facing: facing, width: width, height: height, fps: fps)
      return ["facing": CapyCamera.shared.facing]
    }.runOnQueue(CapyCamera.calls)

    Function("stopCamera") {
      CapyCamera.shared.stop()
    }

    AsyncFunction("flipCamera") { () -> String in
      return try CapyCamera.shared.flip()
    }.runOnQueue(CapyCamera.calls)

    Function("wantFrames") { (on: Bool) in
      CapyCamera.shared.wantFrames = on
    }

    Function("setFrameRate") { (fps: Int) in
      CapyCamera.shared.setFrameRate(fps)
    }

    Function("cameraStats") { () -> [String: Any] in
      return CapyCamera.shared.stats()
    }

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

    Function("screenSupported") { () -> Bool in
      return CapyScreen.shared.supported()
    }

    AsyncFunction("startScreen") { (longest: Int, fps: Int, words: [String: String]) -> String in
      try CapyScreen.shared.ask(longest: longest, fps: fps, ended: words["ended"] ?? "")
      return "asked"
    }

    Function("stopScreen") {
      CapyScreen.shared.stop()
    }

    Function("wantScreenFrames") { (on: Bool) in
      CapyScreen.shared.wantFrames = on
    }

    Function("takeScreenFrame") { () -> ArrayBuffer in
      return copied(CapyScreen.shared.take())
    }

    Function("pushFrame") { (key: String, width: Int, height: Int, data: Uint8Array) in
      CapyFrames.shared.push(
        key, width, height, UnsafeRawBufferPointer(start: data.rawPointer, count: data.byteLength))
    }

    Function("clearFrames") { (key: String) in
      CapyFrames.shared.clear(key)
    }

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

    Function("startRing") {
      (id: String, pcm: Uint8Array, sound: Bool, vibrate: Bool, period: Double, timeoutMs: Int)
        -> [String: Any] in
      let data = Data(bytes: pcm.rawPointer, count: pcm.byteLength)
      return CapyRinger.shared.start(
        id, data, sound: sound, vibrate: vibrate, period: period, timeoutMs: timeoutMs)
    }

    Function("stopRing") { (id: String) in CapyRinger.shared.stop(id) }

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
  DispatchQueue.main.async {
    CapyProximity.shared.stop()
    CapyPip.shared.set(on: false, stream: nil, name: "", wide: false)
  }
  DispatchQueue.main.async { CapyCallKit.shared.letGo() }
  CapyCamera.shared.stop()
  CapyScreen.shared.stop()
  CapyRinger.shared.stop(nil)
  CapyPlayers.shared.reset()
  CapyFrames.shared.reset()
}

// never an empty ArrayBuffer: an empty Data may have no bytes to point at
private func copied(_ data: Data?) -> ArrayBuffer {
  guard let bytes = data, !bytes.isEmpty else { return ArrayBuffer.wrap(dataWithoutCopy: Data(count: 1)) }
  return ArrayBuffer.wrap(dataWithoutCopy: bytes)
}
