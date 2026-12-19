// The PIN lock on Android, as the desktop's electron/pin.js keeps it on a computer, with the
// phone's keystore under it:
//  - the record is a file in the app's no-backup folder, sealed by an AES-GCM key of the Android
//    Keystore (CapySeal; the key never leaves the Keystore), so a copy of the file opens on no
//    other phone and can't be tried anywhere else; the hash in it is PBKDF2-HMAC-SHA256 at OWASP's
//    600,000 iterations (Password Storage Cheat Sheet), a 16-byte random salt and a 32-byte key,
//    its parameters kept so they can be raised (the platform has no scrypt);
//  - the tries are counted here and written before each verdict (AtomicFile: the whole record or
//    the old one): a try is down as wrong before its hash is worked out, so quitting Capy
//    mid-check never gives it back; a right one clears the count. 5 wrong, then 30 s, 1 min,
//    5 min, 15 min, then 1 h each; 100 in a row and the PIN opens nothing (NIST SP 800-63B's
//    ceiling), "Forgot your PIN?" then being the way in;
//  - a wait runs on the clock that counts since the phone started, deep sleep included
//    (SystemClock.elapsedRealtime), as long as the phone hasn't restarted (Settings.Global's
//    BOOT_COUNT): a wall clock set back or forward changes nothing. After a restart it goes on from
//    the wall clock (one set back counts from now, never longer than the wait), and from there on
//    the new start's clock;
//  - a record that is damaged or can't be opened locks: there is no way past it but "Forgot your
//    PIN?". JavaScript hears { ok, waitMs, left }, plus whether one is set or broken.
package dev.ciranda.capy.lock

import android.content.Context
import android.os.SystemClock
import android.provider.Settings
import android.util.AtomicFile
import android.util.Base64
import org.json.JSONObject
import java.io.File
import java.io.FileNotFoundException
import java.security.SecureRandom
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

class PinLock private constructor(private val context: Context) {
  companion object {
    const val LENGTH = 6
    const val FREE = 5
    val WAITS = longArrayOf(30_000, 60_000, 5 * 60_000, 15 * 60_000, 60 * 60_000)
    const val MAX_FAILS = 100
    const val ITERATIONS = 600_000
    const val SALT = 16
    const val KEY = 32
    private const val ALIAS = "capy-pin"
    private const val MAX_FILE = 16 * 1024

    @Volatile private var instance: PinLock? = null

    fun of(context: Context): PinLock =
      instance ?: synchronized(this) {
        instance ?: PinLock(context.applicationContext).also { instance = it }
      }

    fun isPin(value: String) = value.length == LENGTH && value.all { it in '0'..'9' }

    fun waitFor(fails: Int): Long =
      if (fails < FREE) 0 else WAITS[minOf(fails - FREE, WAITS.size - 1)]
  }

  private data class Record(
    val iterations: Int,
    val salt: String,
    val hash: String,
    val fails: Int,
    val waitMs: Long,
    val waitFrom: Long, // wall clock, ms
    val boot: Int, // the phone's start the wait began in (-1 for none)
    val monoFrom: Long // that start's clock, ms, when the wait began
  )

  private sealed class Loaded {
    object None : Loaded()
    object Broken : Loaded()
    class Set(val record: Record) : Loaded()
  }

  private val file = AtomicFile(File(File(context.noBackupFilesDir, "capy-lock"), "pin.bin"))

  // MARK: clocks

  private fun wall() = System.currentTimeMillis()

  private fun mono() = SystemClock.elapsedRealtime()

