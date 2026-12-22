import Foundation

// DeepFilterNet3 on this phone, on the microphone before it is encoded
final class CapyDenoise {
  #if CAPY_DEEPFILTERNET
    static let supported = true
  #else
    static let supported = false
  #endif

  // at most 25 dB off, the desktop's limit while someone speaks; no pause gate here
  private static let limit: Float = 25
  private static let window = 100

  private var state: OpaquePointer?
  private var out = [Float]()
  private var busy = 0.0
  private var frames = 0
  private var slowWindows = 0

  init?() {
    #if CAPY_DEEPFILTERNET
      guard let made = df_create("", CapyDenoise.limit, nil) else {
        NSLog("capy-media: noise suppression couldn't start")
        return nil
      }
      let hop = df_get_frame_length(made)
      // the microphone's 960-sample pieces are cut into whole frames
      guard hop > 0 && CapyAudio.frame % hop == 0 else {
        NSLog("capy-media: noise suppression frames of \(hop) don't fit")
        df_free(made)
        return nil
      }
      state = made
      out = [Float](repeating: 0, count: hop)
      NSLog("capy-media: noise suppression on")
    #else
      return nil
    #endif
  }

  deinit {
    #if CAPY_DEEPFILTERNET
      if let state = state { df_free(state) }
    #endif
  }

  // false once it failed, or this phone can't keep up: two 2 s windows in a row over half of real time
  func process(_ samples: inout [Float], seconds: Double) -> Bool {
    #if CAPY_DEEPFILTERNET
      guard let state = state else { return false }
      let started = DispatchTime.now().uptimeNanoseconds
      let hop = out.count
      var failed = false
      samples.withUnsafeMutableBufferPointer { input in
        out.withUnsafeMutableBufferPointer { output in
          var at = 0
          while !failed && at + hop <= input.count {
            failed = df_process_frame(state, input.baseAddress! + at, output.baseAddress!).isNaN
            if !failed { (input.baseAddress! + at).update(from: output.baseAddress!, count: hop) }
            at += hop
          }
        }
      }
      if failed {
        NSLog("capy-media: noise suppression failed on a frame")
        return false
      }
      busy += Double(DispatchTime.now().uptimeNanoseconds - started) / 1e9
      frames += 1
      if frames < CapyDenoise.window { return true }
      slowWindows = busy > seconds * Double(CapyDenoise.window) / 2 ? slowWindows + 1 : 0
      busy = 0
      frames = 0
      return slowWindows < 2
    #else
      return false
    #endif
  }
}
