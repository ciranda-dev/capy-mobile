// One person's voice, played from a small queue: the desktop's renderer/js/media/worklets/
// playback.js, line for line. Frames arrive unevenly over the network, so playback starts once
// `prebuffer` is queued and starts over that way after running dry. A queue past prebuffer + SPAN
// (a burst after a stall) drops its oldest audio back down to prebuffer + TRIM. The buffer follows
// the link (1.0.9): running dry and refilled within GAP makes it STEP longer, up to MOST; every
// CALM of playing without running dry makes it EASE shorter, down to LEAST.
import Foundation

final class CapyJitter {
  static let rate = 48000
  private static func ms(_ value: Int) -> Int { value * rate / 1000 }
  static let least = ms(60)
  static let most = ms(200)
  static let step = ms(20)
  static let ease = ms(10)
  static let trim = ms(20)
  static let span = ms(140)
  static let gap = ms(500)
  static let calm = ms(10000)

  // A ring of samples: what is queued, oldest first
  private var ring: [Float]
  private var head = 0 // read position
  private(set) var queued = 0
  private var playing = false
  private var prebuffer = CapyJitter.least
  private var clock = 0
  private var dryAt: Int? = nil
  private var calmSince = 0

  init() {
    ring = [Float](repeating: 0, count: CapyJitter.rate * 2)
  }

  func push(_ samples: UnsafeBufferPointer<Float>) {
    let capacity = ring.count
    var count = samples.count
    var from = 0
    if count > capacity {
      from = count - capacity
      count = capacity
    }
    if queued + count > capacity { drop(queued + count - capacity) }
    var write = (head + queued) % capacity
    for i in 0..<count {
      ring[write] = samples[from + i]
      write += 1
      if write == capacity { write = 0 }
    }
    queued += count
    if queued <= prebuffer + CapyJitter.span { return }
    // A burst after a stall: back down to prebuffer + TRIM, oldest first
    drop(queued - (prebuffer + CapyJitter.trim))
  }

  private func drop(_ count: Int) {
    let n = min(count, queued)
    head = (head + n) % ring.count
    queued -= n
  }

  // Adds this person's next `count` samples into `out` (mixing)
  func pull(into out: UnsafeMutablePointer<Float>, count: Int) {
    clock += count
    if !playing && queued >= prebuffer {
      if let dry = dryAt, clock - dry <= CapyJitter.gap + prebuffer {
        prebuffer = min(CapyJitter.most, prebuffer + CapyJitter.step)
      }
      dryAt = nil
      playing = true
      calmSince = clock
    }
    if !playing { return }
    if clock - calmSince >= CapyJitter.calm {
      prebuffer = max(CapyJitter.least, prebuffer - CapyJitter.ease)
      calmSince = clock
    }
    let take = min(count, queued)
    let capacity = ring.count
    var read = head
    for i in 0..<take {
      out[i] += ring[read]
      read += 1
      if read == capacity { read = 0 }
    }
    head = read
    queued -= take
    if take < count {
      playing = false // ran dry: fill up again first
      dryAt = clock
    }
  }
}
