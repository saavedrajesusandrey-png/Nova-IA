package com.jesus.batmanassistant.data

import android.content.Context

/** Preferencias simples de la app (no sensibles). */
class AppPrefs(context: Context) {

    private val prefs = context.getSharedPreferences("batman_prefs", Context.MODE_PRIVATE)

    /**
     * Voz humana por internet: Gemini TTS si hay clave → Google Translate
     * (gratis) → voz del sistema como último respaldo.
     */
    var humanVoice: Boolean
        get() = prefs.getBoolean(KEY_HUMAN_VOICE, true)
        set(value) {
            prefs.edit().putBoolean(KEY_HUMAN_VOICE, value).apply()
        }

    private companion object {
        const val KEY_HUMAN_VOICE = "human_voice"
    }
}
