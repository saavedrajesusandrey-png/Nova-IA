package com.jesus.batmanassistant.brain

import com.jesus.batmanassistant.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Cliente HTTP del "cerebro": Gemini API con **Google Search Grounding**
 * para consultas en vivo (clima, noticias, horarios, curiosidades…).
 *
 * - La API key viene de `SecureStore` (guardada en la app) o de
 *   `BuildConfig.BRAIN_API_KEY` (inyectada desde `local.properties`).
 * - Las respuestas se piden cortas y naturales, pensadas para leerse en voz.
 * - Si no hay clave o falla la red, devuelve un mensaje de vuelta corto:
 *   nunca lanza excepciones hacia el servicio.
 */
class AssistantBrainClient(
    private val apiKeyProvider: () -> String = { BuildConfig.BRAIN_API_KEY },
    private val userNameProvider: () -> String = { "" },
    private val model: String = BuildConfig.BRAIN_MODEL.ifBlank { "gemini-3.8-flash" },
    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .callTimeout(25, TimeUnit.SECONDS)
        .build()
) {

    /** Pregunta en lenguaje natural → respuesta corta para TTS. */
    suspend fun ask(question: String): String = withContext(Dispatchers.IO) {
        val key = apiKeyProvider().trim()
        if (key.isEmpty()) {
            // Sin clave de Gemini: se contesta con la respuesta instantánea
            // de DuckDuckGo (gratis y sin clave) para que siempre haya
            // una respuesta hablada; si tampoco hay, se pide la clave.
            ddgAnswer(question)?.let { return@withContext it }
            return@withContext NO_KEY
        }

        val url = "https://generativelanguage.googleapis.com/v1beta/models/$model:generateContent"

        val body = JSONObject().apply {
            put(
                "contents",
                JSONArray().put(
                    JSONObject().put(
                        "parts",
                        JSONArray().put(JSONObject().put("text", question))
                    )
                )
            )
            put(
                "systemInstruction",
                JSONObject().put(
                    "parts",
                    JSONArray().put(JSONObject().put("text", systemPrompt()))
                )
            )
            // Búsqueda en vivo de Google dentro de Gemini
            put("tools", JSONArray().put(JSONObject().put("googleSearch", JSONObject())))
            put(
                "generationConfig",
                JSONObject().put("maxOutputTokens", 220).put("temperature", 0.6)
            )
        }

        val request = Request.Builder()
            .url(url)
            .addHeader("x-goog-api-key", key)
            .addHeader("Content-Type", "application/json")
            .post(body.toString().toRequestBody("application/json".toMediaType()))
            .build()

        try {
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) {
                    // 400/403/404 suele ser la clave o el modelo: antes de
                    // rendirse se intenta la respuesta gratis de DuckDuckGo.
                    if (response.code in intArrayOf(400, 403, 404)) {
                        ddgAnswer(question)?.let { return@withContext it }
                    }
                    return@withContext when (response.code) {
                        400, 403, 404 -> KEY_ERROR
                        429 -> "El servicio está saturado. Probemos en unos minutos."
                        else -> "No pude consultar la información ahora."
                    }
                }

                val payload = response.body?.string().orEmpty()
                val text = extractText(payload)
                text.ifBlank { "No encontré una respuesta clara." }
            }
        } catch (t: Throwable) {
            "No pude conectar con la búsqueda. Verificá internet."
        }
    }

    /**
     * Respuesta instantánea sin clave (DuckDuckGo / Wikipedia): sirve para
     * contestar «¿qué es X?», «¿quién es Y?»… cuando no hay clave Gemini.
     */
    private fun ddgAnswer(question: String): String? = try {
        val url = "https://api.duckduckgo.com/?q=" +
            java.net.URLEncoder.encode(question, "UTF-8") +
            "&format=json&no_html=1&skip_disambig=1"
        val request = Request.Builder()
            .url(url)
            .header("User-Agent", "BatmanAssistant/1.2")
            .build()

        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) return@use null
            val root = JSONObject(response.body?.string() ?: return@use null)
            val text = listOf(root.optString("Answer"), root.optString("AbstractText"))
                .firstOrNull { it.isNotBlank() }
                ?: root.optString("Definition").takeIf { it.isNotBlank() }
                ?: root.optJSONArray("RelatedTopics")?.optJSONObject(0)?.optString("Text")
                    .takeIf { !it.isNullOrBlank() }
                ?: return@use null
            tidyAnswer(text)
        }
    } catch (t: Throwable) {
        null
    }

    /** Deja la respuesta lista para TTS: dos frases y ~220 caracteres. */
    private fun tidyAnswer(text: String): String {
        val clean = text.replace(Regex("\\s+"), " ").trim()
        val twoSentences = clean.split(Regex("(?<=[.!?])\\s+")).take(2).joinToString(" ")
        if (twoSentences.length <= 220) return twoSentences
        val cut = twoSentences.lastIndexOf(' ', 217)
        return (if (cut > 60) twoSentences.take(cut) else twoSentences.take(217))
            .trimEnd() + "…"
    }

    /** Extrae el texto de los candidatos (soporta varias partes). */
    private fun extractText(payload: String): String = try {
        val root = JSONObject(payload)
        val candidate = root.optJSONArray("candidates")?.optJSONObject(0) ?: return ""
        val parts = candidate.optJSONObject("content")?.optJSONArray("parts") ?: return ""
        (0 until parts.length())
            .mapNotNull { i -> parts.optJSONObject(i)?.optString("text") }
            .filter { it.isNotBlank() }
            .joinToString(" ")
            .trim()
    } catch (t: Throwable) {
        ""
    }

    /**
     * Instrucción de sistema para esta consulta: si el usuario cargó su
     * nombre en la app, el cerebro lo sabe y puede tratarlo por su nombre.
     */
    private fun systemPrompt(): String {
        val name = userNameProvider().trim()
        if (name.isEmpty()) return SYSTEM_PROMPT
        return "$SYSTEM_PROMPT\n- La persona se llama $name: usá su nombre " +
            "cuando quede natural (nunca «señor»)."
    }

    private companion object {
        const val NO_KEY =
            "Falta la clave de búsqueda. Agregala en la app para activar las consultas."
        const val KEY_ERROR =
            "No pude consultar con esa clave. Revisala en la app."

        val SYSTEM_PROMPT = """
            Eres "Batman Assistant", el asistente personal de quien te habla.
            Reglas estrictas:
            - Respondé SIEMPRE en español neutro, tono elegante, firme y cortés.
            - Nunca uses la palabra "señor": tratá a la persona por su nombre
              solo si la frase queda natural; si no, hablá sin apodo.
            - Máximo 2 oraciones cortas (menos de 35 palabras), listas para leerse en voz alta.
            - Sin markdown, sin listas, sin emojis, sin saludos largos ni presentaciones.
            - Si la pregunta es sobre el teléfono (abrir apps, alarmas, linterna), responde breve.
            - Si no sabés algo, decilo en una frase clara y educada.
        """.trimIndent()
    }
}
