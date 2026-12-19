// What the worker asks main to seal on a computer (capy-worker's seal.js: a secure room's
// room.json, a linked device's device-identity.json; 0.0.3: the 24 words, words.js), sealed here instead: AES-256-GCM under a key
// the Android Keystore makes and keeps (it never leaves it: hardware-backed where the phone has
// it), the Keystore's own random 12-byte IV before the text sealed and its tag. A file sealed here
// opens only on this phone, with this install of Capy: an uninstall takes the key with it.
// The documented AndroidKeyStore provider (KeyGenParameterSpec, Cipher "AES/GCM/NoPadding").
package dev.ciranda.capy.lock

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

object CapySeal {
  private const val STORE = "AndroidKeyStore"
  private const val TRANSFORM = "AES/GCM/NoPadding"
  private const val IV = 12

  // The Keystore key by its alias, made the first time
  @Synchronized
  fun key(alias: String): SecretKey {
    val store = KeyStore.getInstance(STORE).apply { load(null) }
    (store.getKey(alias, null) as? SecretKey)?.let { return it }
    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE)
    generator.init(
      KeyGenParameterSpec.Builder(
        alias,
        KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
      )
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .build()
    )
    return generator.generateKey()
  }

  fun encrypt(alias: String, plain: ByteArray): ByteArray {
    val cipher = Cipher.getInstance(TRANSFORM)
    cipher.init(Cipher.ENCRYPT_MODE, key(alias))
    val iv = cipher.iv
    val sealed = cipher.doFinal(plain)
    return iv + sealed
  }

  fun decrypt(alias: String, data: ByteArray): ByteArray {
    require(data.size > IV + 16) { "too short" }
    val cipher = Cipher.getInstance(TRANSFORM)
    cipher.init(Cipher.DECRYPT_MODE, key(alias), GCMParameterSpec(128, data, 0, IV))
    return cipher.doFinal(data, IV, data.size - IV)
  }

  private const val SEAL = "capy-seal"

  fun seal(text: String): String? =
    try {
      Base64.encodeToString(encrypt(SEAL, text.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
    } catch (_: Exception) {
      null
    }

  fun open(sealed: String): String? =
    try {
      String(decrypt(SEAL, Base64.decode(sealed, Base64.NO_WRAP)), Charsets.UTF_8)
    } catch (_: Exception) {
      null
    }
}
