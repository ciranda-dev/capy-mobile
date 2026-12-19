// One Bare worklet and its pipe, handled off the JavaScript thread (src/worker/worklet.ts;
// ios/CapyWorkletHost.m is the same on iOS). Bare Kit's public Java API (Worklet, IPC): the IPC's
// looper callbacks wake again and again for as long as the pipe stays readable or writable, so they
// run on a thread of this host's own, where each wake reads every byte there is and the writable
// callback is set only while bytes wait to go. JavaScript is told once per batch ("readable") and
// takes the batch whenever it gets to it; nothing waits on the JavaScript thread.
package dev.ciranda.capy.worklet

import android.os.Handler
import android.os.HandlerThread
import android.util.Log
import java.nio.ByteBuffer
import java.util.ArrayDeque
import to.holepunch.bare.kit.IPC
import to.holepunch.bare.kit.Worklet

class CapyWorkletHost(
  private val memoryLimit: Int,
  // > 0: a write that would queue more than that many bytes for the worklet is dropped whole (a
  // media frame); 0 never drops (the worker's)
  private val dropAbove: Int,
  private val onReadable: () -> Unit
) {
  // The IPC's looper callbacks, its reads and writes, and the worklet's life: this thread only
  private val thread = HandlerThread("capy-worklet").also { it.start() }
  private val handler = Handler(thread.looper)
  private var worklet: Worklet? = null
  private var ipc: IPC? = null
  private val outgoing = ArrayDeque<ByteBuffer>()
  private var queued = 0L
  private var waiting = false
  private var suspended = false
  private var dropped = false
  @Volatile private var ended = false

  // Read on the host's thread, taken on the JavaScript thread
  private val lock = Any()
  private val incoming = ArrayList<ByteBuffer>()
  private var incomingBytes = 0
  private var told = false

  // Blocks until Bare has loaded the worklet: never the main or the JavaScript thread
  fun start(filename: String, source: String, args: Array<String>) {
    if (ended) return
    val options = Worklet.Options()
    if (memoryLimit > 0) options.memoryLimit(memoryLimit)
    val made = Worklet(options)
    made.start(filename, source, Charsets.UTF_8, args)
    val posted = handler.post {
      if (ended) {
        made.terminate()
        return@post
      }
      worklet = made
      // Made on this thread: its looper is the one the IPC's callbacks come on
      val opened = IPC(made)
      ipc = opened
      opened.readable { readAll(opened) }
      if (suspended) made.suspend()
      flush()
    }
    if (!posted) made.terminate() // ended while it started: its thread is gone
  }

  // Everything the pipe holds, at once
  private fun readAll(from: IPC) {
    if (ended) return
    var got = false
    while (true) {
      val data = from.read() ?: break // nothing more for now
      if (data.limit() == 0) {
        from.readable(null) // the worklet's end is gone: a closed pipe would wake for ever
        break
      }
      synchronized(lock) {
        incoming.add(data)
        incomingBytes += data.limit()
      }
      got = true
    }
    if (!got) return
    var tell = false
    synchronized(lock) {
      if (!told && incomingBytes > 0) {
        told = true
        tell = true
      }
    }
    if (tell) onReadable()
  }

  // Every byte read since the last take, or null; the next bytes are told again
  fun take(): ByteBuffer? {
    synchronized(lock) {
      told = false
      if (incomingBytes == 0) return null
      if (incoming.size == 1) {
        // one read since the last take (the usual case): handed over as it is, no copy
        val only = incoming[0]
        incoming.clear()
        incomingBytes = 0
        return only
      }
      val out = ByteBuffer.allocateDirect(incomingBytes)
      for (piece in incoming) out.put(piece)
      out.flip()
      incoming.clear()
      incomingBytes = 0
      return out
    }
  }

  // A direct buffer of its own (the module copies the JavaScript bytes into it)
  fun write(buffer: ByteBuffer) {
    val size = buffer.remaining()
    if (size == 0 || ended) return
    handler.post {
      if (ended) return@post
      if (dropAbove > 0 && queued + size > dropAbove) {
        if (!dropped) {
          dropped = true
          Log.w("capy-worklet", "the worklet is behind, writes are dropped until it catches up")
        }
        return@post
      }
      dropped = false
      outgoing.add(buffer)
      queued += size
      flush()
    }
  }

  // As much as the pipe takes, in order; the rest when it can take more
  private fun flush() {
    val pipe = ipc ?: return
    if (ended) return
    while (outgoing.isNotEmpty()) {
      val head = outgoing.peekFirst()!!
      val left = head.limit()
      val written = pipe.write(head)
      if (written < 0) {
        outgoing.clear() // the pipe is gone
        queued = 0
        break
      }
      queued -= written
      if (written < left) {
        // IPC.write sends from the buffer's start: what is left goes on as a slice of its own
        head.position(written)
        outgoing.pollFirst()
        outgoing.addFirst(head.slice())
        if (!waiting) {
          waiting = true
          pipe.writable { flush() }
        }
        return
      }
      outgoing.pollFirst()
    }
    if (waiting) {
      waiting = false
      pipe.writable(null)
    }
  }

  fun suspend() {
    handler.post {
      if (ended || suspended) return@post
      suspended = true
      worklet?.suspend()
    }
  }

  fun resume() {
    handler.post {
      if (ended || !suspended) return@post
      suspended = false
      worklet?.resume()
    }
  }

  // Closes the pipe and ends the worklet; waits for it (a new runtime's worklet may need what this
  // one held, the worker its storage)
  fun terminate() {
    if (ended) return
    ended = true
    val done = java.util.concurrent.CountDownLatch(1)
    handler.post {
      try {
        ipc?.let {
          it.readable(null)
          it.writable(null)
          it.close()
        }
        ipc = null
        worklet?.terminate()
        worklet = null
        outgoing.clear()
        queued = 0
      } finally {
        done.countDown()
      }
    }
    done.await(5, java.util.concurrent.TimeUnit.SECONDS)
    thread.quitSafely()
    synchronized(lock) {
      incoming.clear()
      incomingBytes = 0
    }
  }
}
