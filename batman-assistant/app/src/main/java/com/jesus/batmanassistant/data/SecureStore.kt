package com.jesus.batmanassistant.data

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.jesus.batmanassistant.BuildConfig

/**
 * Almacenamiento cifrado para datos sensibles (clave de Gemini).
 * Si por cualquier motivo el cifrado falla, cae a un SharedPreferences normal
 * para no romper la app (el dato sigue en el sandbox privado del paquete).
 */
class SecureStore(context: Context) {

    private val prefs: SharedPreferences = try {
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()

        EncryptedSharedPreferences.create(
            context,
            "batman_secure",
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    } catch (t: Throwable) {
        context.getSharedPreferences("batman_secure_fallback", Context.MODE_PRIVATE)
    }

    /** Guarda la clave de búsqueda/IA. */
    fun saveBrainKey(key: String) {
        try {
            prefs.edit().putString(KEY_BRAIN, key.trim()).apply()
        } catch (t: Throwable) {
            // Keyset corrupto o invalidado por el sistema: no debe romper
            // la pantalla ni perder la conversación en curso.
        }
    }

    /**
     * Devuelve la clave a usar: primero la que guardó el usuario en la app;
     * si está vacía, la inyectada en BuildConfig desde `local.properties`.
     */
    fun brainKey(): String {
        val stored = try {
            prefs.getString(KEY_BRAIN, null).orEmpty()
        } catch (t: Throwable) {
            // Preferencias cifradas ilegibles: se usa la clave de build.
            ""
        }
        return stored.ifBlank { BuildConfig.BRAIN_API_KEY }
    }

    fun hasBrainKey(): Boolean = brainKey().isNotBlank()

    private companion object {
        const val KEY_BRAIN = "brain_api_key"
    }
}