  private fun boot(): Int =
    try {
      Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, -1)
    } catch (_: Exception) {
      -1
    }

  // MARK: the record

  private fun load(): Loaded {
    val bytes =
      try {
        file.readFully()
      } catch (_: FileNotFoundException) {
        return Loaded.None
      }
    if (!file.baseFile.exists()) return Loaded.None
    if (bytes.size > MAX_FILE) return Loaded.Broken
    return try {
      val json = JSONObject(String(CapySeal.decrypt(ALIAS, bytes), Charsets.UTF_8))
      val record =
        Record(
          iterations = json.getInt("iterations"),
          salt = json.getString("salt"),
          hash = json.getString("hash"),
          fails = json.getInt("fails"),
          waitMs = json.getLong("waitMs"),
          waitFrom = json.getLong("waitFrom"),
          boot = json.optInt("boot", -1),
          monoFrom = json.optLong("monoFrom", 0)
        )
      if (json.getInt("v") != 1 || json.getString("kdf") != "pbkdf2-sha256" || !valid(record)) {
        Loaded.Broken
      } else {
        Loaded.Set(record)
      }
    } catch (_: Exception) {
      Loaded.Broken // a Keystore that lost its key, a changed byte, a record cut short
    }
  }

  private fun valid(record: Record): Boolean {
    if (record.iterations < 100_000 || record.iterations > 100_000_000) return false
    val salt = runCatching { Base64.decode(record.salt, Base64.NO_WRAP) }.getOrNull() ?: return false
    val hash = runCatching { Base64.decode(record.hash, Base64.NO_WRAP) }.getOrNull() ?: return false
    if (salt.size != SALT || hash.size != KEY) return false
    if (record.fails < 0 || record.waitMs < 0 || record.waitMs > WAITS.last()) return false
    return record.waitFrom >= 0
  }

  private fun write(record: Record) {
    val json =
      JSONObject()
        .put("v", 1)
        .put("kdf", "pbkdf2-sha256")
        .put("iterations", record.iterations)
        .put("salt", record.salt)
        .put("hash", record.hash)
        .put("fails", record.fails)
        .put("waitMs", record.waitMs)
        .put("waitFrom", record.waitFrom)
        .put("boot", record.boot)
        .put("monoFrom", record.monoFrom)
    val sealed = CapySeal.encrypt(ALIAS, json.toString().toByteArray(Charsets.UTF_8))
    file.baseFile.parentFile?.mkdirs()
    val out = file.startWrite()
    try {
      out.write(sealed)
      file.finishWrite(out)
    } catch (err: Exception) {
      file.failWrite(out)
      throw err
    }
  }

  private fun hashOf(pin: String, salt: ByteArray, iterations: Int): ByteArray {
    val spec = PBEKeySpec(pin.toCharArray(), salt, iterations, KEY * 8)
    try {
      return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded
    } finally {
      spec.clearPassword()
    }
  }

  private fun fresh(pin: String): Record {
    val salt = ByteArray(SALT).also { SecureRandom().nextBytes(it) }
    val hash = hashOf(pin, salt, ITERATIONS)
    return Record(
      iterations = ITERATIONS,
      salt = Base64.encodeToString(salt, Base64.NO_WRAP),
      hash = Base64.encodeToString(hash, Base64.NO_WRAP),
      fails = 0,
      waitMs = 0,
      waitFrom = 0,
      boot = -1,
      monoFrom = 0
    )
  }

  // Equal bytes, compared in a time that doesn't depend on where they differ
  private fun same(a: ByteArray, b: ByteArray): Boolean {
    if (a.size != b.size) return false
    var diff = 0
    for (i in a.indices) diff = diff or (a[i].toInt() xor b[i].toInt())
    return diff == 0
  }

  // What is left of the record's wait, and the record as it now is. Within the start it began in,
  // by that start's clock; after a restart, by the wall clock (one set back counts from now), and
  // the wait moves onto the new start's clock so the wall clock never counts again
  private fun waitLeft(record: Record): Pair<Long, Record> {
    if (record.waitMs <= 0) return Pair(0L, record)
    val now = boot()
    if (now >= 0 && record.boot == now) {
      val elapsed = maxOf(0L, mono() - record.monoFrom)
      return Pair(maxOf(0L, record.waitMs - elapsed), record)
    }
    val elapsed = minOf(record.waitMs, maxOf(0L, wall() - record.waitFrom))
    val moved =
      record.copy(boot = now, monoFrom = mono() - elapsed, waitFrom = wall() - elapsed)
    write(moved)
    return Pair(maxOf(0L, record.waitMs - elapsed), moved)
  }

  private fun leftOf(record: Record, wait: Long) =
    if (wait > 0) 0 else if (record.fails < FREE) FREE - record.fails else 1

  private fun answer(ok: Boolean, waitMs: Long, left: Int): Map<String, Any> =
    mapOf("ok" to ok, "waitMs" to waitMs.toDouble(), "left" to left)

  private val broken: Map<String, Any> =
    mapOf("ok" to false, "waitMs" to 0.0, "left" to 0, "broken" to true)

  // The check itself: wrong first, written down, then the hash
  private fun check(pin: String): Pair<Map<String, Any>, Boolean> {
    val loaded = load()
    if (loaded is Loaded.Broken) return Pair(broken, false)
    if (loaded !is Loaded.Set) {
      return Pair(mapOf("ok" to false, "set" to false, "waitMs" to 0.0, "left" to 0), false)
    }
    if (loaded.record.fails >= MAX_FAILS) return Pair(broken, false)
    val (wait, record) = waitLeft(loaded.record)
    if (wait > 0) return Pair(answer(false, wait, 0), false)
    if (!isPin(pin)) return Pair(answer(false, 0, leftOf(record, 0)), false)
    val fails = record.fails + 1
    val next = waitFor(fails)
    val counted =
      record.copy(
        fails = fails,
        waitMs = next,
        waitFrom = if (next > 0) wall() else 0,
        boot = if (next > 0) boot() else -1,
        monoFrom = if (next > 0) mono() else 0
      )
    write(counted)
    val hash = hashOf(pin, Base64.decode(record.salt, Base64.NO_WRAP), record.iterations)
    if (same(hash, Base64.decode(record.hash, Base64.NO_WRAP))) {
      write(record.copy(fails = 0, waitMs = 0, waitFrom = 0, boot = -1, monoFrom = 0))
      return Pair(answer(true, 0, FREE), true)
    }
    return Pair(answer(false, next, leftOf(counted, next)), false)
  }

  // MARK: what JavaScript may ask

  @Synchronized
  fun status(): Map<String, Any> =
    when (val loaded = load()) {
      is Loaded.None -> mapOf("set" to false, "broken" to false, "waitMs" to 0.0, "left" to FREE)
      is Loaded.Broken -> mapOf("set" to true, "broken" to true, "waitMs" to 0.0, "left" to 0)
      is Loaded.Set -> {
        if (loaded.record.fails >= MAX_FAILS) {
          mapOf("set" to true, "broken" to true, "waitMs" to 0.0, "left" to 0)
        } else {
          val (wait, record) = waitLeft(loaded.record)
          mapOf(
            "set" to true,
            "broken" to false,
            "waitMs" to wait.toDouble(),
            "left" to leftOf(record, wait)
          )
        }
      }
    }

  // A new PIN, only where none is set (a damaged one is replaced only by forget)
  @Synchronized
  fun set(pin: String): Map<String, Any> {
    if (!isPin(pin)) return mapOf("ok" to false, "reason" to "invalid")
    if (load() !is Loaded.None) return mapOf("ok" to false, "reason" to "set")
    write(fresh(pin))
    return mapOf("ok" to true)
  }

  @Synchronized
  fun verify(pin: String): Map<String, Any> = check(pin).first

  @Synchronized
  fun change(current: String, next: String): Map<String, Any> {
    if (!isPin(next)) return mapOf("ok" to false, "reason" to "invalid", "waitMs" to 0.0, "left" to 0)
    val (result, ok) = check(current)
    if (!ok) return result
    write(fresh(next))
    return answer(true, 0, FREE)
  }

  @Synchronized
  fun remove(current: String): Map<String, Any> {
    val (result, ok) = check(current)
    if (!ok) return result
    file.delete()
    return answer(true, 0, FREE)
  }

  @Synchronized
  fun forget(): Boolean {
    file.delete()
    return true
  }
}
