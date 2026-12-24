package com.jesus.batmanassistant.voice

import android.content.Context
import com.jesus.batmanassistant.data.AppPrefs

/**
 * Puerta de voz: decide si el asistente se activa para **quién habla**.
 *
 * Reglas:
 *
 *  - **Sin huella guardada** (primer uso o «Volver a registrar mi voz»):
 *    la primera voz que diga «Oye Batman» queda registrada como **dueña**
 *    (la del que manipula el teléfono).
 *  - **Con huella guardada**: se compara la voz de ahora con la registrada.
 *    Si la similitud baja de [VoicePrint.MIN_SIMILARITY] → **se ignora
 *    totalmente** (no vibra, no habla, no se activa). Si coincide, la
 *    huella se actualiza suavemente para seguir el propio cambio de voz.
 *
 * Todo pasa en el propio teléfono: sin internet, sin modelos, sin envío de
 * audio a ningún lado.
 */
object VoiceGate {

    /**
     * ¿Se puede activar el asistente con este tramo de voz?
     *
     * @param pcm audio crudo (PCM 16 bits mono a 16 kHz) de la ventana
     *        corta en la que se pronunció la palabra clave.
     * @return `true` = sí (es el dueño, o hay que registrarlo); `false` =
     *         otra voz: se descarta en silencio.
     */
    fun allowed(context: Context, pcm: ByteArray): Boolean {
        val prefs = AppPrefs(context)

        // Identificación de voz apagada por el usuario.
        if (!prefs.voiceLock) return true

        val fresh = VoicePrint.extract(pcm) ?: return true   // sin voz clara no se juzga
        val storedText = prefs.voicePrint
        val stored = VoicePrint.decode(storedText)

        // Primer uso: se registra a quien esté hablando (el dueño).
        if (stored == null) {
            prefs.voicePrint = VoicePrint.encode(fresh)
            return true
        }

        val similarity = VoicePrint.similarity(stored, fresh)
        if (similarity < VoicePrint.MIN_SIMILARITY) return false

        // Misma voz: se aprende un poco más de cada lectura.
        prefs.voicePrint = VoicePrint.encode(
            VoicePrint.adapt(stored, fresh, weight = 0.2f)
        )
        return true
    }
}
