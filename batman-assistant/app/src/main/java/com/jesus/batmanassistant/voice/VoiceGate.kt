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

    /** Cuadros de voz mínimos para juzgar (~0,24 s: «Oye Batman» alcanza). */
    private const val GATE_MIN_FRAMES = 15

    /** Marcador de diagnóstico: «solo mi voz» sin huella registrada. */
    private const val NO_PRINT_SIM = -3f

    /** Marcador de diagnóstico: la huella guardada no se puede leer. */
    private const val BROKEN_SIM = -4f

    /** Marcador de diagnóstico: hubo palabra clave pero sin voz clara. */
    private const val NO_VOICE_SIM = -2f

    /**
     * Umbral anti «montaje»: si las ventanas cortas (con la frase reciente)
     * quedan por debajo de este valor mientras la completa pasa, la voz que
     * acaba de hablar NO es la que se registró (se montó en la anterior).
     */
    private const val AMBUSH_SIM = 0.80f

    /**
     * Piso de similitud global: si ni la desviación ni la media juntas
     * llegan a este valor, la voz no es la registrada aunque el timbre
     * se le parezca (evita aceptar por el timbre solo).
     */
    private const val FULL_SIM_FLOOR = 0.75f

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
        // clara.
        //
        // Regla de aceptación:
        //  - Gana la MEJOR ventana (completa o corta): así la frase reciente
        //    manda cuando está nítida y nada se pierde si el reconocimiento
        //    avisa tarde.
        //  - Única excepción anti «montaje» (más abajo): si las cortas tienen
        //    voz pero salen claramente ajenas y solo la completa pasa, se
        //    rechaza: nadie se monta en tu voz de hace un momento.
        val windows = listOf(
            verifyPcm,
            tail(verifyPcm, 2_000),
            tail(verifyPcm, 1_500)
        )
        var fullBest = Float.NEGATIVE_INFINITY
        var shortBest = Float.NEGATIVE_INFINITY
        var shortHasVoice = false
        var decision = Float.NEGATIVE_INFINITY
        var decisionIndex = 0
        var decisionFresh: FloatArray? = null

        for ((index, window) in windows.withIndex()) {
            val fresh = VoicePrint.extract(window, minFrames = GATE_MIN_FRAMES)
                ?: continue
            var windowBest = Float.NEGATIVE_INFINITY
            var windowIndex = 0
            for (i in templates.indices) {
                val s = score(templates[i], fresh)
                if (s > windowBest) {
                    windowBest = s
                    windowIndex = i
                }
            }
            if (index == 0) {
                if (windowBest > fullBest) {
                    fullBest = windowBest
                    if (windowBest > decision) {
                        decision = windowBest
                        decisionIndex = windowIndex
                        decisionFresh = fresh
                    }
                }
            } else {
                shortHasVoice = true
                if (windowBest > shortBest) {
                    shortBest = windowBest
                    decision = windowBest
                    decisionIndex = windowIndex
                    decisionFresh = fresh
                }
            }
        }

        // Ni siquiera hubo voz clara en ninguna ventana.
        if (fullBest == Float.NEGATIVE_INFINITY && shortBest == Float.NEGATIVE_INFINITY) {
            record(prefs, sim = NO_VOICE_SIM, ok = false)
            return false
        }

        // Decisión: gana la MEJOR ventana (así una ventana corta con la
        // frase nítida puede aceptar aunque la completa salga más diluida).
        //
        // Única excepción anti «montaje»: si las ventanas cortas SÍ tienen
        // voz pero quedan claramente por debajo (< AMBUSH_SIM) mientras que
        // la completa pasa, alguien habló en las últimas 1,5 s con otra voz
        // y se montó en la tuya de hace un momento → se rechaza.
        val best = maxOf(fullBest, shortBest)
        val ambushed = shortHasVoice && shortBest < AMBUSH_SIM && fullBest >= VoicePrint.MIN_SIMILARITY
        val ok = best >= VoicePrint.MIN_SIMILARITY && !ambushed
        record(prefs, sim = if (ambushed) shortBest else best, ok = ok)
        if (!ok) return false

        // Misma voz (muy parecida): se afina esa plantilla un poco.
        val adaptWith = decisionFresh
        if (decision >= VoicePrint.ADAPT_SIMILARITY && adaptWith != null) {
            templates[decisionIndex] = VoicePrint.adapt(
                templates[decisionIndex], adaptWith, weight = 0.15f
            )
            prefs.voicePrint = templates.joinToString("|") { VoicePrint.encode(it) }
        }
        return true
    }

    /**
     * Similitud con la que se decide: manda el **timbre** (los primeros 13
     * coeficientes, la media) y la desviación solo aporta como piso.
     *
     * Antes se promediaba media + desviación en un solo vector: como la
     * desviación entre frases distintas es baja, el dueño necesitaba
     * ~0.95 de timbre para llegar al 0.90 global y quedaba en el borde
     * (falsos negativos intermitentes). Con esto el umbral 0.90 se mide
     * sobre lo que realmente identifica la voz.
     */
    private fun score(template: FloatArray, fresh: FloatArray): Float {
        val mean = VoicePrint.similarity(
            template.copyOfRange(0, VoicePrint.COEFS),
            fresh.copyOfRange(0, VoicePrint.COEFS)
        )
        val full = VoicePrint.similarity(template, fresh)
        // Piso: si TODO lo demás (incluida la desviación) no alcanza ni al
        // 75 %, no se acepta aunque el timbre parezca parecido.
        if (full < FULL_SIM_FLOOR) return minOf(mean, full)
        return mean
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
