package com.jesus.batmanassistant.data

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Historial local de órdenes (comando escrito + respuesta hablada).
 * Se guarda en el almacenamiento privado del paquete: solo la app (y el
 * dueño, tras el desbloqueo biométrico) puede verlo.
 */
object CommandLog {

    private const val FILE = "batman_log.json"
    private const val MAX = 40

    data class Entry(val timeMillis: Long, val command: String, val response: String) {
        val hour: String
            get() = SimpleDateFormat("dd/MM/yyyy HH:mm", Locale.getDefault()).format(Date(timeMillis))
    }

    fun add(context: Context, command: String, response: String) {
        val list = read(context).toMutableList()
        list.add(0, Entry(System.currentTimeMillis(), command, response))
        write(context, list.take(MAX))
    }

    fun read(context: Context): List<Entry> {
        return try {
            val raw = context.filesDir.resolve(FILE).takeIf { it.exists() }?.readText().orEmpty()
            if (raw.isBlank()) return emptyList()
            val arr = JSONArray(raw)
            (0 until arr.length()).mapNotNull { i ->
                val o = arr.optJSONObject(i) ?: return@mapNotNull null
                Entry(
                    timeMillis = o.optLong("t"),
                    command = o.optString("c"),
                    response = o.optString("r")
                )
            }
        } catch (t: Throwable) {
            emptyList()
        }
    }

    fun clear(context: Context) {
        write(context, emptyList())
    }

    private fun write(context: Context, list: List<Entry>) {
        try {
            val arr = JSONArray()
            list.forEach {
                arr.put(JSONObject().put("t", it.timeMillis).put("c", it.command).put("r", it.response))
            }
            context.filesDir.resolve(FILE).writeText(arr.toString())
        } catch (t: Throwable) {
            // Si el disco falla, el historial es prescindible: no rompimos la voz.
        }
    }
}
