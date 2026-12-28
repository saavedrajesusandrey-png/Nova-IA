package com.jesus.batmanassistant.brain

import android.content.Context
import android.content.Intent
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.net.Uri
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.GLES20
import android.provider.AlarmClock
import android.view.KeyEvent
import com.jesus.batmanassistant.data.AppPrefs
import com.jesus.batmanassistant.voice.Greetings
import java.text.Normalizer
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

/**
 * Enruta la orden hablada. Orden de decisión (de más específica a más general):
 *
 *  1. Cortesía / hora / fecha            → respuesta local inmediata
 *  2. Charla y envío de mensajes         → personas / WhatsApp
 *  3. Linterna, alarma y temporizador    → CameraManager / intents de reloj
 *  4. Llamadas y WhatsApp                → ACTION_DIAL / wa.me
 *  5. Google («busca…»)                  → la app de Google; las **preguntas**
 *     («¿qué es…?») siguen de largo y se contestan con el cerebro
 *  6. Mensajes, hardware y dispositivo    → intents / AudioManager / sensor
 *  7. Abrir apps (con verbo) y música     → PackageManager / media keys
 *  8. Volumen y abrir apps (suelto)       → AudioManager / PackageManager
 *  9. Apagar el asistente                → detiene el servicio
 * 10. Todo lo demás                     → Gemini + Google Search (en vivo)
 *
 * Todas las respuestas son frases cortas, en español y pensadas para TTS.
 */
