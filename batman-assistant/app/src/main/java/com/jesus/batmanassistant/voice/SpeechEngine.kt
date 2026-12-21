package com.jesus.batmanassistant.voice

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer

/**
 * Transcripción de la orden hablada con el `SpeechRecognizer` nativo en
 * español (`es-CO`, con reintento automático en `es-ES` si el dispositivo
 * no soporta el dialecto colombiano).
 *
 * Expone también el nivel de voz (RMS) para que el círculo flotante
 * reaccione al volumen de quien habla.
 */
class SpeechEngine(private val context: Context) {

    private var recognizer: SpeechRecognizer? = null
    private var language: String = LANG_CO
    private var languageFallbackDone = false

    /**
     * Empieza a escuchar una orden.
     *
     * @param onResult texto reconocido (nunca vacío)
     * @param onError  mensaje en español listo para leerse en voz alta
     * @param onRms    nivel 0..1 de la voz para la animación del círculo
     * @param onSilent el usuario no habló (silencio agotado o sin coincidencia):
     *                 el llamador decide si reintenta sin hablar, como Siri
     */
    fun listen(
        onResult: (String) -> Unit,
        onError: (String) -> Unit,
        onRms: ((Float) -> Unit)? = null,
        onSilent: (() -> Unit)? = null
    ) {
        destroy()

        if (!SpeechRecognizer.isRecognitionAvailable(context)) {
            onError("Este teléfono no tiene reconocimiento de voz, señor.")
            return
        }

        val r = SpeechRecognizer.createSpeechRecognizer(context)
        recognizer = r
        r.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) = Unit

            override fun onResults(results: Bundle?) {
                val text = results
                    ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    ?.firstOrNull()
                    ?.trim()
                    .orEmpty()

                if (text.isEmpty()) {
                    if (onSilent != null) onSilent() else onError(NO_HEARD)
                } else onResult(text)
            }

            override fun onPartialResults(partialResults: Bundle?) = Unit
            override fun onBeginningOfSpeech() = Unit
            override fun onEndOfSpeech() = Unit
            override fun onBufferReceived(buffer: ByteArray?) = Unit
            override fun onEvent(eventType: Int, params: Bundle?) = Unit

            override fun onRmsChanged(rmsdB: Float) {
                // rmsdB suele venir entre -2 y 10 → lo normalizamos a 0..1
                onRms?.invoke(((rmsdB + 2f) / 12f).coerceIn(0f, 1f))
            }

            override fun onError(error: Int) {
                val languageNotSupported =
                    error == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED ||
                        error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE

                if (languageNotSupported && !languageFallbackDone) {
                    languageFallbackDone = true
                    language = LANG_ES
                    startListening(onResult, onError, onRms, onSilent)   // reintento en español de España
                    return
                }

                // Silencio (tipo Siri): no se habla ningún error, solo se
                // avisa al llamador para que vuelva a escuchar.
                if (onSilent != null &&
                    (error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT ||
                        error == SpeechRecognizer.ERROR_NO_MATCH)
                ) {
                    onSilent()
                    return
                }
                onError(friendlyError(error))
            }
        })

        startListening(onResult, onError, onRms, onSilent)
    }

    /** Libera el reconocedor (obligatorio antes de hablar por TTS). */
    fun destroy() {
        try {
            recognizer?.cancel()
            recognizer?.destroy()
        } catch (_: Throwable) {
        }
        recognizer = null
    }

    private fun startListening(
        onResult: (String) -> Unit,
        onError: (String) -> Unit,
        onRms: ((Float) -> Unit)?,
        onSilent: (() -> Unit)? = null
    ) {
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, language)
            putExtra(RecognizerIntent.EXTRA_ONLY_RETURN_LANGUAGE_PREFERENCE, false)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
            putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, context.packageName)

            // Estilo Siri: tiempos ágiles. El micrófono sigue abierto hasta
            // 15 s por si el usuario habla tarde, pero el silencio tras hablar
            // se corta antes (5 s / 3 s) para responder sin demora.
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 2_000L)
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 5_000L)
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 3_000L)
        }
        try {
            recognizer?.startListening(intent)
        } catch (t: Throwable) {
            onError("No pude abrir el micrófono, señor.")
        }
    }

    private fun friendlyError(code: Int): String = when (code) {
        SpeechRecognizer.ERROR_NO_MATCH -> NO_HEARD
        SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> NO_HEARD
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ->
            "Falta el permiso de micrófono en la configuración."
        SpeechRecognizer.ERROR_AUDIO -> "No pude usar el micrófono, señor."
        SpeechRecognizer.ERROR_RECOGNIZER_BUSY ->
            "El reconocedor está ocupado. Repita, por favor."
        SpeechRecognizer.ERROR_SERVER -> "El servicio de voz no respondió. Repita, por favor."
        else -> "No lo escuché bien, señor. Repita, por favor."
    }

    private companion object {
        const val LANG_CO = "es-CO"
        const val LANG_ES = "es-ES"
        const val NO_HEARD = "No lo escuché, señor. Repita, por favor."
    }
}
