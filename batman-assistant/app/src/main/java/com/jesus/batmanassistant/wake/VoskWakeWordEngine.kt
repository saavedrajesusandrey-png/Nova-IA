package com.jesus.batmanassistant.wake

import android.content.Context
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Handler
import android.os.Looper
import android.util.Log
import com.jesus.batmanassistant.data.AppPrefs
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
 * Mientras el modelo se descarga —y solo si el dueño apagó «solo mi
 * voz»—, delega en [SpeechWakeWordEngine] para que «Oye Batman» funcione
 * desde el primer minuto (sin identificación de voz: no hay audio crudo
 * en ese camino). Con «solo mi voz» encendido nunca se usa ese camino.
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

    /** Encuestas hechas esperando el modelo con «solo mi voz» activo. */
    private var modelWaits = 0

    /** Última vibra de rechazo de voz (no se repite en cada re-intento). */
    @Volatile
    private var lastRejectBuzz = 0L

    @Volatile
    private var running = false

    /**
     * Sesión actual del motor: al cambiar (start/stop), el hilo de captura
     * en curso se retira sin reprogramar nada. Evita que un hilo viejo —
     * que ya no vio el `running=false` — siga escribiendo el ring y suelte
     * el micrófono de otro hilo.
     */
    @Volatile
    private var session = 0

    /** true mientras un hilo de captura está vivo (no se solapan jamás). */
    @Volatile
    private var captureActive = false

    override val isRunning: Boolean
        get() = running

    override fun start(onWake: () -> Unit) {
        if (running) return
        this.onWake = onWake
        running = true
        session++
        failures = 0
        modelWaits = 0

        val model = VoskModel.current
        when {
            model != null -> startCapture(model)
            // «Solo mi voz» activo: el plan B (reconocimiento del sistema)
            // NO tiene cómo verificar quién habla, así que **no se usa**:
            // se espera el modelo y se reintenta la descarga si hace falta.
            voiceLocked() -> waitForModel()
            // «Solo mi voz» apagado y modelo sin preparar: reconocimiento
            // del sistema como plan B (el usuario no pidió identificación).
            else -> fallbackStart()
        }
    }

    /**
     * ¿Está activo el modo «solo mi voz»? Mientras esté encendido, el plan B
     * (reconocimiento del sistema) **no se usa**: no puede verificar quién
     * habla y dejaría entrar a cualquiera — haya huella o no. Si no se puede
     * leer la preferencia, se asume encendido (a prueba de fallos).
     */
    private fun voiceLocked(): Boolean = try {
        AppPrefs(appContext).voiceLock
    } catch (_: Throwable) {
        true
    }

    /**
     * Espera al modelo de Vosk (con la descarga reintentándose) mientras
     * la voz del dueño es obligatoria: sin modelo no hay forma de juzgar
     * la voz, pero **tampoco se le abre la puerta a los demás** — se
     * espera mientras haga falta (el estado se ve en Ajustes).
     */
    private fun waitForModel() {
        if (!running) return
        // Reintento de descarga cada ~20 s (si falló, vuelve a intentar).
        if (modelWaits % ENSURE_EVERY == 0) VoskModel.ensure(appContext)
        val model = VoskModel.current
        if (model != null) {
            modelWaits = 0
            startCapture(model)
            return
        }
        modelWaits++
        mainHandler.postDelayed({ if (running) waitForModel() }, MODEL_POLL_MS)
    }

    // ------------------------------------------------------------ captura PCM

    private fun startCapture(model: Model) {
        val mySession = session
        Thread({
            // Espera a que el hilo anterior TERMINE del todo: así nunca
            // quedan dos AudioRecord (ni dos hilos escribiendo el ring)
            // aunque se pidan activaciones muy pegadas.
            var waited = 0
            while (captureActive && waited < 2_000L) {
                try {
                    Thread.sleep(50)
                } catch (_: InterruptedException) {
                    break
                }
                waited += 50
            }
            // El hilo anterior sigue vivo (no terminó en 2 s): en lugar de
            // pisarlo y quedar DOS AudioRecord peleando por el hardware,
            // se reprograma el arranque para más tarde.
            if (captureActive) {
                if (mySession == session && running) {
                    mainHandler.postDelayed({ if (running && session == mySession) startCapture(model) }, 1_000L)
                }
                return@Thread
            }
            captureActive = true

            var accepted = false
            try {
                accepted = captureLoop(model, mySession)
            } catch (t: Throwable) {
                Log.w(TAG, "Vosk no arrancó; reintento de escucha", t)
            } finally {
                captureActive = false
            }

            // Hilo de una sesión vieja (stop/start posterior): no reprograma
            // nada ni toca el estado actual.
            if (mySession != session) return@Thread

            when {
                accepted -> mainHandler.post { deliverWake() }
                running -> {
                    // Salida anormal (micrófono ocupado o liberado por el
                    // sistema): se reintenta. Con «solo mi voz» activo NO se
                    // pasa al plan B (no verifica voz): se insiste hasta que
                    // el micrófono vuelva.
                    failures++
                    if (failures >= MAX_FAILURES && !voiceLocked()) {
                        Log.w(TAG, "Sin micrófono estable: uso el reconocimiento del sistema")
                        mainHandler.post { fallbackStart() }
                    } else {
                        // Backoff: 2 s → 4 s → 8 s … tope 30 s. Sin tope,
                        // el micrófono ocupado provoca un ciclo de apertura
                        // cada 2 s para siempre (batería y pelea por el
                        // hardware con el hilo anterior).
                        val delay = if (voiceLocked()) {
                            val shift = (failures - 1).coerceIn(0, 4)
                            (RETRY_LOCKED_MS shl shift).coerceAtMost(RETRY_MAX_MS)
                        } else {
                            800L
                        }
                        mainHandler.postDelayed({ if (running) startCapture(model) }, delay)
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
     *
     * El micrófono lo libera **este mismo hilo** en su `finally` (el campo
     * [recorder] puede haber pasado a otro hilo si hubo arranque solapado).
     */
    private fun captureLoop(model: Model, mySession: Int): Boolean {
        // Vosk espera la frecuencia como Float (16 kHz → 16000.0).
        val rec = Recognizer(model, SAMPLE_RATE.toFloat())
        var ownMic: AudioRecord? = null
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
            ownMic = mic
            if (mic.state != AudioRecord.STATE_INITIALIZED) {
                throw IllegalStateException("AudioRecord no inicializado")
            }
            recorder = mic
            // Reinicio EXPLÍCITO del ring: sin esto, `ringPos`/`ringFill`
            // conservan el valor de la sesión anterior y las ventanas
            // cortas de la puerta (2 s / 1,5 s) devuelven silencio o audio
            // desordenado durante los primeros segundos de cada arranque →
            // dos de las tres ventanas mueren justo cuando se habla.
            ring = ByteArray(RING_MS * SAMPLE_RATE / 1000 * 2)
            ringPos = 0
            ringFill = 0
            mic.startRecording()

            val chunk = ByteArray(bufferSize)
            var lastHypothesis = ""
            var lastCheckAt = 0L
            var startedAt = System.currentTimeMillis()

            while (running && session == mySession) {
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
                    if (matchesKeyword(hypothesis)) {
                        // ¿Es la voz del dueño? Se juzga con la ventana
                        // completa (3 s): la puerta arma sub-ventanas desde
                        // ahí para no perder la frase aunque el reconocimiento
                        // avise tarde. Si no hay huella, no entra nadie.
                        if (VoiceGate.allowed(
                                appContext,
                                verifyPcm = snapshotRing()
                            )
                        ) {
                            return true
                        }
                        // Otra voz: sigue escuchando como si nada pasara,
                        // pero con una vibra corta y distinta (dos toques)
                        // para que el dueño sepa que lo escuchó y lo rechazó.
                        buzzRejected()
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
            // Libera SIEMPRE el micrófono de ESTE hilo: si hubo un arranque
            // solapado, el campo `recorder` ya puede ser el de otro hilo.
            val own = ownMic
            ownMic = null
            if (own != null) {
                if (recorder === own) recorder = null
                try {
                    own.stop()
                } catch (_: Throwable) {
                }
                try {
                    own.release()
                } catch (_: Throwable) {
                }
            }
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

    /** Devuelve la ventana deslizante en orden cronológico.
     *
     *  @param maxMs cantidad máxima de milisegundos que se devuelven (los
     *         últimos). La puerta de voz juzga con un tramo corto: solo lo
     *         que se dijo alrededor de la palabra clave, para que nadie se
     *         "monte" en la voz del dueño de unos segundos antes.
     */
    private fun snapshotRing(maxMs: Int = RING_MS): ByteArray {
        if (ringFill == 0) return ByteArray(0)
        val chrono = if (ringFill < ring.size) {
            ring.copyOfRange(0, ringFill)
        } else {
            ring.copyOfRange(ringPos, ring.size) + ring.copyOfRange(0, ringPos)
        }
        val keep = (maxMs * SAMPLE_RATE / 1000 * 2).coerceAtMost(chrono.size)
        return if (keep >= chrono.size) chrono
        else chrono.copyOfRange(chrono.size - keep, chrono.size)
    }

    /**
     * ¿La transcripción contiene la palabra clave? El modelo pequeño de Vosk
     * no la tiene en su léxico, así que la escribe de muchas formas
     * («bat man», «bátman», «badman», con puntuación…). Se normaliza todo
     * (minúsculas, sin acentos, sin puntuación) y se aceptan variantes con
     * espacios o guiones entre las sílabas: si no, la puerta de voz ni se
     * invoca y la activación falla «a veces» sin ningún diagnóstico.
     */
    private fun matchesKeyword(text: String): Boolean {
        val normalized = deaccent(text).lowercase()
        if (normalized.contains(keyword.lowercase())) return true
        // «batman» → permite «bat man», «bat-man», «ba tman»…
        val loose = keyword.lowercase().toCharArray()
            .joinToString("""[\s\-,.*]*""") { Regex.escape(it.toString()) }
        return try {
            Regex("""\b$loose\b""").containsMatchIn(normalized)
        } catch (_: Throwable) {
            false
        }
    }

    /** Quita acentos/diacríticos («bátman» → «batman»). */
    private fun deaccent(text: String): String = try {
        java.text.Normalizer.normalize(text, java.text.Normalizer.Form.NFD)
            .replace(Regex("""\p{M}+"""), "")
    } catch (_: Throwable) {
        text
    }

    /**
     * Aviso de rechazo: dos toques cortos (distintos de la vibra única de
     * «activado») para que el dueño sepa que la palabra clave se oyó pero
     * la voz no era la suya. Con toques repetidos no se llama más de una
     * vez cada [BUZZ_REJECT_MS] (la hipótesis puede quedarse igual varios
     * segundos y el motor la re-prueba cada [RECHECK_MS]).
     */
    private fun buzzRejected() {
        val now = System.currentTimeMillis()
        if (now - lastRejectBuzz < BUZZ_REJECT_MS) return
        lastRejectBuzz = now
        mainHandler.post {
            try {
                @Suppress("DEPRECATION")
                val vibrator = appContext.getSystemService(
                    android.content.Context.VIBRATOR_SERVICE
                ) as? android.os.Vibrator
                vibrator?.vibrate(
                    android.os.VibrationEffect.createWaveform(
                        longArrayOf(0, 55, 90, 55), -1
                    )
                )
            } catch (_: Throwable) {
            }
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
        // Red de seguridad: el plan B (reconocimiento del sistema) no puede
        // verificar QUIÉN habla, así que jamás se usa con «solo mi voz».
        if (voiceLocked()) return
        fallback.start {
            mainHandler.post { deliverWake() }
        }
    }

    override fun stop() {
        running = false
        session++              // el hilo de captura vigente se retira solo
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

        /** Reintento con «solo micrófono del dueño»: sin plan B, sin apuro. */
        const val RETRY_LOCKED_MS = 2_000L

        /** Tope del backoff de reintentos del micrófono. */
        const val RETRY_MAX_MS = 30_000L

        /** Cada cuánto se mira si el modelo de Vosk ya está listo. */
        const val MODEL_POLL_MS = 2_000L

        /** Cada cuántos sondeos se reintenta la descarga del modelo. */
        const val ENSURE_EVERY = 10

        /** Separación mínima entre avisos de rechazo (dos toques). */
        const val BUZZ_REJECT_MS = 4_000L
    }
}
