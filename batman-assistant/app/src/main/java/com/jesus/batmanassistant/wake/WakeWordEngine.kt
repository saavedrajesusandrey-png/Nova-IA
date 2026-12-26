package com.jesus.batmanassistant.wake

import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer

/**
 * Interfaz limpia de detección de la palabra clave.
 *
 * Implementación incluida: [SpeechWakeWordEngine] (fallback que funciona sin
 * API key ni SDK extra). Para pasar a detección 100% offline y con menos
 * batería, implementá esta misma interfaz con Picovoice Porcupine:
 *
 * ```kotlin
 * class PorcupineWakeEngine(context: Context) : WakeWordEngine {
 *     // 1. Cargá el modelo "batman_es.ppn" desde assets con Porcupine.Builder(...)
 *     // 2. En start(): creá un porcupine + un AudioStream y procesá cada frame;
 *     //    cuando porcupine.process(...) == keywordIndex -> onWake()
 *     // 3. En stop(): cerrá el stream y liberá porcupine.close()
 * }
 * ```
 *
 * La app solo conoce la interfaz, así que el cambio es de una línea en
 * [com.jesus.batmanassistant.service.BatmanOverlayService].
 */
interface WakeWordEngine {

    /** true si está escuchando activamente. */
    val isRunning: Boolean

    /** Arranca la escucha de la palabra clave. [onWake] se invoca al oírla. */
    fun start(onWake: () -> Unit)

    /** Detiene la escucha y libera el micrófono. */
    fun stop()
}

/**
 * Fallback con el reconocedor nativo: escucha en ciclo, reinicia solo y
 * dispara cuando la transcripción contiene la palabra clave ("batman").
 * Funciona sin API key; ideal para pruebas y como plan B.
 */
class SpeechWakeWordEngine(
    private val context: Context,
    private val keyword: String = "batman",
    private val language: String = "es-CO"
) : WakeWordEngine {

    override var isRunning: Boolean = false
        private set

    private var recognizer: SpeechRecognizer? = null
    private var currentLanguage = language
    private var languageFallbackDone = false

    /** Reinicios en cola: un solo Handler, cancelado al parar. */
    private val handler = android.os.Handler(android.os.Looper.getMainLooper())
    private var pendingRestart: Runnable? = null

    override fun start(onWake: () -> Unit) {
        if (isRunning) return
        isRunning = true
        listenOnce(onWake)
    }

    override fun stop() {
        isRunning = false
        cancelRestart()
        release()
    }

    private fun listenOnce(onWake: () -> Unit) {
        if (!isRunning) return
        if (!SpeechRecognizer.isRecognitionAvailable(context)) {
            // Sin reconocedor (aún no está disponible): se libera lo que
            // hubiera y se reintenta en 5 s. Apagarse en silencio aquí
            // dejaba al asistente mudo para siempre sin aviso.
            release()
            restart(onWake, 5_000L)
            return
        }

        release()
        val r = SpeechRecognizer.createSpeechRecognizer(context)
        recognizer = r

        r.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) = Unit

            override fun onPartialResults(partialResults: Bundle?) =
                checkForKeyword(partialResults, onWake)

            override fun onResults(results: Bundle?) {
                checkForKeyword(results, onWake)
                restart(onWake, 300)
            }

            override fun onError(error: Int) {
                if (!isRunning) return
                val languageNotSupported =
                    error == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED ||
                        error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE
                if (languageNotSupported && !languageFallbackDone) {
                    languageFallbackDone = true
                    currentLanguage = "es-ES"
                }
                // Evita el bucle de "reconocedor ocupado" esperando un poco más.
                val delay = when (error) {
                    SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> 1200L
                    SpeechRecognizer.ERROR_NO_MATCH,
                    SpeechRecognizer.ERROR_SPEECH_TIMEOUT -> 400L
                    else -> 800L
                }
                restart(onWake, delay)
            }

            override fun onBeginningOfSpeech() = Unit
            override fun onEndOfSpeech() = Unit
            override fun onRmsChanged(rmsdB: Float) = Unit
            override fun onBufferReceived(buffer: ByteArray?) = Unit
            override fun onEvent(eventType: Int, params: Bundle?) = Unit
        })

        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, currentLanguage)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, currentLanguage)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, context.packageName)
        }

        try {
            r.startListening(intent)
        } catch (t: Throwable) {
            // No se apaga: el reconocedor puede estar ocupado; se libera y
            // se reintenta en un momento (si no, el plan B moría solo).
            release()
            restart(onWake, 1_500L)
        }
    }

    private fun checkForKeyword(results: Bundle?, onWake: () -> Unit) {
        if (!isRunning) return
        val texts = buildList {
            results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.let { addAll(it) }
            results?.getStringArrayList(RecognizerIntent.EXTRA_RESULTS)?.let { addAll(it) }
        }
        val heard = texts.any { it.contains(keyword, ignoreCase = true) }
        if (heard) {
            stop()          // libera el micrófono antes del saludo TTS
            onWake()
        }
    }

    private fun restart(onWake: () -> Unit, delayMs: Long) {
        if (!isRunning) return
        cancelRestart()
        val task = Runnable {
            pendingRestart = null
            listenOnce(onWake)
        }
        pendingRestart = task
        handler.postDelayed(task, delayMs)
    }

    private fun cancelRestart() {
        pendingRestart?.let { handler.removeCallbacks(it) }
        pendingRestart = null
    }

    private fun release() {
        try {
            recognizer?.cancel()
            recognizer?.destroy()
        } catch (_: Throwable) {
        }
        recognizer = null
    }
}
