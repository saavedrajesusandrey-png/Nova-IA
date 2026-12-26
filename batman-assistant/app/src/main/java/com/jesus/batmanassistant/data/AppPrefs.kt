package com.jesus.batmanassistant.data

import android.content.Context

/** Preferencias simples de la app (no sensibles). */
class AppPrefs(context: Context) {

    private val prefs = context.getSharedPreferences("batman_prefs", Context.MODE_PRIVATE)

    /**
     * Voz humana por internet: la **voz única de Batman** (Gemini) cuando
     * hay clave; sin clave o sin red se usa la voz del sistema (siempre la
     * misma, para que el tono no cambie a mitad de conversación).
     */
    var humanVoice: Boolean
        get() = prefs.getBoolean(KEY_HUMAN_VOICE, true)
        set(value) {
            prefs.edit().putBoolean(KEY_HUMAN_VOICE, value).apply()
        }

    /**
     * Modo discreto: el círculo **no se ve en segundo plano** y solo aparece
     * cuando el asistente se activa («Oye Batman» o un toque).
     */
    var stealthCircle: Boolean
        get() = prefs.getBoolean(KEY_STEALTH_CIRCLE, true)
        set(value) {
            prefs.edit().putBoolean(KEY_STEALTH_CIRCLE, value).apply()
        }

    /**
     * Último estado pedido por el usuario: permite que el servicio vuelva a
     * encender solo al prender el celular o tras actualizar la app.
     */
    var serviceEnabled: Boolean
        get() = prefs.getBoolean(KEY_SERVICE_ENABLED, false)
        set(value) {
            prefs.edit().putBoolean(KEY_SERVICE_ENABLED, value).apply()
        }

    /**
     * Nombre del usuario: así el asistente se dirige a él («Buenos días,
     * Jesús») en vez de decir «señor». Vacío = sin nombre.
     */
    var userName: String
        get() = prefs.getString(KEY_USER_NAME, "") ?: ""
        set(value) {
            prefs.edit().putString(KEY_USER_NAME, value.trim()).apply()
        }

    /**
     * Confirmar las acciones en voz alta. **Apagado (por defecto)**: las
     * órdenes (abrir apps, linterna, mensajes…) se ejecutan **sin hablar**,
     * solo con una vibración corta. Los saludos, la hora y las preguntas
     * sí se contestan en voz alta igual.
     */
    var confirmActions: Boolean
        get() = prefs.getBoolean(KEY_CONFIRM_ACTIONS, false)
        set(value) {
            prefs.edit().putBoolean(KEY_CONFIRM_ACTIONS, value).apply()
        }

    /**
     * Escucha mientras el asistente habla (interrupción tipo Siri): si el
     * usuario da una orden justo después de «Oye Batman» —incluso mientras
     * aún saluda— se escucha de inmediato y se corta lo que se esté diciendo.
     */
    var bargeIn: Boolean
        get() = prefs.getBoolean(KEY_BARGE_IN, true)
        set(value) {
            prefs.edit().putBoolean(KEY_BARGE_IN, value).apply()
        }

    /**
     * Momento de la última consulta de actualización: el servicio la repite
     * como máximo una vez por día (no gastar datos ni batería de más).
     */
    var lastUpdateCheck: Long
        get() = prefs.getLong(KEY_LAST_UPDATE_CHECK, 0L)
        set(value) {
            prefs.edit().putLong(KEY_LAST_UPDATE_CHECK, value).apply()
        }

    /**
     * Identificación de voz («solo mi voz»): con este ajuste activado, la
     * palabra clave «Oye Batman» **solo responde a la voz registrada** y
     * cualquier otra persona no puede usar el asistente.
     */
    var voiceLock: Boolean
        get() = prefs.getBoolean(KEY_VOICE_LOCK, true)
        set(value) {
            prefs.edit().putBoolean(KEY_VOICE_LOCK, value).apply()
        }

    /**
     * Huella de voz registrada (base64 de [com.jesus.batmanassistant.voice.VoicePrint]).
     * Vacío = todavía no registró ninguna voz.
     */
    var voicePrint: String
        get() = prefs.getString(KEY_VOICE_PRINT, "") ?: ""
        set(value) {
            prefs.edit().putString(KEY_VOICE_PRINT, value).apply()
        }

    /** Borra la huella: la próxima orden vuelve a registrar una voz. */
    fun clearVoicePrint() {
        prefs.edit().remove(KEY_VOICE_PRINT).apply()
    }

    /**
     * Diagnóstico de la última prueba de voz (para Ajustes): similitud
     * medida al decir «Oye Batman», si se aceptó y cuándo pasó. -1 = nunca.
     */
    var lastGateSim: Float
        get() = prefs.getFloat(KEY_GATE_SIM, -1f)
        set(value) {
            prefs.edit().putFloat(KEY_GATE_SIM, value).apply()
        }

    var lastGateOk: Boolean
        get() = prefs.getBoolean(KEY_GATE_OK, false)
        set(value) {
            prefs.edit().putBoolean(KEY_GATE_OK, value).apply()
        }

    var lastGateAt: Long
        get() = prefs.getLong(KEY_GATE_AT, 0L)
        set(value) {
            prefs.edit().putLong(KEY_GATE_AT, value).apply()
        }

    /**
     * `updated_at` de la actualización que el usuario descartó («Después»):
     * así la tarjeta **no vuelve a aparecer** por la misma versión, pero sí
     * aparece en cuanto se publique una más nueva.
     */
    var updateDismissedTag: String
        get() = prefs.getString(KEY_UPDATE_DISMISSED, "") ?: ""
        set(value) {
            prefs.edit().putString(KEY_UPDATE_DISMISSED, value).apply()
        }

    private companion object {
        const val KEY_HUMAN_VOICE = "human_voice"
        const val KEY_STEALTH_CIRCLE = "stealth_circle"
        const val KEY_SERVICE_ENABLED = "service_enabled"
        const val KEY_USER_NAME = "user_name"
        const val KEY_LAST_UPDATE_CHECK = "last_update_check"
        const val KEY_CONFIRM_ACTIONS = "confirm_actions"
        const val KEY_BARGE_IN = "barge_in"
        const val KEY_VOICE_LOCK = "voice_lock"
        const val KEY_VOICE_PRINT = "voice_print"
        const val KEY_GATE_SIM = "gate_last_sim"
        const val KEY_GATE_OK = "gate_last_ok"
        const val KEY_GATE_AT = "gate_last_at"
        const val KEY_UPDATE_DISMISSED = "update_dismissed_tag"
    }
}
