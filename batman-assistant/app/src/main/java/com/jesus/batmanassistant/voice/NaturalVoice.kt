package com.jesus.batmanassistant.voice

import android.content.Context
import android.media.AudioAttributes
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
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

/**
 * Voz humana por internet con respaldo automático en tres capas:
 *
 *  1. **Gemini TTS** (voz neural de Google) si hay clave de búsqueda.
 *  2. **Google Translate TTS** (gratis, sin clave) — voz natural en español.
 *  3. **Voz del sistema** (TTS local) mediante [onFallback].
 *
 * Siempre termina invocando [onDone] o [onFallback] para que la cadena
 * saludo → micrófono → orden → respuesta nunca se quede colgada.
 */
class NaturalVoice(
    private val context: Context,
    private val apiKeyProvider: () -> String
) {

    private val client = OkHttpClient.Builder()
        .connectTimeout(6, TimeUnit.SECONDS)
        .readTimeout(40, TimeUnit.SECONDS)
        .build()

    private val main = Handler(Looper.getMainLooper())

    private var player: MediaPlayer? = null

    /** Cada reproducción nueva invalida a la anterior (semántica QUEUE_FLUSH). */
    private var generation = 0

    private val cache: File
        get() = File(context.cacheDir, "tts").apply { mkdirs() }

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
        val gen = generation
        if (text.isBlank()) {
            main.post { onFallback() }
            return
        }

        Thread {
            // 1) Gemini TTS (voz neural, si hay clave)
            val key = apiKeyProvider().trim()
            if (key.isNotEmpty()) {
                val wav = geminiTts(text, key)
                if (wav != null && gen == generation) {
                    playFile(wav, onSpeaking, onDone, gen)
                    return@Thread
                }
            }
            if (gen != generation) return@Thread

            // 2) Google Translate (gratis, sin clave)
            val chunks = chunkText(text)
            if (chunks.isEmpty()) {
                main.post { onFallback() }
                return@Thread
            }
            playChunks(chunks, 0, false, onSpeaking, onDone, onFallback, gen)
        }.start()
    }

    /** Detiene la reproducción en curso (antes de hablar una frase nueva). */
    fun release() {
        generation++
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
    }

    // ------------------------------------------------------------ reproducción

    private fun playFile(
        file: File,
        onSpeaking: (Boolean) -> Unit,
        onDone: () -> Unit,
        gen: Int
    ) {
        val m = MediaPlayer()
        player = m
        try {
            m.setAudioAttributes(speechAttrs())
            m.setDataSource(file.absolutePath)
            m.setOnPreparedListener { mp ->
                if (gen != generation) {
                    try {
                        mp.release()
                    } catch (_: Throwable) {
                    }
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
                safeRelease(mp, file)
                if (gen == generation) {
                    main.post {
                        onSpeaking(false)
                        onDone()
                    }
                }
                true
            }
            m.prepareAsync()
        } catch (t: Throwable) {
            Log.w(TAG, "No se pudo reproducir TTS: $t")
            safeRelease(m, file)
            if (gen == generation) main.post { onDone() }
        }
    }

    private fun playChunks(
        chunks: List<String>,
        index: Int,
        playedAny: Boolean,
        onSpeaking: (Boolean) -> Unit,
        onDone: () -> Unit,
        onFallback: () -> Unit,
        gen: Int
    ) {
        if (gen != generation) return
        if (index >= chunks.size) {
            if (playedAny) main.post { onDone() } else main.post { onFallback() }
            return
        }

        val m = MediaPlayer()
        player = m
        try {
            m.setAudioAttributes(speechAttrs())
            m.setDataSource(translateUrl(chunks[index]))
            m.setOnPreparedListener { mp ->
                if (gen != generation) {
                    try {
                        mp.release()
                    } catch (_: Throwable) {
                    }
                } else {
                    main.post { onSpeaking(true) }
                    mp.start()
                }
            }
            m.setOnCompletionListener { mp ->
                safeRelease(mp, null)
                if (gen == generation) {
                    main.post { onSpeaking(false) }
                    playChunks(chunks, index + 1, true, onSpeaking, onDone, onFallback, gen)
                }
            }
            m.setOnErrorListener { mp, _, _ ->
                safeRelease(mp, null)
                if (gen == generation) {
                    if (!playedAny) {
                        // Ni un trozo sonó: caemos a la voz del sistema
                        main.post { onFallback() }
                    } else {
                        main.post {
                            onSpeaking(false)
                            onDone()
                        }
                    }
                }
                true
            }
            m.prepareAsync()
        } catch (t: Throwable) {
            Log.w(TAG, "No se pudo abrir la voz en la nube: $t")
            safeRelease(m, null)
            if (gen == generation) {
                if (!playedAny) main.post { onFallback() } else main.post { onDone() }
            }
        }
    }

    // ----------------------------------------------------------- Gemini TTS

    private fun geminiTts(text: String, key: String): File? =
        // Voz masculina y grave de Batman; si el modelo no la conoce, se
        // reintenta con la anterior antes de caer al TTS de Google.
        geminiTts(text, key, GEMINI_VOICE) ?: geminiTts(text, key, GEMINI_VOICE_FALLBACK)

    private fun geminiTts(text: String, key: String, voice: String): File? = try {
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
                                JSONObject().put("voiceName", voice)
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

    /** Parte el texto en trozos cortos (límite del TTS de Google: ~200 chars). */
    private fun chunkText(text: String, max: Int = 170): List<String> {
        val sentences = text.split(Regex("(?<=[.!?…])\\s+"))
        val out = mutableListOf<String>()
        var current = ""
        for (raw in sentences) {
            var piece = raw.trim()
            while (piece.length > max) {
                var cut = piece.lastIndexOf(' ', max)
                if (cut < 40) cut = max
                out.add(piece.substring(0, cut).trim())
                piece = piece.substring(cut).trim()
            }
            if (piece.isEmpty()) continue
            val candidate = if (current.isEmpty()) piece else "$current $piece"
            if (candidate.length > max) {
                if (current.isNotBlank()) out.add(current)
                current = piece
            } else {
                current = candidate
            }
        }
        if (current.isNotBlank()) out.add(current)
        return out.filter { it.isNotBlank() }
    }

    private fun translateUrl(text: String): String =
        "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=es&q=" +
            URLEncoder.encode(text, "UTF-8")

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
        if (file != null) file.delete()
        if (player === mp) player = null
    }

    private companion object {
        const val TAG = "NaturalVoice"
        const val GEMINI_TTS_URL =
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent"
        /** Voz masculina y grave (Batman); si falla, se usa la respaldaria. */
        const val GEMINI_VOICE = "Fenrir"
        const val GEMINI_VOICE_FALLBACK = "Kore"
        const val JSON_TYPE = "application/json"
        val SAMPLE_RATE = Regex("sample_rate=(\\d+)")
    }
}
