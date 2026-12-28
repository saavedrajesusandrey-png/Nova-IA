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
    private val context: Context,
    brainKey: () -> String = { "" }
) {

    /** Voz de Batman: grave (0.68) y pausada (1.0) para que suene imponente. */
    var pitch: Float = 0.68f
    var speechRate: Float = 1.0f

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

    /** Callback de la frase que se está diciendo ahora (para poder cortarla). */
    private var currentDone: (() -> Unit)? = null

    /** Número de frase actual: invalida los callbacks de frases anteriores. */
    private var currentToken = 0

    /** `postDelayed` de la frase simulada (se cancela en [stop]). */
    private var simRunnable: Runnable? = null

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

                // Calidad de audio: se declara como «voz de asistente» para
                // que salga procesada y por el canal correcto del sistema.
                try {
                    engine.setAudioAttributes(
                        android.media.AudioAttributes.Builder()
                            .setUsage(android.media.AudioAttributes.USAGE_ASSISTANT)
                            .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SPEECH)
                            .build()
                    )
                } catch (_: Throwable) {
                }

                pickMaleVoice(engine)   // primero la voz…
                engine.setPitch(pitch)   // …y después tono y ritmo (pueden
                engine.setSpeechRate(speechRate)  // reiniciarse al cambiar de voz)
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
        // Un solo dueño del callback: si se pide otra frase (o se corta), el
        // encadenamiento anterior se descarta y no queda ningún flujo colgado.
        // El token evita que un TTS cancelado dispare el callback de la frase
        // nueva (carrera posible con QUEUE_FLUSH).
        val token = ++currentToken
        currentDone = onDone
        val done: () -> Unit = {
            if (token == currentToken) {
                currentDone = null
                onDone?.invoke()
            }
        }
        if (prefs.humanVoice) {
            natural.play(
                text = text,
                onSpeaking = { speaking -> onSpeakingChanged?.invoke(speaking) },
                onDone = done,
                onFallback = { systemSpeak(text, done) }
            )
        } else {
            systemSpeak(text, done)
        }
    }

    /**
     * Corta lo que se esté diciendo (interrupción tipo Siri) e invoca el
     * `onDone` pendiente para que el flujo saludo → micrófono → orden no se
     * quede colgado.
     */
    fun stop() {
        val cb = currentDone
        currentDone = null

        val waiting = pendingDone
        pendingText = null
        pendingDone = null

        // Cancela la «frase simulada» de 700 ms: si no, el `onDone` se
        // dispararía dos veces (una acá y otra en el temporizador) y el
        // flujo saludo → micrófono avanzaría doble.
        simRunnable?.let { main.removeCallbacks(it) }
        simRunnable = null

        natural.release()
        try {
            tts?.stop()
        } catch (_: Throwable) {
        }
        doneCallbacks.clear()
        // El enfoque de audio se pidió para esta frase: sin esto quedaría
        // retenido (música bajada) hasta que un TTS termine solo.
        abandonSystemFocus()
        onSpeakingChanged?.invoke(false)

        // Se dispara el encadenamiento pendiente para que el flujo continúe.
        // (Si hay una frase en cola, su callback ya incluye al mismo onDone:
        //  invocar ambos encadenaría el flujo dos veces.)
        if (waiting != null) waiting.invoke() else cb?.invoke()
    }

    /** Voz del sistema (TTS local): respaldo cuando no hay internet/clave. */
    private fun systemSpeak(text: String, onDone: (() -> Unit)? = null) {
        if (unavailable) {
            // Simulamos la duración para respetar el encadenamiento del flujo.
            // El runnable se registra para poder cancelarlo en `stop()`.
            val r = object : Runnable {
                override fun run() {
                    if (simRunnable === this) simRunnable = null
                    onDone?.invoke()
                }
            }
            simRunnable = r
            main.postDelayed(r, 700L)
            return
        }
        if (!ready) {
            pendingText = text
            pendingDone = onDone
            return
        }
        requestSystemFocus()
        val id = "utt-${System.nanoTime()}"
        val finish: () -> Unit = {
            abandonSystemFocus()
            onDone?.invoke()
        }
        if (onDone != null) doneCallbacks[id] = finish
        val result = tts?.speak(text, TextToSpeech.QUEUE_FLUSH, Bundle(), id)
            ?: TextToSpeech.ERROR
        // Si el motor rechazó la frase, liberamos el callback para no encadenar nada
        if (result != TextToSpeech.SUCCESS) {
            doneCallbacks.remove(id)?.invoke()
        }
    }

    // ------------------------------------------- enfoque de audio (TTS sistema)
    private var sysFocus: android.media.AudioFocusRequest? = null

    private fun requestSystemFocus() {
        if (sysFocus != null) return
        val req = android.media.AudioFocusRequest.Builder(
            android.media.AudioManager.AUDIOFOCUS_GAIN_TRANSIENT
        )
            .setAudioAttributes(
                android.media.AudioAttributes.Builder()
                    .setUsage(android.media.AudioAttributes.USAGE_ASSISTANT)
                    .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build()
            )
            .build()
        sysFocus = req
        try {
            val am = context.getSystemService(Context.AUDIO_SERVICE) as android.media.AudioManager
            am.requestAudioFocus(req)
        } catch (_: Throwable) {
        }
    }

    private fun abandonSystemFocus() {
        val req = sysFocus ?: return
        sysFocus = null
        try {
            val am = context.getSystemService(Context.AUDIO_SERVICE) as android.media.AudioManager
            am.abandonAudioFocusRequest(req)
        } catch (_: Throwable) {
        }
    }

    fun isSpeaking(): Boolean = tts?.isSpeaking == true

    /**
     * Elige una **voz masculina en español** si el trae la tiene (los
     * teléfonos suelen venir con una sola voz; si no hay, se queda con la
     * predeterminada y el `pitch` grave hace el resto).
     */
    private fun pickMaleVoice(engine: TextToSpeech) {
        try {
            val spanish = engine.voices?.filter { it.locale.language == "es" }.orEmpty()
            if (spanish.isEmpty()) return
            // 1) varón sin datos (siempre disponibles) 2) cualquier varón
            // 3) cualquier voz que no sea femenina 4) se queda con la actual.
            val offline = spanish.filter { !it.isNetworkConnectionRequired }
            val male = offline.firstOrNull {
                it.name.contains("male", ignoreCase = true)
            } ?: spanish.firstOrNull {
                it.name.contains("male", ignoreCase = true)
            } ?: offline.firstOrNull {
                !it.name.contains("female", ignoreCase = true)
            } ?: return
            engine.voice = male
        } catch (_: Throwable) {
            // Algunos motores no exponen voces: sin problema, sigue el pitch.
        }
    }

    fun shutdown() {
        currentToken++      // anula cualquier callback de frase en curso
        currentDone = null
        pendingText = null
        pendingDone = null
        doneCallbacks.clear()
        natural.release()
        abandonSystemFocus()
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
        // `done` ya es el callback envuelto de ESTA frase: se le pasa tal cual
        // al motor (re-envolverlo haría fallar la comprobación de token).
        systemSpeak(text, done)
    }
}
