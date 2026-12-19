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

  private var ring: [Float]
  private var head = 0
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
    drop(queued - (prebuffer + CapyJitter.trim))
  }

  private func drop(_ count: Int) {
    let n = min(count, queued)
    head = (head + n) % ring.count
    queued -= n
  }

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
      playing = false
      dryAt = clock
    }
  }
}
