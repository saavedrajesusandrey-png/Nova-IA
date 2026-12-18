package com.jesus.batmanassistant.voice

import android.content.Context
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import com.jesus.batmanassistant.data.AppPrefs
import java.util.Locale

/**
 * Síntesis de voz (TTS) en español, tono grave y elegante.
 *
 * Contrato clave del flujo: cuando [speak] termina de decir algo, invoca
 * `onDone` SIEMPRE (aunque falle el motor de voz) para que la cadena
 * saludo -> micrófono -> orden -> respuesta nunca se quede colgada.
 *
 * Para conectar ElevenLabs / OpenAI TTS por HTTP, implementá una interfaz
 * `VoicePort` con `speak(text, onDone)` y reemplazá esta clase; el resto de
 * la app no cambia.
 */
class VoiceEngine(
    context: Context,
    brainKey: () -> String = { "" }
) {

    /** pitch grave (0.85) y ritmo pausado (0.98) según el tono pedido. */
    var pitch: Float = 0.85f
    var speechRate: Float = 0.98f

    /** true mientras el asistente está hablando (para animar el círculo). */
    var onSpeakingChanged: ((Boolean) -> Unit)? = null

    private val prefs = AppPrefs(context)
    private val natural = NaturalVoice(context, brainKey)

    private val main = Handler(Looper.getMainLooper())
    private var tts: TextToSpeech? = null
    private var ready = false
    private var unavailable = false
    private var pendingText: String? = null
    private var pendingDone: (() -> Unit)? = null
    private val doneCallbacks = HashMap<String, () -> Unit>()

    init {
        tts = TextToSpeech(context) { status ->
            if (status == TextToSpeech.SUCCESS) {
                val engine = tts ?: return@TextToSpeech

                var lang = engine.setLanguage(Locale("es", "CO"))
                if (lang == TextToSpeech.LANG_MISSING_DATA || lang == TextToSpeech.LANG_NOT_SUPPORTED) {
                    lang = engine.setLanguage(Locale("es", "ES"))
                    if (lang == TextToSpeech.LANG_MISSING_DATA || lang == TextToSpeech.LANG_NOT_SUPPORTED) {
                        engine.setLanguage(Locale("es"))
                    }
                }

                engine.setPitch(pitch)
                engine.setSpeechRate(speechRate)
                engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                    override fun onStart(utteranceId: String?) {
                        main.post { onSpeakingChanged?.invoke(true) }
                    }

                    override fun onDone(utteranceId: String?) {
                        main.post {
                            onSpeakingChanged?.invoke(false)
                            utteranceId?.let { doneCallbacks.remove(it)?.invoke() }
                        }
                    }

                    @Deprecated("Se mantiene por compatibilidad con motores antiguos")
                    override fun onError(utteranceId: String?) = finish(utteranceId)

                    override fun onError(utteranceId: String?, errorCode: Int) = finish(utteranceId)

                    private fun finish(id: String?) {
                        main.post {
                            onSpeakingChanged?.invoke(false)
                            id?.let { doneCallbacks.remove(it)?.invoke() }
                        }
                    }
                })

                ready = true
                flushPending()
            } else {
                // Sin TTS instalado o datos de idioma faltantes: seguimos sin bloquear.
                unavailable = true
                flushPending()
            }
        }
    }

    /** Habla [text] con la mejor voz disponible (humana por nube o del sistema). */
    fun speak(text: String, onDone: (() -> Unit)? = null) {
        if (prefs.humanVoice) {
            natural.play(
                text = text,
                onSpeaking = { speaking -> onSpeakingChanged?.invoke(speaking) },
                onDone = { onDone?.invoke() },
                onFallback = { systemSpeak(text, onDone) }
            )
        } else {
            systemSpeak(text, onDone)
        }
    }

    /** Voz del sistema (TTS local): respaldo cuando no hay internet/clave. */
    private fun systemSpeak(text: String, onDone: (() -> Unit)? = null) {
        if (unavailable) {
            // Simulamos la duración para respetar el encadenamiento del flujo.
            main.postDelayed({ onDone?.invoke() }, 700L)
            return
        }
        if (!ready) {
            pendingText = text
            pendingDone = onDone
            return
        }
        val id = "utt-${System.nanoTime()}"
        if (onDone != null) doneCallbacks[id] = onDone
        val result = tts?.speak(text, TextToSpeech.QUEUE_FLUSH, Bundle(), id)
            ?: TextToSpeech.ERROR
        // Si el motor rechazó la frase, liberamos el callback para no encadenar nada
        if (result != TextToSpeech.SUCCESS) {
            doneCallbacks.remove(id)?.invoke()
        }
    }

    fun isSpeaking(): Boolean = tts?.isSpeaking == true

    fun shutdown() {
        natural.release()
        try {
            tts?.stop()
            tts?.shutdown()
        } catch (_: Throwable) {
        }
        tts = null
        ready = false
    }

    private fun flushPending() {
        val text = pendingText ?: return
        val done = pendingDone
        pendingText = null
        pendingDone = null
        speak(text, done)
    }
}