class CommandRouter(
    private val context: Context,
    private val brain: AssistantBrainClient
) {

    /** Resultado de una orden: lo que se habla + si hay que parar el servicio.
     *
     *  [isAction] marca las órdenes que **solo ejecutan** (abrir apps,
     *  linterna, enviar mensajes…): con el ajuste «confirmar acciones»
     *  apagado se ejecutan **sin hablar**, solo con vibración. */
    data class Result(
        val spoken: String,
        val stopService: Boolean = false,
        val isAction: Boolean = false
    )

    /** Marca un resultado como pura acción (se puede ejecutar en silencio). */
    private fun Result.act(): Result = copy(isAction = true)

    private var torchOn = false

    suspend fun route(raw: String): Result {
        val result = routeCommand(raw)
        // Se dirige al usuario por su nombre (o sin apodo si aún no lo cargó)
        return result.copy(spoken = address(result.spoken))
    }

    private suspend fun routeCommand(raw: String): Result {
        val q = normalize(raw)
        if (q.isBlank()) return Result("No lo escuché. Repita, por favor.")

        saludo(q)?.let { return it }
        horaFecha(q)?.let { return it }
        chatPersona(raw)?.let { return it.act() }
        enviarMensaje(raw)?.let { return it.act() }
        linterna(q)?.let { return it.act() }
        alarma(q)?.let { return it.act() }
        temporizador(q)?.let { return it.act() }
        llamada(q)?.let { return it.act() }
        whatsapp(q)?.let { return it.act() }
        google(q)?.let { return it.act() }
        mensajes(q)?.let { return it.act() }
        hardware(q)?.let { return it }
        dispositivo(q)?.let { return it }
        abrirApp(q, requireVerb = true)?.let { return it.act() }
        musica(q)?.let { return it.act() }
        volumen(q)?.let { return it.act() }
        abrirApp(q, requireVerb = false)?.let { return it.act() }
        apagar(q)?.let { return it }

        // Último recurso: consulta en vivo con búsqueda de Google vía Gemini
        return Result(brain.ask(raw.trim()))
    }

    /**
     * Cambia «señor» por **el nombre que cargó el usuario** en la app
     * («Son las 14:30, Jesús»). Si todavía no cargó ninguno, se quita el
     * apodo y la frase queda natural («Son las 14:30»).
     */
    private fun address(text: String): String {
        val name = AppPrefs(context).userName
        val replaced = if (name.isEmpty()) {
            text.replace(SEIGNOR_REGEX, "")
        } else {
            text.replace(SEIGNOR_REGEX, ", $name")
        }
        return replaced
            .replace(Regex("\\s+"), " ")
            .replace(Regex(" +([.,;:!?])"), "$1")
            .trim()
    }

    // ---------------------------------------------------------------- 1. Cortesía
    private fun saludo(q: String): Result? {
        if (q.contains("gracias")) {
            // «gracias, ¿qué hora es?» no puede comerse la orden: si después
            // de la cortesía queda un comando conocido, se deja pasar.
            val rest = q.substringAfter("gracias").trim()
            if (rest.isNotEmpty() && REST_OF_COMMAND_REGEX.containsMatchIn(rest)) return null
            val thanks = listOf("A su servicio.", "Cuando quiera.", "Para servirle.")
            return Result(thanks.random())
        }
        val greetings = listOf("hola", "buenos dias", "buenas tardes", "buenas noches", "que tal")
        val hit = greetings.firstOrNull { q == it || q.startsWith("$it ") || q.startsWith("$it batman") }
            ?: return null
        // «buenas noches, ¿qué hora es?» → el saludo no debe tapar la orden:
        // si después del saludo queda una pregunta u orden conocida, se
        // deja pasar para que la responda el handler que corresponde.
        val rest = q.removePrefix(hit).trim()
        if (rest.isNotEmpty() && REST_OF_COMMAND_REGEX.containsMatchIn(rest)) return null
        return Result(Greetings.reply(AppPrefs(context).userName))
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

    // ---------------------------------------- 3b. Chat / mensaje a contacto
    /**
     * Abre la conversación con cualquier persona: «abre el chat de Yuli»,
     * «chat con Yuli», «escribe a Yuli».
     */
    private fun chatPersona(raw: String): Result? {
        val q = raw.lowercase(Locale("es"))
        val qFlat = deaccent(q)   // «conversación» → «conversacion»
        val wantsChat = listOf("chat", "conversacion", "chatear", "chatea", "hablar con")
            .any { qFlat.contains(it) }
        if (!wantsChat) return null

        val name = CHAT_NAME_REGEX.find(q)?.groupValues?.get(1)?.let(::cleanName)
            ?: return null
        if (name.length < 3) return null

        // «abre el chat de whatsapp» → la app, no un contacto guardado
        if (listOf("whatsapp", "wsp", "wasap", "whats").any { name.contains(it) }) {
            return if (launchApp(WHATSAPP_PACKAGES)) Result("Abriendo WhatsApp.")
            else Result("No encuentro WhatsApp en este teléfono.")
        }
        return openChatWith(name)
    }

    /**
     * Envía un mensaje de WhatsApp con el **texto dictado**:
     * «envia mensaje a Yuli diciendo ok, hola» → abre el chat con el texto
     * ya escrito (WhatsApp no deja enviarlo sin tocar «enviar», por
     * seguridad del sistema).
     */
    private fun enviarMensaje(raw: String): Result? {
        val q = raw.lowercase(Locale("es"))
        // Verbos con o sin tilde: «envía» y «envia» deben matchear igual.
        val qFlat = deaccent(q)
        if (SEND_VERBS.none { qFlat.contains(it) }) return null

        // 1) Con texto dictado: «…diciendo ok hola», «…que diga hola»
        MESSAGE_TEXT_REGEX.find(q)?.let { m ->
            val content = m.groupValues[1].trim().trim('.', ',', ';', ' ', '\n')
            if (content.isNotEmpty()) {
                val left = q.substring(0, m.range.first)
                // El nombre se conserva con tildes: así «María» matchea el
                // contacto guardado con tilde.
                val name = SEND_NAME_REGEX.find(left)?.groupValues?.get(1)
                    ?.let(::cleanName).orEmpty()
                if (name.length >= 2) return openWhatsappWithText(name, content)
            }
        }

        // 2) Sin texto dictado: solo abre el chat («envia mensaje a Yuli»)
        val nameOnly = SEND_NAME_REGEX.find(q)?.groupValues?.get(1)
            ?.let(::cleanName).orEmpty()
        if (nameOnly.length >= 3) return openChatWith(nameOnly)

        return null
    }

    /** Quita tildes y «ñ»→«n» para comparar palabras sin importar acentos. */
    private fun deaccent(text: String): String =
        Normalizer.normalize(text, Normalizer.Form.NFD)
            .replace(Regex("\\p{M}"), "")
            .replace("ñ", "n")

    /** Limpia el nombre capturado: quita «en whatsapp», «por favor», etc. */
    private fun cleanName(raw: String): String = raw
        .replace(CONTACT_TAIL_REGEX, " ")
        .replace(Regex("\\s+(por favor|plis|ya|ahora|gracias|amigo|mi amor)\\s*$"), " ")
        .replace(Regex("\\s+"), " ")
        .trim()

    /** Abre la conversación de WhatsApp con [name] (busca el teléfono). */
    private fun openChatWith(name: String): Result {
        if (!whatsappInstalled()) return Result("No encuentro WhatsApp en este teléfono.")
        val digits = findContactNumber(name)?.filter { it.isDigit() }.orEmpty()
        if (digits.isEmpty()) return Result("No encuentro a $name en tus contactos.")
        return try {
            context.startActivity(
                Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/$digits"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
            Result("Abriendo el chat de $name.")
        } catch (t: Throwable) {
            Result("No pude abrir el chat de $name.")
        }
    }

    /** Abre WhatsApp con el mensaje de [content] ya escrito para [name]. */
    private fun openWhatsappWithText(name: String, content: String): Result {
        if (!whatsappInstalled()) return Result("No encuentro WhatsApp en este teléfono.")
        val digits = findContactNumber(name)?.filter { it.isDigit() }.orEmpty()
        if (digits.isEmpty()) return Result("No encuentro a $name en tus contactos.")
        return try {
            val url = "https://wa.me/$digits?text=" +
                java.net.URLEncoder.encode(content, "UTF-8")
            context.startActivity(
                Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
            Result("Mensaje escrito para $name en WhatsApp: toca «enviar».")
        } catch (t: Throwable) {
            Result("No pude abrir WhatsApp con $name.")
        }
    }

    /** ¿Está instalado WhatsApp (o WhatsApp Business)? */
    private fun whatsappInstalled(): Boolean = WHATSAPP_PACKAGES.any { pkg ->
        try {
            context.packageManager.getLaunchIntentForPackage(pkg) != null
        } catch (t: Throwable) {
            false
        }
    }

    // ----------------------------------------------------- 4. Llamada / WhatsApp
    private fun llamada(q: String): Result? {
        if (!q.contains("llam") && !q.contains("marcar") && !q.contains("marca ")) return null

        // Número hablado («llamá al 300 555 1234») o contacto guardado
        // («llamá a María» → busca el teléfono en tus contactos).
        val spokenNumber = PHONE_REGEX.find(q)?.groupValues?.get(1)
        val who: String
        val number: String

        if (spokenNumber != null) {
            number = spokenNumber
            who = spokenNumber
        } else {
            val name = CALL_NAME_REGEX.find(q)?.groupValues?.get(1)?.trim().orEmpty()
            if (name.length < 3) {
                return Result("Necesito el número, señor. Dígalo completo.")
            }
            number = findContactNumber(name)
                ?: return Result("No encuentro a $name en tus contactos.")
            who = name
        }

        // Con permiso marca directo; sin él, abre el marcador con el número.
        val direct = context.checkSelfPermission(android.Manifest.permission.CALL_PHONE) ==
            android.content.pm.PackageManager.PERMISSION_GRANTED

        val intent = Intent(if (direct) Intent.ACTION_CALL else Intent.ACTION_DIAL, Uri.parse("tel:$number"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        // Sin «señor»: al dirigirse por el nombre, el contacto/llamado no
        // debe sonar como si llevara también el nombre del usuario.
        return try {
            context.startActivity(intent)
            if (direct) Result("Llamando a $who.")
            else Result("Abriendo el marcador para $who.")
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
                Result("Abriendo WhatsApp con $number.")
            } catch (t: Throwable) {
                Result("No pude abrir WhatsApp, señor.")
            }
        }

        // «escribe a María en WhatsApp» → contacto guardado
        whatsappContacto(q)?.let { return it }

        return if (launchApp(WHATSAPP_PACKAGES)) Result("Abriendo WhatsApp, señor.")
        else Result("No encuentro WhatsApp en este teléfono, señor.")
    }

    /** WhatsApp con un contacto guardado: «escribe a María en WhatsApp». */
    private fun whatsappContacto(q: String): Result? {
        val mentions = listOf("whatsapp", "wsp", "wasap", "whats").any { q.contains(it) }
        if (!mentions) return null

        val raw = CONTACT_NAME_REGEX.find(q)?.groupValues?.get(1) ?: return null
        // Quita lo que vaya después del nombre («en whatsapp», «por wsp»…)
        val name = CONTACT_TAIL_REGEX.replace(raw, " ")
            .replace(Regex("\\s+"), " ")
            .trim()
        if (name.length < 3) return null

        val number = findContactNumber(name)
            ?: return Result("No encuentro a $name en tus contactos.")

        val intent = Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/$number"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return try {
            context.startActivity(intent)
            Result("Abriendo WhatsApp con $name.")
        } catch (t: Throwable) {
            Result("No pude abrir WhatsApp con $name.")
        }
    }

    /** Busca el teléfono de un contacto (READ_CONTACTS). */
    private fun findContactNumber(name: String): String? {
        if (context.checkSelfPermission(android.Manifest.permission.READ_CONTACTS)
            != android.content.pm.PackageManager.PERMISSION_GRANTED
        ) return null

        return try {
            val uri = android.provider.ContactsContract.CommonDataKinds.Phone.CONTENT_URI
            val projection = arrayOf(
                android.provider.ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                android.provider.ContactsContract.CommonDataKinds.Phone.NUMBER
            )
            val selection =
                "${android.provider.ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} LIKE ?"
            val args = arrayOf("%$name%")

            context.contentResolver.query(uri, projection, selection, args, null)?.use { c ->
                val nameCol = c.getColumnIndex(projection[0])
                val numCol = c.getColumnIndex(projection[1])
                val wanted = deaccent(name.lowercase(Locale("es")))
                var best: String? = null
                while (c.moveToNext()) {
                    val display = c.getString(nameCol) ?: continue
                    // Se compara sin tildes: «María» encuentra «maria».
                    val dn = deaccent(display.lowercase(Locale("es")))
                    val num = c.getString(numCol)?.filter { it.isDigit() || it == '+' }
                        ?: continue
                    // Coincidencia exacta, que empiece el nombre completo
                    // («Juan Pérez» → «Juan Pérez García») o que empiece una
                    // palabra («llama a Juana» → «Juana Pérez»): así **nunca**
                    // se toma el primer contacto del listado a medias.
                    if (dn == wanted || dn.startsWith(wanted) ||
                        dn.split(' ').any { it.startsWith(wanted) }
                    ) {
                        best = num
                        if (dn == wanted) break
                    }
                }
                best
            }
        } catch (t: Throwable) {
            null
        }
    }

    // ------------------------------------------------------------ 5. Google
    private fun google(q: String): Result? {
        val isSearch = listOf("busca", "buscar", "investiga")
            .any { q.contains(it) }
        val isGoogle = q.contains("google")
        if (!isGoogle && !isSearch) return null

        // Una pregunta («¿qué es el bitcoin?», «¿quién es…?») se **contesta**
        // con el cerebro: no se abre la app de Google ni se pierde la consulta.
        if (QUESTION_PREFIXES.any { q.startsWith(it) }) return null

        // Consulta: se quita el verbo y la palabra «google»
        val query = GOOGLE_STRIP_REGEX.replace(q, " ")
            .replace(Regex("\\s+"), " ")
            .trim()

        val launchGoogle = context.packageManager
            .getLaunchIntentForPackage("com.google.android.googlequicksearchbox")
            ?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        val intent = when {
            query.isNotEmpty() -> Intent("android.intent.action.WEB_SEARCH")
                .putExtra("query", query)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            launchGoogle != null -> launchGoogle
            else -> Intent(Intent.ACTION_VIEW, Uri.parse("https://www.google.com"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }

        return try {
            context.startActivity(intent)
            if (query.isNotEmpty()) Result("Buscando $query en Google, señor.")
            else Result("Abriendo Google, señor.")
        } catch (t: Throwable) {
            // Respaldo: navegador con la búsqueda (o la portada de Google)
            try {
                val url = if (query.isNotEmpty()) {
                    "https://www.google.com/search?q=" +
                        java.net.URLEncoder.encode(query, "UTF-8")
                } else {
                    "https://www.google.com"
                }
                context.startActivity(
                    Intent(Intent.ACTION_VIEW, Uri.parse(url))
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
                if (query.isNotEmpty()) Result("Buscando $query en Google, señor.")
                else Result("Abriendo Google, señor.")
            } catch (t2: Throwable) {
                Result("No pude abrir Google, señor.")
            }
        }
    }

    // --------------------------------------------------------- 6. Mensajes
    private fun mensajes(q: String): Result? {
        val isSms = listOf("mensaje", "mensajes", "sms", "texto", "chatea", "escribe un mensaje")
            .any { q.contains(it) }
        if (!isSms) return null
        // «escribe a X en whatsapp» lo resuelve whatsappContacto (arriba)
        if (CONTACT_NAME_REGEX.containsMatchIn(q) &&
            listOf("whatsapp", "wsp", "wasap", "whats").any { q.contains(it) }
        ) return null

        return if (launchApp(SMS_PACKAGES)) Result("Abriendo mensajes, señor.")
        else Result("No encuentro la aplicación de mensajes, señor.")
    }

    // ---------------------------------------------------- 7. Estado del equipo
    /**
     * Estado del teléfono para preguntas tipo *«¿cómo está la GPU?»*,
     * *«¿cuánto está calientando?»* o *«¿cuánta RAM libre me queda?»*
     * (muy usadas mientras se juega).
     *
     * Android **no deja leer el uso en % de la GPU** sin root, así que se
     * responde con todo lo que sí se puede medir: modelo de GPU, temperatura,
     * batería, RAM libre y núcleos de CPU.
     */
    private fun hardware(q: String): Result? {
        val wantsGpu = mentions(q, "gpu", "grafica", "grafico", "adreno", "mali")
        val wantsTemp = mentions(q, "temperatura", "calienta", "calor", "grados", "tapa")
        val wantsRam = mentions(q, "ram", "memoria")
        val wantsCpu = mentions(q, "cpu", "procesador", "nucleo", "rendimiento")
        if (!wantsGpu && !wantsTemp && !wantsRam && !wantsCpu) return null

        val wantsUsage = mentions(
            q, "uso", "usando", "porcentaje", "carga",
            "cuanto esta", "cuanto uso", "cuanto va", "en cuanto"
        )

        val parts = mutableListOf<String>()

        if (wantsGpu) {
            val gpu = gpuModel()
            parts += if (gpu.isNotBlank()) "La GPU es $gpu"
            else "No pude leer el modelo de la GPU"
        }
        if (wantsCpu) {
            val cores = Runtime.getRuntime().availableProcessors()
            parts += "el CPU tiene $cores núcleos"
        }
        if (wantsTemp) {
            val temp = batteryTemperature()
            parts += if (temp != null) "la batería está a ${fmt(temp)} grados"
            else "no pude leer la temperatura"
        }
        if (wantsRam) {
            val ram = ramInfo()
            parts += if (ram != null) {
                "RAM libre ${ram.first} de ${ram.second} GB"
            } else "no pude leer la RAM"
        }

        // Siempre se suma la batería: es lo que más importa jugando.
        val level = batteryPercent()
        if (level >= 0) parts += "batería al $level por ciento"

        var spoken = parts.joinToString(", ")
        if (spoken.isBlank()) return null
        spoken = spoken.replaceFirstChar { it.uppercase(Locale("es")) }

        if (wantsUsage) {
            spoken += ". Android no permite leer el uso exacto de la GPU sin " +
                "permisos de root, pero con la temperatura, la RAM y la " +
                "batería ves cómo viene el equipo"
        }
        return Result("$spoken.")
    }

    /**
     * Modelo de la GPU (Adreno, Mali, PowerVR…) creando un contexto GL
     * mínimo. Si el sistema lo bloquea, devuelve vacío y se sigue sin eso.
     */
    private fun gpuModel(): String = try {
        readGpuModel()
    } catch (t: Throwable) {
        ""
    }

    private fun readGpuModel(): String {
        val display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
        if (display == EGL14.EGL_NO_DISPLAY) return ""

        val version = IntArray(2)
        if (!EGL14.eglInitialize(display, version, 0, version, 1)) return ""

        val attribs = intArrayOf(
            EGL14.EGL_RED_SIZE, 8,
            EGL14.EGL_GREEN_SIZE, 8,
            EGL14.EGL_BLUE_SIZE, 8,
            EGL14.EGL_RENDERABLE_TYPE, 4,   // EGL_OPENGL_ES2_BIT
            EGL14.EGL_NONE
        )
        val configs = arrayOfNulls<EGLConfig>(1)
        val num = IntArray(1)
        val chosen = EGL14.eglChooseConfig(display, attribs, 0, configs, 0, 1, num, 0)
        if (!chosen || num[0] == 0 || configs[0] == null) return ""

        val ctx = EGL14.eglCreateContext(
            display, configs[0], EGL14.EGL_NO_CONTEXT,
            intArrayOf(0x3098, 2, EGL14.EGL_NONE), 0   // ES2
        )
        if (ctx == EGL14.EGL_NO_CONTEXT) return ""

        val surface = EGL14.eglCreatePbufferSurface(
            display, configs[0],
            intArrayOf(EGL14.EGL_WIDTH, 1, EGL14.EGL_HEIGHT, 1, EGL14.EGL_NONE), 0
        )
        if (surface == EGL14.EGL_NO_SURFACE) {
            EGL14.eglDestroyContext(display, ctx)
            return ""
        }

        EGL14.eglMakeCurrent(display, surface, surface, ctx)
        val renderer = GLES20.glGetString(GLES20.GL_RENDERER) ?: ""

        EGL14.eglMakeCurrent(
            display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT
        )
        EGL14.eglDestroySurface(display, surface)
        EGL14.eglDestroyContext(display, ctx)
        // NO eglTerminate(display): eso libera TODO el estado EGL del
        // proceso (incluidos los contextos del render de la UI) y puede
        // romper el dibujo de la app. Con liberar el hilo basta.
        try {
            EGL14.eglReleaseThread()
        } catch (_: Throwable) {
        }
        return renderer
    }

    /** Temperatura de la batería en °C (null si el sensor no responde). */
    private fun batteryTemperature(): Double? = try {
        // ACTION_BATTERY_CHANGED es un broadcast pegajoso: sin registrar
        // ningún receptor se puede leer directo (no existe constante de
        // temperatura en BatteryManager).
        val sticky = context.registerReceiver(
            null, android.content.IntentFilter(android.content.Intent.ACTION_BATTERY_CHANGED)
        )
        val raw = sticky?.getIntExtra(android.os.BatteryManager.EXTRA_TEMPERATURE, -1) ?: -1
        if (raw <= 0) null else raw / 10.0
    } catch (t: Throwable) {
        null
    }

    /** «(libre, total)» en GB con un decimal. */
    private fun ramInfo(): Pair<String, String>? = try {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as android.app.ActivityManager
        val info = android.app.ActivityManager.MemoryInfo()
        am.getMemoryInfo(info)
        val gb = 1024.0 * 1024.0 * 1024.0
        fmt(info.availMem / gb) to fmt(info.totalMem / gb)
    } catch (t: Throwable) {
        null
    }

    private fun fmt(value: Double): String =
        if (value >= 10) value.toInt().toString()
        else String.format(Locale("es"), "%.1f", value)

    // ------------------------------------------------------ 8. Dispositivo
    /** Control del teléfono: batería, WiFi, Bluetooth, ubicación, silencio… */
    private fun dispositivo(q: String): Result? = when {
        // --- batería
        listOf("bateria", "pila", "cuanta carga").any { q.contains(it) } -> {
            val level = batteryPercent()
            Result(
                when {
                    level < 0 -> "No pude leer la batería, señor."
                    else -> "La batería está en $level por ciento, señor."
                }
            )
        }
        // --- WiFi
        listOf("wifi", "wi fi", "internet inalambrico").any { q.contains(it) } -> {
            val action = when {
                listOf("apaga", "apagar", "desactiva", "off").any { q.contains(it) } ->
                    "Apagando WiFi, señor."
                listOf("enciende", "encender", "activa", "on").any { q.contains(it) } ->
                    "Encendiendo WiFi, señor."
                else -> "Abriendo la configuración de WiFi, señor."
            }
            openSettings(android.provider.Settings.ACTION_WIFI_SETTINGS)
            Result(action).act()
        }
        // --- Bluetooth
        listOf("bluetooth", "blue tooth").any { q.contains(it) } -> {
            openSettings(android.provider.Settings.ACTION_BLUETOOTH_SETTINGS)
            Result("Abriendo Bluetooth, señor.").act()
        }
        // --- Ubicación / GPS
        listOf("ubicacion", "gps", "localizacion").any { q.contains(it) } -> {
            openSettings(android.provider.Settings.ACTION_LOCATION_SOURCE_SETTINGS)
            Result("Abriendo la ubicación, señor.").act()
        }
        // --- Silencio / modo normal
        listOf("silencio", "modo silencio", "callado").any { q.contains(it) } -> {
            setRinger(android.media.AudioManager.RINGER_MODE_SILENT)
            Result("Teléfono en silencio, señor.").act()
        }
        listOf("modo vibracion", "vibra", "vibracion").any { q.contains(it) } -> {
            setRinger(android.media.AudioManager.RINGER_MODE_VIBRATE)
            Result("Modo vibración, señor.").act()
        }
        listOf("modo sonido", "modo normal", "sonido normal").any { q.contains(it) } -> {
            setRinger(android.media.AudioManager.RINGER_MODE_NORMAL)
            Result("Modo sonido, señor.").act()
        }
        // --- Datos móviles
        listOf("datos moviles", "datos").any { q.contains(it) } -> {
            openSettings(android.provider.Settings.ACTION_DATA_ROAMING_SETTINGS)
            Result("Abriendo los datos móviles, señor.").act()
        }
        // --- Pantalla / brillo
        listOf("brillo", "pantalla").any { q.contains(it) } -> {
            openSettings(android.provider.Settings.ACTION_DISPLAY_SETTINGS)
            Result("Abriendo la pantalla, señor.").act()
        }
        else -> null
    }

    private fun batteryPercent(): Int = try {
        val bm = context.getSystemService(Context.BATTERY_SERVICE)
            as? android.os.BatteryManager
        bm?.getIntProperty(android.os.BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: -1
    } catch (t: Throwable) {
        -1
    }

    private fun openSettings(action: String): Boolean = try {
        context.startActivity(
            Intent(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
        true
    } catch (t: Throwable) {
        false
    }

    private fun setRinger(mode: Int): Boolean = try {
        val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        am.ringerMode = mode
        true
    } catch (t: Throwable) {
        false
    }

    // ------------------------------------------------------------- 5. Apps
    private fun abrirApp(q: String, requireVerb: Boolean): Result? {
        if (requireVerb && OPEN_VERBS.none { q.contains(it) }) return null

        // 1) Apps con alias conocido (whatsapp, youtube, cámara…)
        APPS.entries.firstOrNull { (alias, _) -> q.contains(alias) }?.let { entry ->
            return if (launchApp(entry.value)) Result("Abriendo ${entry.key}.")
            else Result("No encuentro ${entry.key} en este teléfono.")
        }

        // 2) Con verbo: se busca **cualquier app instalada** por el nombre
        //    hablado («abre Free Fire», «abre Mercado Libre»…).
        if (!requireVerb) return null
        val spoken = OPEN_VERBS.fold(q) { acc, verb -> acc.replace(verb, " ") }
            .replace("por favor", " ")
            .replace(ARTICLE_REGEX, " ")
            .replace(Regex("\\s+"), " ")
            .trim()
        if (spoken.length < 3 || spoken.length > 24) return null
        // Si la frase es una pregunta, no es el nombre de una app: se deja
        // para el cerebro (Gemini) en vez de responder «no encuentro».
        if (QUESTION_WORDS.any { Regex("\\b${Regex.escape(it)}\\b").containsMatchIn(spoken) }) {
            return null
        }

        return launchAnyApp(spoken)
            ?: Result("No encuentro ninguna app llamada $spoken.")
    }

    /**
     * Abre **cualquier app instalada** buscándola por el nombre que se habla:
     * coincide con el nombre visible de la app o con el paquete
     * («Free Fire», «Mercado Libre», «Claro»…).
     */
    private fun launchAnyApp(spoken: String): Result? {
        val want = deaccent(spoken.lowercase(Locale("es")))
        val handlers: List<android.content.pm.ResolveInfo> = try {
            val main = Intent(Intent.ACTION_MAIN, null).addCategory(Intent.CATEGORY_LAUNCHER)
            context.packageManager.queryIntentActivities(main, 0)
        } catch (t: Throwable) {
            emptyList()
        }
        if (handlers.isEmpty()) return null

        var best: android.content.pm.ResolveInfo? = null
        var bestScore = 0

        for (hit in handlers) {
            val info = hit.activityInfo ?: continue
            // Se compara sin tildes ni mayúsculas: «reloj», «Reloj» y «clash
            // royale» vs «Clash Royale» encuentran la app igual.
            val label = deaccent(
                hit.loadLabel(context.packageManager).toString().lowercase(Locale("es"))
            )
            val pkg = deaccent(info.packageName.lowercase(Locale("es")))

            // Las reglas por prefijo/contenido solo valen con nombres largos,
            // para que «Go» o «TV» no se lleven órdenes que no les corresponden.
            val score = when {
                label == want -> 100
                label.length >= 3 &&
                    (label.startsWith(want) || want.startsWith(label)) -> 80
                label.length >= 3 &&
                    (label.contains(want) || want.contains(label)) -> 60
                want.length >= 3 && pkg.substringAfterLast('.').contains(want) -> 40
                else -> 0
            }
            if (score > bestScore) {
                bestScore = score
                best = hit
            }
        }

        val winner = best ?: return null
        return try {
            val intent = Intent(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_LAUNCHER)
                .setClassName(winner.activityInfo.packageName, winner.activityInfo.name)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            context.startActivity(intent)
            Result("Abriendo ${winner.loadLabel(context.packageManager)}.")
        } catch (t: Throwable) {
            null
        }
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

    /**
     * ¿Aparece alguna de las palabras en la frase? Las cortas (ram, gpu,
     * cpu…) se buscan **como palabra completa** para no confundir
     * «programa» con «ram».
     */
    private fun mentions(q: String, vararg words: String): Boolean = words.any { word ->
        if (word.length <= 4) {
            Regex("\\b${Regex.escape(word)}s?\\b").containsMatchIn(q)
        } else {
            q.contains(word)
        }
    }

    private fun durationText(seconds: Int): String = when {
        seconds % 3600 == 0 && seconds >= 3600 -> "${seconds / 3600} hora(s)"
        seconds % 60 == 0 -> "${seconds / 60} minuto(s)"
        else -> "$seconds segundos"
    }

    private companion object {
        /** «, señor» / « señor» → se reemplaza por el nombre del usuario. */
        val SEIGNOR_REGEX = Regex("\\s*,?\\s*se[nñ]or\\b", RegexOption.IGNORE_CASE)

        val TIME_REGEX = Regex("(?:a las |para las )?(\\d{1,2})(?:[:.]([0-5]\\d))?")
        val DURATION_REGEX = Regex("(\\d{1,3})\\s*(horas?|hrs?|minutos?|mins?|segundos?|segs?)")
        val PHONE_REGEX = Regex("(?:llam|marc)\\w*.{0,20}?(\\+?\\d[\\d\\s\\-]{5,}\\d)")
        val WA_REGEX = Regex("(?:whatsapp|wsp|wasap|whats)\\w*.{0,25}?(\\+?\\d{7,15})")

        /** «escribe a María», «abre los mensajes de Juan» → nombre del contacto. */
        val CONTACT_NAME_REGEX = Regex(
            "(?:escribe|manda|envia|enviar|mensaje a|mensajes de|habla con|conversa con|abre whatsapp de|whatsapp de|wsp de)" +
                "\\s+(?:a|al|con|de|del)?\\s*([a-záéíóúñ][a-záéíóúñ ]{2,30})"
        )

        /** «llamá a María», «marca a Juan» → nombre del contacto a llamar. */
        val CALL_NAME_REGEX = Regex(
            "(?:llam|marca|marcar)\\w*\\s+(?:a|al)?\\s*([a-záéíóúñ][a-záéíóúñ ]{2,30})"
        )

        /** «chat de Yuli», «chatea con María», «hablar con Juan» → nombre. */
        val CHAT_NAME_REGEX = Regex(
            "(?:chate(?:a|ar|o)|chat|conversaci[oó]n|hablar)\\s+(?:con|de|del)\\s+" +
                "([a-záéíóúñ][a-záéíóúñ ]{2,30})"
        )

        /**
         * Si después de un saludo queda algo de esto, el saludo se ignora y
         * se atiende la orden real («buenas noches, ¿qué hora es?»).
         */
        val REST_OF_COMMAND_REGEX = Regex(
            "que hora|hora es|que dia|fecha|linterna|antorcha|abre|abrir|abri|"+ 
                "enciende|apaga|mensaje|chat|llama|marca|musica|cancion|"+ 
                "brillo|volumen|bateria|wifi|bluetooth|alarma|temporizador|"+ 
                "temperatura|ram|cpu|gpu|apagar|silencio|vibracion|sonido"
        )

        /**
         * Arranques que convierten la frase en **pregunta**: se contestan con
         * el cerebro en vez de abrir una app («¿qué es el bitcoin?» no debe
         * lanzar Google).
         */
        val QUESTION_PREFIXES = listOf(
            "que ", "quien ", "quienes ", "como ", "cuando ", "donde ",
            "cual ", "cuales ", "cuanto ", "cuanta ", "cuantos ", "cuantas ",
            "por que ", "para que ", "sabes ", "conoces ", "puedes ",
            "podés ", "me decis ", "me dices "
        )

        /** Verbos que inician el envío de un mensaje. */
        val SEND_VERBS = listOf(
            "envia", "enviar", "enviale", "enviame", "manda", "mandale",
            "mandame", "escribe", "escribile", "escribime", "mandar"
        )

        /** «…diciendo ok hola» / «…que diga hola» → texto del mensaje. */
        val MESSAGE_TEXT_REGEX = Regex(
            "(?:\\s|^)(?:diciendo|que diga|que le diga|que digas|que escriba|" +
                "que escribas|con el texto|con mensaje|para decir|" +
                "con este mensaje|diga)\\s*[,;:]?\\s+([\\s\\S]+)$"
        )

        /** «envia mensaje a Yuli» → nombre del contacto (hasta el final).
         *  Los verbos toleran tilde: «envía» = «envia». */
        val SEND_NAME_REGEX = Regex(
            "(?:env[ií](?:a|le|me)|enviar|mand(?:a|le|me)|escrib(?:e|ile|ime))\\s+" +
                "(?:\\w+\\s+){0,3}?(?:a|al)\\s+" +
                "([a-záéíóúñ][a-záéíóúñ ]{2,30})"
        )

        /** Quita el verbo y «google» de la consulta de búsqueda. */
        val GOOGLE_STRIP_REGEX = Regex(
            "\\b(abre|abrir|abrimos|busca|buscame|buscar|investiga|consultame|pon|google|en|por|favor)\\b"
        )

        /** Corta el nombre del contacto cuando se le pega «en whatsapp». */
        val CONTACT_TAIL_REGEX = Regex(
            "\\s+(?:en|con|por|via|al)?\\s*(?:whatsapp|wsp|wasap|whats)\\b.*$"
        )

        /** Paquetes de apps de SMS/Mensajes. */
        val SMS_PACKAGES = listOf(
            "com.google.android.apps.messaging",
            "com.android.mms",
            "com.samsung.android.messaging",
            "com.miui.messaging",
            "com.android.messaging",
            "com.whatsapp"   // respaldo: muchos usan WhatsApp como mensajería
        )

        val OPEN_VERBS = listOf(
            "abre", "abrir", "abrimos", "abrime", "abrete", "lanza",
            "inicia", "ejecuta", "ve a"
        )

        /** Artículos y prepciones que rodean al nombre de la app. */
        val ARTICLE_REGEX = Regex(
            "\\b(el|la|los|las|un|una|unos|unas|de|del|al|a|en|mi|tu|su|con|para|y|o)\\b"
        )

        /** Si la frase la forman estas palabras, es una pregunta: no un nombre. */
        val QUESTION_WORDS = listOf(
            "que", "como", "cuando", "donde", "cuanto", "cuanta", "cuantos",
            "cuantas", "quien", "quienes", "cual", "cuales", "por", "porque",
            "significa", "sera", "hay", "hace", "hacer", "estoy", "esta",
            "estan", "se"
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
