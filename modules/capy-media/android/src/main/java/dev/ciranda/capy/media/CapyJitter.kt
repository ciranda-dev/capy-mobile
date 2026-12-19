// One person's voice, played from a small queue: the desktop's renderer/js/media/worklets/
// playback.js, line for line (see ios/CapyJitter.swift, the same buffer on iOS).
package dev.ciranda.capy.media

class CapyJitter {
  companion object {
    const val RATE = 48000
    private fun ms(value: Int) = value * RATE / 1000
    val LEAST = ms(60)
    val MOST = ms(200)
    val STEP = ms(20)
    val EASE = ms(10)
    val TRIM = ms(20)
    val SPAN = ms(140)
    val GAP = ms(500)
    val CALM = ms(10000)
  }

  private val ring = FloatArray(RATE * 2)
  private var head = 0
  var queued = 0
    private set
  private var playing = false
  private var prebuffer = LEAST
  private var clock = 0L
  private var dryAt: Long? = null
  private var calmSince = 0L

  fun push(samples: FloatArray, size: Int = samples.size) {
    val capacity = ring.size
    var count = size
    var from = 0
    if (count > capacity) {
      from = count - capacity
      count = capacity
    }
    if (queued + count > capacity) drop(queued + count - capacity)
    var write = (head + queued) % capacity
    for (i in 0 until count) {
      ring[write] = samples[from + i]
      write++
      if (write == capacity) write = 0
    }
    queued += count
    if (queued <= prebuffer + SPAN) return
    drop(queued - (prebuffer + TRIM))
  }

  private fun drop(count: Int) {
    val n = minOf(count, queued)
    head = (head + n) % ring.size
    queued -= n
  }

  // Adds this person's next `count` samples into `out` (mixing)
  fun pull(out: FloatArray, count: Int) {
    clock += count
    if (!playing && queued >= prebuffer) {
      val dry = dryAt
      if (dry != null && clock - dry <= GAP + prebuffer) prebuffer = minOf(MOST, prebuffer + STEP)
      dryAt = null
      playing = true
      calmSince = clock
    }
    if (!playing) return
    if (clock - calmSince >= CALM) {
      prebuffer = maxOf(LEAST, prebuffer - EASE)
      calmSince = clock
    }
    val take = minOf(count, queued)
    val capacity = ring.size
    var read = head
    for (i in 0 until take) {
      out[i] += ring[read]
      read++
      if (read == capacity) read = 0
    }
    head = read
    queued -= take
    if (take < count) {
      playing = false
      dryAt = clock
    }
  }
}
