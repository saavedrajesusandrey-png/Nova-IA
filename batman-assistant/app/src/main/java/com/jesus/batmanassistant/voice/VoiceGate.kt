package com.jesus.batmanassistant.voice

import android.content.Context
import com.jesus.batmanassistant.data.AppPrefs

/**
 * Puerta de voz: decide si el asistente se activa para **quién habla**.
 *
 * Reglas:
 *
 *  - **Identificación apagada** (el apagó «solo mi voz»): se acepta a
 *    cualquiera, como cuando la app no tenía esta función.
 *  - **Sin huella guardada**: con «solo mi voz» encendido **nadie** puede
 *    activarlo hasta que el dueño lo registre con el botón de Ajustes
 *    («Recordar mi voz»). Antes se anotaba a la primera voz que hablara
 *    y cualquier persona podía quedar como dueña.
 *  - **Con huella(s) guardada(s)**: se compara la voz de ahora con **cada**
 *    plantilla y se toma la mejor. Si la similitud baja de
 *    [VoicePrint.MIN_SIMILARITY] → **se ignora totalmente** (no vibra, no
 *    habla, no se activa) y se guarda el resultado para verlo en Ajustes.
 *    Si coincide mucho (≥ [VoicePrint.ADAPT_SIMILARITY]), esa plantilla se
 *    afina suavemente para seguir el propio cambio de voz.
 *  - **Huella ilegible** (dato viejo o dañado): **no se deja pasar a
 *    nadie** — no poder verificar no es ser el dueño; hay que volver a
 *    grabar con el botón.
 *
 * La comparación se hace sobre el **tramo corto en que se pronunció la
 * palabra clave** (y no sobre varios segundos de fondo): así nadie puede
 * "montarse" en la voz del dueño que habló un momento antes.
 *
 * Todo pasa en el propio teléfono: sin internet, sin modelos, sin envío de
 * audio a ningún lado.
 */
object VoiceGate {

    /** Cuadros de voz mínimos para juzgar (~0,3 s: «Oye Batman» alcanza). */
    private const val GATE_MIN_FRAMES = 20

    /** Marcador de diagnóstico: «solo mi voz» sin huella registrada. */
    private const val NO_PRINT_SIM = -3f

    /** Marcador de diagnóstico: la huella guardada no se puede leer. */
    private const val BROKEN_SIM = -4f

    /** Marcador de diagnóstico: hubo palabra clave pero sin voz clara. */
    private const val NO_VOICE_SIM = -2f

    /**
     * ¿Se puede activar el asistente con este tramo de voz?
     *
     * @param verifyPcm tramo corto con la palabra clave (PCM 16 bits mono
     *        a 16 kHz): con él se **juzga** quién habla.
     * @return `true` = sí (es el dueño); `false` = otra voz, o falta el
     *         registro: se descarta en silencio.
     */
    fun allowed(context: Context, verifyPcm: ByteArray): Boolean {
        val prefs = AppPrefs(context)

        // Identificación de voz apagada por el usuario.
        if (!prefs.voiceLock) return true

        val raw = prefs.voicePrint
        val templates = decodeAll(raw)

        // Dato guardado pero ilegible (versión vieja o dañada): no se
        // registra a cualquiera en su lugar — se niega hasta regrabar.
        if (raw.isNotEmpty() && templates.isEmpty()) {
            record(prefs, sim = BROKEN_SIM, ok = false)
            return false
        }

        // «Solo mi voz» encendido pero SIN huella: **nadie** la activa hasta
        // que el dueño grabe su voz con el botón de Ajustes. (Registrar a
        // la primera persona que hablara dejaba la puerta abierta a cualquiera.)
        if (templates.isEmpty()) {
            record(prefs, sim = NO_PRINT_SIM, ok = false)
            return false
        }

        // Si no se pudo leer la voz **no se deja pasar**.
        //
        // Se juzga en VENTANAS (completa y las últimas 2 s y 1,5 s): así la
        // palabra clave nunca queda fuera del tramo medido aunque el
        // reconocimiento avise tarde, y tu voz se compara donde suena más
        // clara. Cualquiera de las ventanas puede aceptar; una voz ajena
        // sale baja en TODAS (su audio está en las más cortas, que son las
        // que disparan el encendido), así que nadie se monta en la tuya.
        val windows = listOf(
            verifyPcm,
            tail(verifyPcm, 2_000),
            tail(verifyPcm, 1_500)
        )
        var best = Float.NEGATIVE_INFINITY
        var bestIndex = 0
        var bestFresh: FloatArray? = null
        for (window in windows) {
            val fresh = VoicePrint.extract(window, minFrames = GATE_MIN_FRAMES)
                ?: continue
            for (i in templates.indices) {
                val s = VoicePrint.similarity(templates[i], fresh)
                if (s > best) {
                    best = s
                    bestIndex = i
                    bestFresh = fresh
                }
            }
        }

        // Ni siquiera hubo voz clara en ninguna ventana.
        if (best == Float.NEGATIVE_INFINITY) {
            record(prefs, sim = NO_VOICE_SIM, ok = false)
            return false
        }

        record(prefs, sim = best, ok = best >= VoicePrint.MIN_SIMILARITY)
        if (best < VoicePrint.MIN_SIMILARITY) return false

        // Misma voz (muy parecida): se afina esa plantilla un poco.
        val adaptWith = bestFresh
        if (best >= VoicePrint.ADAPT_SIMILARITY && adaptWith != null) {
            templates[bestIndex] = VoicePrint.adapt(
                templates[bestIndex], adaptWith, weight = 0.15f
            )
            prefs.voicePrint = templates.joinToString("|") { VoicePrint.encode(it) }
        }
        return true
    }

    /** Últimos [ms] milisegundos de un tramo PCM 16 bits mono a 16 kHz. */
    private fun tail(pcm: ByteArray, ms: Int): ByteArray {
        val bytes = ms * 16_000 / 1000 * 2
        if (bytes >= pcm.size) return pcm
        return pcm.copyOfRange(pcm.size - bytes, pcm.size)
    }

    /** Guarda el resultado de la prueba para mostrarlo en Ajustes. */
    private fun record(prefs: AppPrefs, sim: Float, ok: Boolean) {
        // Un «sin voz» (la ventana ya no contiene la frase, porque pasó el
        // tiempo) no borra la prueba real reciente: si no, el último valor
        // visible sería un inútil «sin voz» en lugar de la similitud.
        val recent = System.currentTimeMillis() - prefs.lastGateAt < 8_000L
        if (sim == NO_VOICE_SIM && recent && prefs.lastGateSim >= 0f) return
        prefs.lastGateSim = sim
        prefs.lastGateOk = ok
        prefs.lastGateAt = System.currentTimeMillis()
    }

    /** Lee todas las plantillas separadas por «|» (formato nuevo y viejo). */
    private fun decodeAll(raw: String): MutableList<FloatArray> =
        raw.split("|").mapNotNull { part ->
            if (part.isBlank()) null else VoicePrint.decode(part)
        }.toMutableList()
}
