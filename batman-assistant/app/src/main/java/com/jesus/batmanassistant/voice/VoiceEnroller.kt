package com.jesus.batmanassistant.voice

import android.content.Context
import android.content.Intent
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.util.Log
import com.jesus.batmanassistant.data.AppPrefs
import com.jesus.batmanassistant.service.BatmanOverlayService
import kotlinx.coroutines.flow.MutableStateFlow

/**
 * Botón **«Recordar mi voz»** (Ajustes → Voz): graba unos segundos de voz
 * en el propio teléfono, calcula la huella con [VoicePrint] y la guarda
 * como **dueña**, activando «solo mi voz» ([AppPrefs.voiceLock]).
 *
 * Detalles:
 *
 *  - Si el servicio está escuchando «Oye Batman», se le pide una **pausa**
 *    ([BatmanOverlayService.ACTION_LISTEN_PAUSE]) para que suelte el
 *    micrófono; al terminar vuelve a escuchar solo.
 *  - Si el micrófono no se libera (u otro proceso lo tiene), se avisa con
 *    [Status.MIC_BUSY] en vez de fallar en silencio.
 *  - Todo es local: sin internet, sin envío de audio, sin modelos.
 */
object VoiceEnroller {

    private const val TAG = "VoiceEnroller"
    private const val SAMPLE_RATE = 16_000
    private const val DURATION_MS = 5_000L

    enum class Status { IDLE, RECORDING, DONE, NO_VOICE, MIC_BUSY }

    /** Estado observable por la pantalla de configuración. */
    val status = MutableStateFlow(Status.IDLE)

    /** Segundos restantes de la grabación (cuenta regresiva para la UI). */
    val secondsLeft = MutableStateFlow(0)

    /**
     * Graba [DURATION_MS] milisegundos de voz y guarda la huella.
     * Si ya hay una grabación en curso, no hace nada.
     */
    fun start(context: Context) {
        if (status.value == Status.RECORDING) return
        val app = context.applicationContext
        status.value = Status.RECORDING
        secondsLeft.value = (DURATION_MS / 1000).toInt()

        // Si el servicio está en la escucha, se le pide que suelte el micrófono.
        val paused = BatmanOverlayService.isActive.value
        if (paused) sendToService(app, BatmanOverlayService.ACTION_LISTEN_PAUSE)

        Thread {
            var recorder: AudioRecord? = null
            try {
                recorder = openRecorder()
                if (recorder == null) {
                    status.value = Status.MIC_BUSY
                    return@Thread
                }
                val pcm = record(recorder)
                if (pcm == null) {
                    status.value = Status.MIC_BUSY
                    return@Thread
                }
                val fingerprint = VoicePrint.extract(pcm)
                if (fingerprint == null) {
                    status.value = Status.NO_VOICE
                    return@Thread
                }
                val prefs = AppPrefs(app)
                // Se guardan hasta 3 lecturas de TU voz (la frase completa y
                // cada mitad, si las dos mitades suenan a la misma persona):
                // así «Oye Batman» se acepta aunque cambies el tono según la
                // hora o te despiertes con la voz ronca.
                prefs.voicePrint = buildTemplates(pcm, fingerprint)
                prefs.voiceLock = true      // «solo mi voz» queda encendido
                status.value = Status.DONE
                Log.i(TAG, "Huella de voz guardada desde Ajustes")
            } catch (t: Throwable) {
                Log.e(TAG, "No se pudo grabar la voz", t)
                status.value = Status.MIC_BUSY
            } finally {
                try {
                    recorder?.release()
                } catch (_: Throwable) {
                }
                // Vuelve a escuchar «Oye Batman» (aunque haya fallado). Solo
                // si el servicio sigue vivo: mandar la orden cuando ya se
                // detuvo lo resucitaba SIN notificación (servicio huérfano
                // que el sistema mataba después, con el estado incoherente).
                if (paused && BatmanOverlayService.isActive.value) {
                    sendToService(app, BatmanOverlayService.ACTION_LISTEN_RESUME)
                }
            }
        }.start()
    }

    private fun sendToService(context: Context, action: String) {
        try {
            context.startService(
                Intent(context, BatmanOverlayService::class.java).setAction(action)
            )
        } catch (t: Throwable) {
            Log.w(TAG, "No se pudo avisar al servicio: $t")
        }
    }

    /**
     * Arma la lista de plantillas: la frase completa + cada mitad (si las
     * dos mitades se parecen entre sí, son la misma persona hablando).
     */
    private fun buildTemplates(pcm: ByteArray, full: FloatArray): String {
        val templates = mutableListOf(full)
        try {
            val half = (pcm.size / 2) and 1.inv()   // corte en byte par
            if (half > 0) {
                val a = VoicePrint.extract(pcm.copyOfRange(0, half))
                val b = VoicePrint.extract(pcm.copyOfRange(half, pcm.size))
                if (a != null && b != null &&
                    VoicePrint.similarity(a, b) >= 0.75f
                ) {
                    templates += a
                    templates += b
                }
            }
        } catch (_: Throwable) {
            // Sin mitades: la frase completa alcanza.
        }
        return templates.joinToString("|") { VoicePrint.encode(it) }
    }

    /**
     * Abre el micrófono; si aún lo tiene el servicio, espera hasta ~3 s a
     * que lo suelte (se le pidió pausa justo antes de llegar acá).
     */
    private fun openRecorder(): AudioRecord? {
        val minBuf = AudioRecord.getMinBufferSize(
            SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT
        )
        if (minBuf <= 0) return null
        val size = maxOf(minBuf, 4096)

        repeat(12) {
            try {
                val rec = AudioRecord(
                    MediaRecorder.AudioSource.VOICE_RECOGNITION,
                    SAMPLE_RATE,
                    AudioFormat.CHANNEL_IN_MONO,
                    AudioFormat.ENCODING_PCM_16BIT,
                    size
                )
                if (rec.state == AudioRecord.STATE_INITIALIZED) return rec
                rec.release()
            } catch (_: Throwable) {
            }
            try {
                Thread.sleep(250)
            } catch (_: InterruptedException) {
                return null
            }
        }
        return null
    }

    /** Lee PCM durante [DURATION_MS]; devuelve `null` si el micrófono falla. */
    private fun record(rec: AudioRecord): ByteArray? {
        val chunk = ByteArray(2048)
        val pcm = ByteArray((SAMPLE_RATE * 2 * (DURATION_MS / 1000 + 1)).toInt())
        var used = 0
        var failedReads = 0
        val start = System.currentTimeMillis()
        var lastSecond = start

        try {
            rec.startRecording()
            while (used < pcm.size) {
                val now = System.currentTimeMillis()
                if (now - start >= DURATION_MS) break

                val n = rec.read(chunk, 0, chunk.size)
                if (n > 0) {
                    failedReads = 0
                    val len = minOf(n, pcm.size - used)
                    System.arraycopy(chunk, 0, pcm, used, len)
                    used += len
                } else if (++failedReads > 30) {
                    return null         // micrófono dejó de responder
                }

                if (now - lastSecond >= 1_000L) {
                    lastSecond = now
                    val left = ((DURATION_MS - (now - start) + 999) / 1000).toInt()
                    secondsLeft.value = left.coerceIn(0, (DURATION_MS / 1000).toInt())
                }
            }
        } catch (t: Throwable) {
            Log.w(TAG, "Lectura de audio falló: $t")
            return null
        }
        secondsLeft.value = 0
        return if (used >= SAMPLE_RATE) pcm.copyOf(used) else null
    }
}
