package com.jesus.batmanassistant.brain

import android.content.Context
import android.content.Intent
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.net.Uri
import android.provider.AlarmClock
import android.view.KeyEvent
import com.jesus.batmanassistant.voice.Greetings
import java.text.Normalizer
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

/**
 * Enruta la orden hablada. Orden de decisión (de más específica a más general):
 *
 *  1. Cortesía / hora / fecha            → respuesta local inmediata
 *  2. Linterna                           → CameraManager.setTorchMode
 *  3. Alarma y temporizador              → intents de reloj del sistema
 *  4. Llamadas y WhatsApp                → ACTION_DIAL / wa.me
 *  5. Abrir apps por nombre (con verbo)  → PackageManager
 *  6. Música y volumen                   → AudioManager / media keys
 *  7. Abrir apps por nombre (suelto)     → PackageManager
 *  8. Apagar el asistente                → detiene el servicio
 *  9. Todo lo demás                     → Gemini + Google Search (en vivo)
 *
 * Todas las respuestas son frases cortas, en español y pensadas para TTS.
 */
class CommandRouter(
    private val context: Context,
    private val brain: AssistantBrainClient
) {

    /** Resultado de una orden: lo que se habla + si hay que parar el servicio. */
    data class Result(val spoken: String, val stopService: Boolean = false)

    private var torchOn = false

    suspend fun route(raw: String): Result {
        val q = normalize(raw)
        if (q.isBlank()) return Result("No lo escuché, señor. Repita, por favor.")

        saludo(q)?.let { return it }
        horaFecha(q)?.let { return it }
        linterna(q)?.let { return it }
        alarma(q)?.let { return it }
        temporizador(q)?.let { return it }
        llamada(q)?.let { return it }
        whatsapp(q)?.let { return it }
        abrirApp(q, requireVerb = true)?.let { return it }
        musica(q)?.let { return it }
        volumen(q)?.let { return it }
        abrirApp(q, requireVerb = false)?.let { return it }
        apagar(q)?.let { return it }

        // Último recurso: consulta en vivo con búsqueda de Google vía Gemini
        return Result(brain.ask(raw.trim()))
    }

    // ---------------------------------------------------------------- 1. Cortesía
    private fun saludo(q: String): Result? {
        if (q.contains("gracias")) {
            val thanks = listOf("A su servicio, señor.", "Cuando quiera, señor.", "Para servirle.")
            return Result(thanks.random())
        }
        val greetings = listOf("hola", "buenos dias", "buenas tardes", "buenas noches", "que tal")
        return if (greetings.any { q == it || q.startsWith("$it ") || q.startsWith("$it batman") }) {
            Result(Greetings.reply())
        } else null
    }

    private fun horaFecha(q: String): Result? {
        val now = Calendar.getInstance()
        return when {
            q.contains("que hora") || q.contains("hora es") || q == "hora" -> {
                val h = now.get(Calendar.HOUR_OF_DAY)
                val m = now.get(Calendar.MINUTE)
                Result("Son las $h:${m.toString().padStart(2, '0')}, señor.")
            }
            q.contains("que dia") || q.contains("fecha es") || q.contains("fecha de hoy") -> {
                val sdf = SimpleDateFormat("EEEE d 'de' MMMM 'de' yyyy", Locale("es"))
                Result("Hoy es ${sdf.format(now.time)}, señor.")
            }
            else -> null
        }
    }

    // ------------------------------------------------------------- 2. Linterna
    private fun linterna(q: String): Result? {
        if (!q.contains("linterna") && !q.contains("antorcha")) return null

        val turnOff = listOf("apaga", "apague", "apagar", "apagalo", "apagues", "deten").any { q.contains(it) }
        val turnOn = listOf("enciende", "encender", "prende", "prend", "activa", "activar").any { q.contains(it) }
        val target = when {
            turnOff -> false
            turnOn -> true
            else -> !torchOn
        }

        return try {
            val cm = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
            val cameraId = cm.cameraIdList.firstOrNull {
                cm.getCameraCharacteristics(it).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
            }
                ?: return Result("Este teléfono no tiene linterna, señor.")
            cm.setTorchMode(cameraId, target)
            torchOn = target
            Result(if (target) "Linterna encendida, señor." else "Linterna apagada, señor.")
        } catch (se: SecurityException) {
            Result("Necesito el permiso de cámara para la linterna, señor.")
        } catch (t: Throwable) {
            Result("No pude operar la linterna, señor.")
        }
    }

    // --------------------------------------------------------- 3. Alarma / timer
    private fun alarma(q: String): Result? {
        if (!q.contains("alarma") && !q.contains("despiert") && !q.contains("despertador")) return null

        val match = TIME_REGEX.find(q)
            ?: return Result("¿A qué hora pongo la alarma, señor?")

        val hour = match.groupValues[1].toIntOrNull() ?: return Result("No entendí la hora, señor.")
        val minute = match.groupValues[2].takeIf { it.isNotBlank() }?.toIntOrNull()
            ?: if (q.contains("y media")) 30 else 0

        if (hour > 23 || minute > 59) return Result("Esa hora no existe, señor.")

        val intent = Intent(AlarmClock.ACTION_SET_ALARM)
            .putExtra(AlarmClock.EXTRA_HOUR, hour)
            .putExtra(AlarmClock.EXTRA_MINUTES, minute)
            .putExtra(AlarmClock.EXTRA_MESSAGE, "Alarma de Batman")
            .putExtra(AlarmClock.EXTRA_SKIP_UI, true)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        return try {
            context.startActivity(intent)
            Result("Alarma puesta a las $hour:${minute.toString().padStart(2, '0')}, señor.")
        } catch (t: Throwable) {
            Result("No pude abrir la aplicación de reloj, señor.")
        }
    }

    private fun temporizador(q: String): Result? {
        val isTimer = listOf("temporizador", "cronometro", "cuenta atras", "timer")
            .any { q.contains(it) }
        if (!isTimer) return null

        val match = DURATION_REGEX.find(q)
            ?: return Result("¿De cuánto tiempo el temporizador, señor?")

        val n = match.groupValues[1].toIntOrNull() ?: return Result("No entendí la duración, señor.")
        val unit = match.groupValues[2]
        val seconds = when {
            unit.startsWith("h") -> n * 3600
            unit.startsWith("m") -> n * 60
            else -> n
        }
        if (seconds <= 0) return Result("Esa duración no sirve, señor.")

        val intent = Intent(AlarmClock.ACTION_SET_TIMER)
            .putExtra(AlarmClock.EXTRA_LENGTH, seconds)
            .putExtra(AlarmClock.EXTRA_MESSAGE, "Temporizador de Batman")
            .putExtra(AlarmClock.EXTRA_SKIP_UI, true)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        return try {
            context.startActivity(intent)
            Result("Temporizador de ${durationText(seconds)}, señor.")
        } catch (t: Throwable) {
            Result("No pude abrir la aplicación de reloj, señor.")
        }
    }

    // ----------------------------------------------------- 4. Llamada / WhatsApp
    private fun llamada(q: String): Result? {
        if (!q.contains("llam") && !q.contains("marcar") && !q.contains("marca ")) return null

        val number = PHONE_REGEX.find(q)?.groupValues?.get(1)
            ?: return Result("Necesito el número, señor. Dígalo completo.")

        val intent = Intent(Intent.ACTION_DIAL, Uri.parse("tel:$number"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        return try {
            context.startActivity(intent)
            Result("Marcando $number, señor.")
        } catch (t: Throwable) {
            Result("No pude abrir el marcador, señor.")
        }
    }

    private fun whatsapp(q: String): Result? {
        val mentions = listOf("whatsapp", "wsp", "wasap", "whats").any { q.contains(it) }
        if (!mentions) return null

        val number = WA_REGEX.find(q)?.groupValues?.get(1)?.filter { it.isDigit() }
        if (number != null) {
            val intent = Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/$number"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            return try {
                context.startActivity(intent)
                Result("Abriendo WhatsApp con $number, señor.")
            } catch (t: Throwable) {
                Result("No pude abrir WhatsApp, señor.")
            }
        }

        return if (launchApp(WHATSAPP_PACKAGES)) Result("Abriendo WhatsApp, señor.")
        else Result("No encuentro WhatsApp en este teléfono, señor.")
    }

    // ------------------------------------------------------------- 5. Apps
    private fun abrirApp(q: String, requireVerb: Boolean): Result? {
        if (requireVerb && OPEN_VERBS.none { q.contains(it) }) return null

        val entry = APPS.entries.firstOrNull { (alias, _) -> q.contains(alias) } ?: return null
        return if (launchApp(entry.value)) Result("Abriendo ${entry.key}, señor.")
        else Result("No encuentro ${entry.key} en este teléfono, señor.")
    }

    /** Lanza el intent de la primera instalada de la lista. */
    private fun launchApp(packages: List<String>): Boolean {
        val pm = context.packageManager

        for (pkg in packages) {
            val intent = pm.getLaunchIntentForPackage(pkg) ?: continue
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            return try {
                context.startActivity(intent)
                true
            } catch (t: Throwable) {
                false
            }
        }

        // Respaldo: buscar entre las activities lanzables (visibilidad de paquetes
        // habilitada por el <queries> del manifest).
        return try {
            val main = Intent(Intent.ACTION_MAIN, null).addCategory(Intent.CATEGORY_LAUNCHER)
            val handlers = pm.queryIntentActivities(main, 0)
            val wanted = packages.first().substringAfterLast('.').lowercase(Locale("es"))
            val hit = handlers.firstOrNull {
                it.activityInfo?.packageName?.lowercase(Locale("es"))?.contains(wanted) == true ||
                    it.activityInfo?.name?.lowercase(Locale("es"))?.contains(wanted) == true
            } ?: return false

            val intent = Intent(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_LAUNCHER)
                .setClassName(hit.activityInfo.packageName, hit.activityInfo.name)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            true
        } catch (t: Throwable) {
            false
        }
    }

    // --------------------------------------------------- 6. Música y volumen
    private fun musica(q: String): Result? {
        val key = when {
            listOf("siguiente", "siguiente cancion", "pasa la cancion", "proxima cancion")
                .any { q.contains(it) } -> KeyEvent.KEYCODE_MEDIA_NEXT

            listOf("anterior", "cancion anterior", "vuelve la cancion")
                .any { q.contains(it) } -> KeyEvent.KEYCODE_MEDIA_PREVIOUS

            listOf("pausa", "pausar", "para la musica", "para la cancion", "deten la musica")
                .any { q.contains(it) } -> KeyEvent.KEYCODE_MEDIA_PAUSE

            listOf(
                "reproduce", "reproducir", "reanuda", "continua la musica",
                "sigue la musica", "pon la musica", "pon musica", "da play"
            ).any { q.contains(it) } -> KeyEvent.KEYCODE_MEDIA_PLAY

            else -> return null
        }

        val spoken = when (key) {
            KeyEvent.KEYCODE_MEDIA_NEXT -> "Siguiente canción, señor."
            KeyEvent.KEYCODE_MEDIA_PREVIOUS -> "Canción anterior, señor."
            KeyEvent.KEYCODE_MEDIA_PAUSE -> "Música en pausa, señor."
            else -> "Reproduciendo música, señor."
        }

        return try {
            val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, key))
            am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, key))
            Result(spoken)
        } catch (t: Throwable) {
            Result("No pude controlar la música, señor.")
        }
    }

    private fun volumen(q: String): Result? {
        val up = listOf(
            "sube el volumen", "sube volumen", "subi el volumen",
            "aumenta el volumen", "mas volumen"
        ).any { q.contains(it) }
        val down = listOf(
            "baja el volumen", "baja volumen", "baja la musica",
            "reduce el volumen", "menos volumen"
        ).any { q.contains(it) }
        if (!up && !down) return null

        return try {
            val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val direction = if (up) AudioManager.ADJUST_RAISE else AudioManager.ADJUST_LOWER
            am.adjustStreamVolume(AudioManager.STREAM_MUSIC, direction, 0)
            Result(if (up) "Subiendo el volumen, señor." else "Bajando el volumen, señor.")
        } catch (t: Throwable) {
            Result("No pude ajustar el volumen, señor.")
        }
    }

    // ------------------------------------------------------- 8. Apagar asistente
    private fun apagar(q: String): Result? {
        val farewell = q == "adios" || q == "chao" ||
            q.contains("hasta luego") || q.contains("eso es todo") ||
            q.contains("apaga el asistente") || q.contains("apaga batman") ||
            q.contains("apagalo") || q.contains("detente batman")
        return if (farewell) Result("Hasta luego, señor.", stopService = true) else null
    }

    // -------------------------------------------------------------- utilidades
    private fun normalize(text: String): String {
        val lower = text.lowercase(Locale("es"))
        val noAccents = Normalizer.normalize(lower, Normalizer.Form.NFD)
            .replace(Regex("\\p{M}"), "")
        return noAccents
            .replace(Regex("[!,¿¡;]"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()
    }

    private fun durationText(seconds: Int): String = when {
        seconds % 3600 == 0 && seconds >= 3600 -> "${seconds / 3600} hora(s)"
        seconds % 60 == 0 -> "${seconds / 60} minuto(s)"
        else -> "$seconds segundos"
    }

    private companion object {
        val TIME_REGEX = Regex("(?:a las |para las )?(\\d{1,2})(?:[:.]([0-5]\\d))?")
        val DURATION_REGEX = Regex("(\\d{1,3})\\s*(horas?|hrs?|minutos?|mins?|segundos?|segs?)")
        val PHONE_REGEX = Regex("(?:llam|marc)\\w*.{0,20}?(\\+?\\d[\\d\\s\\-]{5,}\\d)")
        val WA_REGEX = Regex("(?:whatsapp|wsp|wasap|whats)\\w*.{0,25}?(\\+?\\d{7,15})")

        val OPEN_VERBS = listOf(
            "abre", "abrir", "abrimos", "abrime", "abrete", "lanza",
            "inicia", "ejecuta", "ve a"
        )

        val WHATSAPP_PACKAGES = listOf("com.whatsapp", "com.whatsapp.w4b")

        /** Alias (normalizados) → paquetes reales. */
        val APPS: Map<String, List<String>> = linkedMapOf(
            "whatsapp" to WHATSAPP_PACKAGES,
            "youtube" to listOf("com.google.android.youtube"),
            "spotify" to listOf("com.spotify.music"),
            "camara" to listOf(
                "com.android.camera", "com.android.camera2",
                "com.google.android.GoogleCamera", "com.sec.android.app.camera",
                "com.huawei.camera"
            ),
            "configuracion" to listOf("com.android.settings"),
            "ajustes" to listOf("com.android.settings"),
            "telegram" to listOf("org.telegram.messenger", "org.telegram.messenger.web"),
            "gmail" to listOf("com.google.android.gm"),
            "correo" to listOf("com.google.android.gm"),
            "maps" to listOf("com.google.android.apps.maps"),
            "mapas" to listOf("com.google.android.apps.maps"),
            "chrome" to listOf("com.android.chrome", "com.google.android.apps.chrome"),
            "navegador" to listOf(
                "com.android.chrome", "org.mozilla.firefox", "com.microsoft.emmx"
            ),
            "galeria" to listOf("com.android.gallery3d", "com.google.android.apps.photos"),
            "fotos" to listOf("com.google.android.apps.photos"),
            "calculadora" to listOf("com.android.calculator2", "com.google.android.calculator"),
            "reloj" to listOf("com.android.deskclock", "com.google.android.deskclock"),
            "alarma" to listOf("com.android.deskclock", "com.google.android.deskclock"),
            "calendario" to listOf("com.google.android.calendar", "com.android.calendar"),
            "contactos" to listOf("com.android.contacts", "com.google.android.contacts"),
            "facebook" to listOf("com.facebook.katana"),
            "instagram" to listOf("com.instagram.android"),
            "tiktok" to listOf("com.zhiliaoapp.musically"),
            "netflix" to listOf("com.netflix.mediaclient"),
            "drive" to listOf("com.google.android.apps.docs"),
            "play store" to listOf("com.android.vending"),
            "tienda" to listOf("com.android.vending")
        )
    }
}
