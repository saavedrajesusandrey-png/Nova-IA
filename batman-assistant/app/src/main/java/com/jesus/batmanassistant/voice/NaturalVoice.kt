package com.jesus.batmanassistant.voice

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.util.Log
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

/**
 * **La voz de Batman** (una sola, siempre la misma) por internet con
 * respaldo automático en dos capas:
 *
 *  1. **Gemini TTS** con la voz *Fenrir* (voz grave masculina) si hay clave.
 *  2. **Voz del sistema** (TTS local) mediante [onFallback] si no hay clave
 *     o no hay internet: siempre la misma voz local, para que el tono no
 *     cambie a mitad de conversación.
 *
 * No se alternan voces distintas: si la nube falla se reintenta una vez con
 * la misma voz y recién ahí se cae a la local.
 *
 * Siempre termina invocando [onDone] o [onFallback] para que la cadena
 * saludo → micrófono → orden → respuesta nunca se quede colgada.
 */
class NaturalVoice(
    private val context: Context,
    private val apiKeyProvider: () -> String
) {

    private val client = OkHttpClient.Builder()
        .connectTimeout(3, TimeUnit.SECONDS)
        // Bajo a 12 s: con 40 s + reintento la cadena saludo → micrófono
        // podía quedarse hasta ~86 s en «busy» pareciendo colgada.
        .readTimeout(12, TimeUnit.SECONDS)
        .build()

    private val main = Handler(Looper.getMainLooper())

    private var player: MediaPlayer? = null

    /** .wav en reproducción: se borra al cortar o terminar (caché limpia). */
    private var currentFile: File? = null

    /** Cada reproducción nueva invalida a la anterior (semántica QUEUE_FLUSH). */
    private var generation = 0

    /**
     * Enfoque de audio: mientras el asistente habla, la música u otros
     * apps bajan (duck) y no se pisan con la voz.
     */
    private val audioManager: AudioManager =
        context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private var focusRequest: AudioFocusRequest? = null

    private fun requestAudioFocus() {
        if (focusRequest != null) return
        val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANT)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build()
            )
            .setWillPauseWhenDucked(false)
            .build()
        focusRequest = req
        try {
            audioManager.requestAudioFocus(req)
        } catch (_: Throwable) {
        }
    }

    private fun abandonAudioFocus() {
        val req = focusRequest ?: return
        focusRequest = null
        try {
            audioManager.abandonAudioFocusRequest(req)
        } catch (_: Throwable) {
        }
    }

    private val cache: File
        get() = File(context.cacheDir, "tts").apply { mkdirs() }

    /**
     * ¿Hay red activa? Sin ella la nube no tiene ninguna chance: se va
     * directo a la voz del sistema (sin reintentos ni esperas).
     */
    private fun hasNetwork(): Boolean = try {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE)
            as android.net.ConnectivityManager
        val net = cm.activeNetwork ?: return false
        cm.getNetworkCapabilities(net)
            ?.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
    } catch (_: Throwable) {
        true   // sin permiso o con dudas: se intenta igual (falla rápido)
    }

    /**
     * Habla [text] con la mejor voz disponible.
     * Si ninguna voz de internet funciona, invoca [onFallback].
     */
    fun play(
        text: String,
        onSpeaking: (Boolean) -> Unit,
        onDone: () -> Unit,
        onFallback: () -> Unit
    ) {
        release()
        requestAudioFocus()
        // Al terminar de hablar (o si falla todo) se suelta el enfoque para
        // que la música u otros apps vuelvan a su volumen normal.
        val done: () -> Unit = {
            abandonAudioFocus()
            onDone()
        }
        val fallback: () -> Unit = {
            abandonAudioFocus()
            onFallback()
        }
        val gen = generation
        if (text.isBlank()) {
            main.post { fallback() }
            return
        }

        Thread {
            // Si algo en la ruta nube lanza (clave rota, JSON raro, red),
            // el hilo NO puede morir sin avisar: si no, la cadena
            // saludo → micrófono queda colgada para siempre.
            try {
                // 1) Gemini TTS: la voz única de Batman (Fenrir), si hay clave
                //    Y hay red: sin internet ni se intenta (evita ~12 s de
                //    silencio esperando una conexión que no va a llegar).
                val key = apiKeyProvider().trim()
                if (key.isNotEmpty() && hasNetwork()) {
                    // Hasta 2 intentos con la MISMA voz: el primero a veces falla
                    // por la red y no se cambia de voz por eso.
                    var wav = geminiTts(text, key)
                    if (wav == null && gen == generation) {
                        try {
                            Thread.sleep(400)
                        } catch (_: InterruptedException) {
                        }
                        wav = geminiTts(text, key)
                    }
                    if (wav != null) {
                        if (gen == generation) {
                            playFile(wav, onSpeaking, done, fallback, gen)
                            return@Thread
                        }
                        // Frase cancelada mientras se descargaba: se borra el
                        // .wav para no llenar la caché de audio huérfano.
                        wav.delete()
                    }
                }
                if (gen != generation) return@Thread

                // 2) Sin nube (sin clave o sin internet): la voz del sistema,
                //    que también es siempre la misma en este teléfono.
                main.post { fallback() }
            } catch (t: Throwable) {
                Log.w(TAG, "Ruta TTS rota: $t")
                if (gen == generation) main.post { fallback() }
            }
        }.start()
    }

    /** Detiene la reproducción en curso (antes de hablar una frase nueva). */
    fun release() {
        generation++
        abandonAudioFocus()
        val current = player
        player = null
        if (current != null) {
            try {
                current.stop()
            } catch (_: Throwable) {
            }
            try {
                current.release()
            } catch (_: Throwable) {
            }
        }
        // El .wav de la frase cortada no se vuelve a usar: se borra ya.
        currentFile?.delete()
        currentFile = null
    }

    // ------------------------------------------------------------ reproducción

    private fun playFile(
        file: File,
        onSpeaking: (Boolean) -> Unit,
        onDone: () -> Unit,
        onFallback: () -> Unit,
        gen: Int
    ) {
        val m = MediaPlayer()
        // Se publica el reproductor en el HILO PRINCIPAL: `release()` corre
        // allí, y si se asignara desde este hilo podría quedar un
        // MediaPlayer huérfano sonando después de «cortar».
        main.post {
            if (gen != generation) {
                try {
                    m.release()
                } catch (_: Throwable) {
                }
                file.delete()
                return@post
            }
            player = m
            currentFile = file
        }
        try {
            m.setAudioAttributes(speechAttrs())
            m.setDataSource(file.absolutePath)
            m.setOnPreparedListener { mp ->
                if (gen != generation) {
                    // Frase vieja: se suelta el reproductor Y se borra el .wav
                    safeRelease(mp, file)
                } else {
                    main.post { onSpeaking(true) }
                    mp.start()
                }
            }
            m.setOnCompletionListener { mp ->
                safeRelease(mp, file)
                if (gen == generation) {
                    main.post {
                        onSpeaking(false)
                        onDone()
                    }
                }
            }
            m.setOnErrorListener { mp, _, _ ->
                // Un error de reproducción NO es «habló»: hay que caer a la
                // voz del sistema, o la respuesta queda muda y el usuario
                // cree que no contestó.
                safeRelease(mp, file)
                if (gen == generation) {
                    main.post {
                        onSpeaking(false)
                        onFallback()
                    }
                }
                true
            }
            m.prepareAsync()
        } catch (t: Throwable) {
            Log.w(TAG, "No se pudo reproducir TTS: $t")
            safeRelease(m, file)
            if (gen == generation) main.post { onFallback() }
        }
    }

    // ----------------------------------------------------------- Gemini TTS

    private fun geminiTts(text: String, key: String): File? = try {
        val body = JSONObject().apply {
            put(
                "contents",
                JSONArray().put(
                    JSONObject().put(
                        "parts",
                        JSONArray().put(JSONObject().put("text", text))
                    )
                )
            )
            put(
                "generationConfig",
                JSONObject()
                    .put("responseModalities", JSONArray().put("AUDIO"))
                    .put(
                        "speechConfig",
                        JSONObject().put(
                            "voiceConfig",
                            JSONObject().put(
                                "prebuiltVoiceConfig",
                                // Voz única y siempre la misma (grave, de Batman)
                                JSONObject().put("voiceName", GEMINI_VOICE)
                            )
                        )
                    )
            )
        }

        val request = Request.Builder()
            .url(GEMINI_TTS_URL)
            .addHeader("x-goog-api-key", key)
            .post(body.toString().toRequestBody(JSON_TYPE.toMediaType()))
            .build()

        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) return@use null
            val root = JSONObject(response.body?.string() ?: return@use null)
            val part = root.optJSONArray("candidates")?.optJSONObject(0)
                ?.optJSONObject("content")?.optJSONArray("parts")?.optJSONObject(0)
                ?: return@use null
            val inline = part.optJSONObject("inlineData") ?: return@use null
            val data = inline.optString("data")
            if (data.isBlank()) return@use null

            val bytes = Base64.decode(data, Base64.DEFAULT)
            val mime = inline.optString("mimeType")
            val sampleRate = SAMPLE_RATE.find(mime)?.groupValues?.get(1)?.toIntOrNull() ?: 24000
            // Algunos modelos devuelven WAV con cabecera; otros PCM crudo.
            val audio = if (bytes.size > 4 && bytes[0] == 'R'.code.toByte() && bytes[1] == 'I'.code.toByte()) {
                bytes
            } else {
                toWav(bytes, sampleRate)
            }
            val file = File(cache, "gemini-${System.nanoTime()}.wav")
            file.writeBytes(audio)
            file
        }
    } catch (t: Throwable) {
        Log.w(TAG, "Gemini TTS no disponible: $t")
        null
    }

    // ------------------------------------------------------------ utilidades

    private fun toWav(pcm: ByteArray, sampleRate: Int): ByteArray {
        val channels = 1
        val bits = 16
        val byteRate = sampleRate * channels * bits / 8
        val header = ByteArray(44)
        fun str(offset: Int, value: String) {
            for (i in value.indices) header[offset + i] = value[i].code.toByte()
        }
        fun int(offset: Int, value: Int) {
            header[offset] = (value and 0xFF).toByte()
            header[offset + 1] = ((value shr 8) and 0xFF).toByte()
            header[offset + 2] = ((value shr 16) and 0xFF).toByte()
            header[offset + 3] = ((value shr 24) and 0xFF).toByte()
        }
        str(0, "RIFF")
        int(4, 36 + pcm.size)
        str(8, "WAVE")
        str(12, "fmt ")
        int(16, 16)
        header[20] = 1
        header[21] = 0
        header[22] = channels.toByte()
        header[23] = 0
        int(24, sampleRate)
        int(28, byteRate)
        header[32] = (channels * bits / 8).toByte()
        header[33] = 0
        header[34] = bits.toByte()
        header[35] = 0
        str(36, "data")
        int(40, pcm.size)
        return header + pcm
    }

    private fun speechAttrs(): AudioAttributes =
        AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ASSISTANT)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build()

    private fun safeRelease(mp: MediaPlayer, file: File?) {
        try {
            mp.release()
        } catch (_: Throwable) {
        }
        if (file != null) {
            file.delete()
            if (currentFile === file) currentFile = null
        }
        if (player === mp) player = null
    }

    private companion object {
        const val TAG = "NaturalVoice"
        const val GEMINI_TTS_URL =
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent"
        /** La única voz del asistente: masculina y grave (Batman). */
        const val GEMINI_VOICE = "Fenrir"
        const val JSON_TYPE = "application/json"
        val SAMPLE_RATE = Regex("sample_rate=(\\d+)")
    }
}
