package io.github.ql1sty.guildboard

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * The one value the phone keeps (the key and the token of its pairing), as get, set and clear (contract C7).
 * It lies in the app's preferences sealed with AES-256-GCM under a key that the Android Keystore holds and never
 * gives out. A value that cannot be opened reads as none. Nothing here is ever logged, and a failure is told to the
 * page without the exception behind it.
 */
@CapacitorPlugin(name = "Keep")
class KeepPlugin : Plugin() {

    @PluginMethod
    fun get(call: PluginCall) {
        val value = read()
        // A null put into a JSObject drops the name; the page is promised {value: null}.
        call.resolve(JSObject().put("value", value ?: JSONObject.NULL))
    }

    @PluginMethod
    fun set(call: PluginCall) {
        val value = call.getString("value")
        if (value == null) {
            call.reject("No value to keep.")
            return
        }
        // A key that the phone has spoilt is made anew once.
        val kept = runCatching { write(value) }.recoverCatching {
            forget()
            write(value)
        }
        if (kept.getOrDefault(false)) call.resolve() else call.reject("The phone could not keep the value.")
    }

    @PluginMethod
    fun clear(call: PluginCall) {
        if (runCatching { forget() }.getOrDefault(false)) call.resolve() else call.reject("The phone could not clear the value.")
    }

    private fun preferences() = context.getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)

    private fun keystore(): KeyStore = KeyStore.getInstance(KEYSTORE).apply { load(null) }

    private fun key(): SecretKey? = keystore().getKey(ALIAS, null) as SecretKey?

    private fun makeKey(): SecretKey {
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
        val purposes = KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        generator.init(
            KeyGenParameterSpec.Builder(ALIAS, purposes)
                .setKeySize(256)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build(),
        )
        return generator.generateKey()
    }

    /** The IV, which the Keystore chooses, then the ciphertext with its tag. */
    private fun write(value: String): Boolean {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key() ?: makeKey())
        val sealed = cipher.doFinal(value.toByteArray(Charsets.UTF_8))
        return preferences().edit().putString(NAME, encode(cipher.iv) + SEPARATOR + encode(sealed)).commit()
    }

    private fun read(): String? = runCatching {
        val (iv, sealed) = preferences().getString(NAME, null)!!.split(SEPARATOR)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, key()!!, GCMParameterSpec(TAG_BITS, decode(iv)))
        String(cipher.doFinal(decode(sealed)), Charsets.UTF_8)
    }.getOrNull()

    private fun forget(): Boolean {
        val removed = preferences().edit().remove(NAME).commit()
        keystore().deleteEntry(ALIAS)
        return removed
    }

    private fun encode(bytes: ByteArray) = Base64.encodeToString(bytes, Base64.NO_WRAP)

    private fun decode(text: String) = Base64.decode(text, Base64.NO_WRAP)

    private companion object {
        const val KEYSTORE = "AndroidKeyStore"
        const val ALIAS = "guildboard.keep"
        const val PREFERENCES = "keep"
        const val NAME = "value"
        const val SEPARATOR = ":"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val TAG_BITS = 128
    }
}
