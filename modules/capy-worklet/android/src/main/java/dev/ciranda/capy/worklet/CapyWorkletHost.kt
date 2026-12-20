package dev.ciranda.capy.worklet

import android.content.Context
import android.util.Log
import java.nio.ByteBuffer
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.launch
import to.holepunch.bare.kit.Ipc
import to.holepunch.bare.kit.Worklet

class CapyWorkletHost(
  private val context: Context,
  private val memoryLimit: Int,
  private val dropAbove: Int,
  private val onReadable: () -> Unit
) {
  private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
  private val outgoing = Channel<ByteArray>(Channel.UNLIMITED)
  private val lock = Any()
  private var worklet: Worklet? = null
  private var ipc: Ipc? = null
  private var queued = 0L
  private var dropped = false
  private var suspended = false
  @Volatile private var ended = false
  @Volatile private var closed = false

  private val incoming = ArrayList<ByteArray>()
  private var incomingBytes = 0
  private var told = false

  fun start(filename: String, source: String, args: Array<String>) {
    if (ended) return
    val made = Worklet(context, Worklet.Options(memoryLimit = memoryLimit.toLong()))
    val opened =
      try {
        Ipc(made)
      } catch (error: Throwable) {
        made.close()
        throw error
      }
    try {
      made.start(filename, source.toByteArray(Charsets.UTF_8), args.toList())
    } catch (error: Throwable) {
      opened.close()
      made.close()
      throw error
    }
    synchronized(lock) {
      if (ended) {
        opened.close()
        made.close()
        return
      }
      worklet = made
      ipc = opened
      if (suspended) made.suspend()
    }
    scope.launch {
      opened.data.collect { received(it) }
      closePipe()
    }
    scope.launch {
      for (data in outgoing) {
        try {
          opened.write(data)
        } catch (error: Exception) {
          closePipe()
          break
        }
        synchronized(lock) { queued -= data.size }
      }
    }
  }

  private fun received(data: ByteArray) {
    if (ended || data.isEmpty()) return
    var tell = false
    synchronized(lock) {
      incoming.add(data)
      incomingBytes += data.size
      if (!told) {
        told = true
        tell = true
      }
    }
    if (tell) onReadable()
  }

  fun take(): ByteBuffer? {
    synchronized(lock) {
      told = false
      if (incomingBytes == 0) return null
      val out = ByteBuffer.allocateDirect(incomingBytes)
      for (piece in incoming) out.put(piece)
      out.flip()
      incoming.clear()
      incomingBytes = 0
      return out
    }
  }

  fun write(buffer: ByteBuffer) {
    val size = buffer.remaining()
    if (size == 0 || ended || closed) return
    val bytes = ByteArray(size)
    buffer.get(bytes)
    synchronized(lock) {
      if (dropAbove > 0 && queued + size > dropAbove) {
        if (!dropped) {
          dropped = true
          Log.w("capy-worklet", "the worklet is behind, writes are dropped until it catches up")
        }
        return
      }
      dropped = false
      queued += size
    }
    outgoing.trySend(bytes)
  }

  private fun closePipe() {
    if (closed) return
    closed = true
    outgoing.close()
    val pipe = synchronized(lock) { ipc.also { ipc = null } }
    pipe?.close()
  }

  fun suspend() {
    synchronized(lock) {
      if (ended || suspended) return
      suspended = true
      worklet?.suspend()
    }
  }

  fun resume() {
    synchronized(lock) {
      if (ended || !suspended) return
      suspended = false
      worklet?.resume()
    }
  }

  fun terminate() {
    if (ended) return
    ended = true
    closePipe()
    val made = synchronized(lock) { worklet.also { worklet = null } }
    made?.close()
    scope.cancel()
    synchronized(lock) {
      incoming.clear()
      incomingBytes = 0
    }
  }
}
