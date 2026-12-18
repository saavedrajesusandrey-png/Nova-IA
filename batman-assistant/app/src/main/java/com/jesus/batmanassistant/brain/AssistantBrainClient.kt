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
    private val model: String = BuildConfig.BRAIN_MODEL.ifBlank { "gemini-2.0-flash" },
    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .callTimeout(25, TimeUnit.SECONDS)
        .build()
) {

    /** Pregunta en lenguaje natural → respuesta corta para TTS. */
    suspend fun ask(question: String): String = withContext(Dispatchers.IO) {
        val key = apiKeyProvider().trim()
        if (key.isEmpty()) return@withContext NO_KEY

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
                    JSONArray().put(JSONObject().put("text", SYSTEM_PROMPT))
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
                if (!response.isSuccessful) return@withContext when (response.code) {
                    400, 403, 404 -> "La clave de búsqueda no es válida, señor."
                    429 -> "El servicio está saturado. Probemos en unos minutos."
                    else -> "No pude consultar la información ahora, señor."
                }

                val payload = response.body?.string().orEmpty()
                val text = extractText(payload)
                text.ifBlank { "No encontré una respuesta clara, señor." }
            }
        } catch (t: Throwable) {
            "No pude conectar con la búsqueda, señor. Verificá internet."
        }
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

    private companion object {
        const val NO_KEY =
            "Falta la clave de búsqueda, señor. Pegala en la app o en local.properties."

        val SYSTEM_PROMPT = """
            Eres "Batman Assistant", el asistente personal de Jesús.
            Reglas estrictas:
            - Respondé SIEMPRE en español neutro, tono elegante, firme y cortés.
            - Máximo 2 oraciones cortas (menos de 35 palabras), listas para leerse en voz alta.
            - Sin markdown, sin listas, sin emojis, sin saludos largos ni presentaciones.
            - Si la pregunta es sobre el teléfono (abrir apps, alarmas, linterna), responde breve.
            - Si no sabés algo, decilo en una frase clara y educada.
        """.trimIndent()
    }
}
