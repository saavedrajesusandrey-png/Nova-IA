package com.jesus.batmanassistant.wake

import android.content.Context
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.jesus.batmanassistant.voice.VoiceGate
import org.vosk.Model
import org.vosk.Recognizer

/**
 * Detección de la palabra clave con Vosk: escucha continua en segundo plano,
 * funciona **con el celular en el bolsillo y la pantalla apagada** y no
 * necesita internet ni tocar el teléfono.
 *
 * El micrófono lo maneja esta clase (no `SpeechService`) porque así queda
 * disponible el **audio crudo**: con él se arma la huella de voz y solo se
 * despierta al asistente cuando la palabra clave la dice **el dueño**
 * (ver [VoiceGate]).
 *
 * Mientras el modelo se descarga, delega en [SpeechWakeWordEngine] para que
 * «Oye Batman» funcione desde el primer minuto (sin identificación de voz:
 * no hay audio crudo en ese camino).
 */
class VoskWakeWordEngine(
    context: Context,
    private val keyword: String = "batman"
) : WakeWordEngine {

    private val appContext = context.applicationContext
    private val fallback = SpeechWakeWordEngine(appContext, keyword = keyword)
    private val mainHandler = Handler(Looper.getMainLooper())

    /** Micrófono en uso (solo lo toca el hilo de captura, salvo `stop`). */
    @Volatile
    private var recorder: AudioRecord? = null

    /** Ventana deslizante con los últimos [RING_MS] ms de audio. */
    private var ring: ByteArray = ByteArray(0)
    private var ringPos = 0
    private var ringFill = 0

    private var onWake: (() -> Unit)? = null

    /** Fallos seguidos del hilo de captura (si hay varios, plan B). */
    private var failures = 0

    @Volatile
    private var running = false

    override val isRunning: Boolean
        get() = running

    override fun start(onWake: () -> Unit) {
        if (running) return
        this.onWake = onWake
        running = true
        failures = 0

        val model = VoskModel.current
        if (model == null) {
            // Modelo descargándose: reconocimiento del sistema como plan B.
            fallbackStart()
        } else {
            startCapture(model)
        }
    }

    // ------------------------------------------------------------ captura PCM

    private fun startCapture(model: Model) {
        Thread({
            // Espera breve a que el hilo anterior suelte el micrófono: si se
            // pide una activación justo al cerrar otra, no quedan dos
            // AudioRecord peleando por el mismo hardware.
            var waited = 0
            while (recorder != null && waited < 1_000L) {
                try {
                    Thread.sleep(50)
                } catch (_: InterruptedException) {
                    break
                }
                waited += 50
            }

            var accepted = false
            try {
                accepted = captureLoop(model)
            } catch (t: Throwable) {
                Log.w(TAG, "Vosk no arrancó; uso el reconocimiento del sistema", t)
            } finally {
                releaseRecorder()
            }

            when {
                accepted -> mainHandler.post { deliverWake() }
                running -> {
                    // Salida anormal (micrófono ocupado o liberado por el
                    // sistema): se reintenta y, si insiste, plan B.
                    failures++
                    if (failures >= MAX_FAILURES) {
                        Log.w(TAG, "Sin micrófono estable: uso el reconocimiento del sistema")
                        mainHandler.post { fallbackStart() }
                    } else {
                        mainHandler.postDelayed({ if (running) startCapture(model) }, 800L)
                    }
                }
                else -> Unit
            }
        }, "batman-vosk").apply {
            isDaemon = true
            start()
        }
    }

    /**
     * Loop de reconocimiento: lee el micrófono, alimenta a Vosk y guarda los
     * últimos 3 s de audio. Devuelve `true` cuando el dueño dijo la palabra
     * clave (y en ese caso el micrófono ya quedó liberado).
     */
    private fun captureLoop(model: Model): Boolean {
        // Vosk espera la frecuencia como Float (16 kHz → 16000.0).
        val rec = Recognizer(model, SAMPLE_RATE.toFloat())
        try {
            val minBuffer = AudioRecord.getMinBufferSize(
                SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT
            )
            val bufferSize = maxOf(minBuffer, SAMPLE_RATE / 5 * 2 * 2) // ≥ 0,2 s
            val mic = AudioRecord(
                MediaRecorder.AudioSource.VOICE_RECOGNITION,
                SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                bufferSize
            )
            if (mic.state != AudioRecord.STATE_INITIALIZED) {
                mic.release()
                throw IllegalStateException("AudioRecord no inicializado")
            }
            recorder = mic
            ring = ByteArray(RING_MS * SAMPLE_RATE / 1000 * 2)
            mic.startRecording()

            val chunk = ByteArray(bufferSize)
            var lastHypothesis = ""
            var lastCheckAt = 0L
            var startedAt = System.currentTimeMillis()

            while (running) {
                val read = mic.read(chunk, 0, chunk.size)
                if (read <= 0) break

                pushRing(chunk, read and 1.inv())
                val done = rec.acceptWaveForm(chunk, read)
                val now = System.currentTimeMillis()

                val hypothesis = (if (done) rec.result else rec.partialResult) ?: ""
                // Se juzga la voz cuando cambia la hipótesis (o, por las
                // dudas, cada [RECHECK_MS]: así una frase idéntica a la
                // rechazada vuelve a probarse sin repetirla).
                if (hypothesis != lastHypothesis || now - lastCheckAt >= RECHECK_MS) {
                    lastHypothesis = hypothesis
                    lastCheckAt = now
                    if (hypothesis.contains(keyword, ignoreCase = true)) {
                        // ¿Es la voz del dueño? (la primera de todas se registra)
                        if (VoiceGate.allowed(appContext, snapshotRing())) {
                            return true
                        }
                        // Otra voz: sigue escuchando como si nada pasara.
                    }
                }

                // Micrófono estable varios segundos: se cuentan fallos desde cero.
                if (now - startedAt > 3_000L) {
                    failures = 0
                    startedAt = now
                }
            }
            return false
        } finally {
            try {
                rec.close()
            } catch (_: Throwable) {
            }
        }
    }

    /** Copia el bloque leído al final de la ventana deslizante. */
    private fun pushRing(data: ByteArray, bytes: Int) {
        if (ring.isEmpty() || bytes <= 0) return
        if (bytes >= ring.size) {
            System.arraycopy(data, bytes - ring.size, ring, 0, ring.size)
            ringPos = 0
            ringFill = ring.size
            return
        }
        val first = minOf(bytes, ring.size - ringPos)
        System.arraycopy(data, 0, ring, ringPos, first)
        if (first < bytes) System.arraycopy(data, first, ring, 0, bytes - first)
        ringPos = (ringPos + bytes) % ring.size
        ringFill = minOf(ring.size, ringFill + bytes)
    }

    /** Devuelve la ventana deslizante en orden cronológico. */
    private fun snapshotRing(): ByteArray {
        if (ringFill == 0) return ByteArray(0)
        if (ringFill < ring.size) return ring.copyOfRange(0, ringFill)
        return ring.copyOfRange(ringPos, ring.size) + ring.copyOfRange(0, ringPos)
    }

    private fun releaseRecorder() {
        val mic = recorder ?: return
        recorder = null
        try {
            mic.stop()
        } catch (_: Throwable) {
        }
        try {
            mic.release()
        } catch (_: Throwable) {
        }
    }

    /** Entrega la activación en el hilo principal, con el micrófono ya libre. */
    private fun deliverWake() {
        if (!running) return
        val callback = onWake ?: return
        stop()
        callback()
    }

    private fun fallbackStart() {
        if (!running) return
        fallback.start {
            mainHandler.post { deliverWake() }
        }
    }

    override fun stop() {
        running = false
        mainHandler.removeCallbacksAndMessages(null)
        // Solo se «apaga» el micrófono: la liberación la hace el hilo de
        // captura en su `finally`, así nunca queda un AudioRecord huérfano.
        try {
            recorder?.stop()
        } catch (_: Throwable) {
        }
        try {
            fallback.stop()
        } catch (_: Throwable) {
        }
        onWake = null
    }

    private companion object {
        const val TAG = "VoskWake"
        const val SAMPLE_RATE = 16_000

        /** Audio crudo que se conserva para la huella de voz. */
        const val RING_MS = 3_000

        /** Reintenta juzgar la voz aunque la hipótesis no cambie. */
        const val RECHECK_MS = 1_500L

        /** Fallos seguidos del hilo de captura antes de pasar al plan B. */
        const val MAX_FAILURES = 3
    }
}
