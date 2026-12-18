package com.jesus.batmanassistant.wake

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Log
import org.vosk.Model
import org.vosk.Recognizer
import org.vosk.android.RecognitionListener
import org.vosk.android.SpeechService

/**
 * Detección de la palabra clave con Vosk: escucha continua en segundo plano,
 * funciona **con el celular en el bolsillo y la pantalla apagada** y no
 * necesita internet ni tocar el teléfono.
 *
 * Mientras el modelo se descarga, delega en [SpeechWakeWordEngine] para que
 * «Oye Batman» funcione desde el primer minuto.
 */
class VoskWakeWordEngine(
    context: Context,
    private val keyword: String = "batman"
) : WakeWordEngine {

    private val appContext = context.applicationContext
    private val fallback = SpeechWakeWordEngine(appContext, keyword = keyword)
    private val mainHandler = Handler(Looper.getMainLooper())

    private var speechService: SpeechService? = null
    private var recognizer: Recognizer? = null
    private var onWake: (() -> Unit)? = null

    override var isRunning: Boolean = false
        private set

    override fun start(onWake: () -> Unit) {
        if (isRunning) return
        this.onWake = onWake
        isRunning = true

        val model = VoskModel.current
        if (model == null) {
            // Modelo descargándose: reconocimiento del sistema como plan B.
            fallback.start { this.onWake?.invoke() }
        } else {
            startVosk(model)
        }
    }

    private fun startVosk(model: Model) {
        try {
            shutdownVosk()
            val rec = Recognizer(model, 16000f)
            recognizer = rec
            val service = SpeechService(rec, 16000f)
            speechService = service

            val started = service.startListening(object : RecognitionListener {
                override fun onPartialResult(hypothesis: String?) = checkHypothesis(hypothesis)
                override fun onResult(hypothesis: String?) = checkHypothesis(hypothesis)
                override fun onFinalResult(hypothesis: String?) = Unit

                override fun onError(exception: Exception?) {
                    Log.w(TAG, "Vosk: $exception — reintento en 1 s")
                    retryLater(model)
                }

                override fun onTimeout() {
                    retryLater(model)
                }
            })

            if (!started) fallbackStart()
        } catch (t: Throwable) {
            Log.w(TAG, "Vosk no arrancó; uso el reconocimiento del sistema", t)
            fallbackStart()
        }
    }

    private fun checkHypothesis(hypothesis: String?) {
        if (!isRunning || hypothesis == null) return
        if (hypothesis.contains(keyword, ignoreCase = true)) {
            val callback = onWake
            stop()
            callback?.invoke()
        }
    }

    private fun fallbackStart() {
        fallback.start { onWake?.invoke() }
    }

    private fun retryLater(model: Model) {
        if (!isRunning) return
        mainHandler.postDelayed({
            if (isRunning) startVosk(model)
        }, 1000L)
    }

    override fun stop() {
        isRunning = false
        mainHandler.removeCallbacksAndMessages(null)
        try {
            fallback.stop()
        } catch (_: Throwable) {
        }
        shutdownVosk()
        onWake = null
    }

    private fun shutdownVosk() {
        try {
            speechService?.stop()
        } catch (_: Throwable) {
        }
        try {
            speechService?.shutdown()
        } catch (_: Throwable) {
        }
        speechService = null
        try {
            recognizer?.close()
        } catch (_: Throwable) {
        }
        recognizer = null
    }

    private companion object {
        const val TAG = "VoskWake"
    }
}
