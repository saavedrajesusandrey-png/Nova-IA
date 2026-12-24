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
    private var language: String = LANG_CHAIN[0]
    private var langIndex = 0
    private var retries = 0

    /** Reintentos en cola: un solo Handler y se cancelan con `destroy()`. */
    private val handler = android.os.Handler(android.os.Looper.getMainLooper())
    private var pendingRetry: Runnable? = null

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
        retries = 0
        langIndex = 0
        language = LANG_CHAIN[0]

        if (!SpeechRecognizer.isRecognitionAvailable(context)) {
            onError("Este teléfono no tiene reconocimiento de voz.")
            return
        }

        val r = SpeechRecognizer.createSpeechRecognizer(context)
        recognizer = r
        r.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) = Unit

            override fun onResults(results: Bundle?) {
                val candidates = results
                    ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    .orEmpty()
                // Se toma la mejor frase no vacía entre los candidatos.
                val text = candidates.firstOrNull { it.trim().isNotEmpty() }?.trim().orEmpty()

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

                if (languageNotSupported && langIndex < LANG_CHAIN.lastIndex) {
                    langIndex++
                    language = LANG_CHAIN[langIndex]
                    startListening(onResult, onError, onRms, onSilent)
                    return
                }

                // Error transitorio (micrófono ocupado, red o servidor):
                // se reintenta solito (sin hablar) en vez de molestar.
                val transient =
                    error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY ||
                        error == SpeechRecognizer.ERROR_AUDIO ||
                        error == SpeechRecognizer.ERROR_NETWORK ||
                        error == SpeechRecognizer.ERROR_SERVER ||
                        error == SpeechRecognizer.ERROR_CLIENT
                if (transient && retries < 3 && recognizer === r) {
                    retries++
                    scheduleRetry(250) {
                        if (recognizer === r) startListening(onResult, onError, onRms, onSilent)
                    }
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

                // Error desconocido: se reintenta una vez en silencio antes
                // de avisar (muchos códigos raros son transitorios).
                if (retries < 1 && recognizer === r &&
                    error != SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS
                ) {
                    retries++
                    scheduleRetry(400) {
                        if (recognizer === r) startListening(onResult, onError, onRms, onSilent)
                    }
                    return
                }
                onError(friendlyError(error))
            }
        })

        startListening(onResult, onError, onRms, onSilent)
    }

    /** Libera el reconocedor (obligatorio antes de hablar por TTS). */
    fun destroy() {
        cancelRetry()
        try {
            recognizer?.cancel()
            recognizer?.destroy()
        } catch (_: Throwable) {
        }
        recognizer = null
    }

    /** Deja un reintento en cola (uno solo a la vez; se limpia en `destroy`). */
    private fun scheduleRetry(delayMs: Long, block: () -> Unit) {
        cancelRetry()
        val task = Runnable {
            pendingRetry = null
            block()
        }
        pendingRetry = task
        handler.postDelayed(task, delayMs)
    }

    private fun cancelRetry() {
        pendingRetry?.let { handler.removeCallbacks(it) }
        pendingRetry = null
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
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
            // Resultados parciales: el motor corta solo en cuanto dejás de
            // hablar, así responde antes y no te corta a mitad de frase.
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, context.packageName)

            // Estilo Siri: el micrófono sigue abierto hasta 15 s por si el
            // usuario habla tarde; la pausa tras hablar corta antes (4 s) y
            // se acepta una frase corta desde 1 s para responder más rápido.
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 1_000L)
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 4_000L)
            putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1_500L)
        }
        try {
            recognizer?.startListening(intent)
        } catch (t: Throwable) {
            onError("No pude abrir el micrófono.")
        }
    }

    private fun friendlyError(code: Int): String = when (code) {
        SpeechRecognizer.ERROR_NO_MATCH -> NO_HEARD
        SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> NO_HEARD
        SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ->
            "Falta el permiso de micrófono en la configuración."
        SpeechRecognizer.ERROR_AUDIO -> "No pude usar el micrófono."
        SpeechRecognizer.ERROR_RECOGNIZER_BUSY ->
            "El reconocedor está ocupado. Repita, por favor."
        SpeechRecognizer.ERROR_SERVER -> "El servicio de voz no respondió. Repita, por favor."
        else -> "No lo escuché bien. Repita, por favor."
    }

    private companion object {
        /** Dialectos en orden de preferencia (con reintento automático). */
        val LANG_CHAIN = listOf("es-CO", "es-419", "es-ES")
        const val NO_HEARD = "No lo escuché. Repita, por favor."
    }
}
