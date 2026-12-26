package com.jesus.batmanassistant.wake

import android.content.Context
import android.util.Log
import kotlinx.coroutines.flow.MutableStateFlow
import okhttp3.OkHttpClient
import okhttp3.Request
import org.vosk.Model
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit
import java.util.zip.ZipInputStream

/**
 * Modelo de Vosk en español: se descarga una sola vez (39 MB) y queda en el
 * almacenamiento privado de la app. A partir de ahí la palabra clave se
 * detecta **100% offline y con la pantalla apagada**, sin gastar datos.
 */
object VoskModel {

    private const val TAG = "VoskModel"
    const val NAME = "vosk-model-small-es-0.42"
    const val URL = "https://alphacephei.com/vosk/models/$NAME.zip"

    /** Marcador de «ya está instalado» (junto a `am/final.mdl`). */
    private const val OK_MARKER = ".installed"

    enum class Status { MISSING, DOWNLOADING, LOADING, READY, ERROR }

    /** Estado observable (lo muestra la pantalla de configuración). */
    val status = MutableStateFlow(Status.MISSING)

    @Volatile
    private var loaded: Model? = null
    private var started = false

    /** Modelo ya cargado, o null si aún no está listo. */
    val current: Model? get() = loaded

    /** Arranca la descarga/carga una sola vez (llamar al crear el servicio). */
    @Synchronized
    fun ensure(context: Context) {
        if (started) return
        started = true
        val app = context.applicationContext

        Thread {
            try {
                val dir = File(app.filesDir, NAME)
                // Instalado = marcador nuevo o el `am/final.mdl` real que
                // dejaron las versiones anteriores (nunca `final.mdl` en la
                // raíz: por eso se volvía a bajar el modelo en cada arranque).
                val installed = File(dir, OK_MARKER).exists() ||
                    File(dir, "am/final.mdl").exists()
                if (!installed) {
                    status.value = Status.DOWNLOADING
                    downloadAndExtract(app, dir)
                }
                if (loaded == null) {
                    status.value = Status.LOADING
                    loaded = Model(dir.absolutePath)
                }
                status.value = Status.READY
                Log.i(TAG, "Modelo listo: escucha offline activa")
            } catch (t: Throwable) {
                Log.e(TAG, "No se pudo preparar el modelo", t)
                status.value = Status.ERROR
                // Se permite reintentar en el próximo llamado (si la red
                // falló ahora, la siguiente activación vuelve a intentarlo).
                started = false
            }
        }.start()
    }

    private fun downloadAndExtract(context: Context, target: File) {
        val client = OkHttpClient.Builder()
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(120, TimeUnit.SECONDS)
            .build()

        val zip = File(context.filesDir, "$NAME.zip")
        val request = Request.Builder().url(URL).build()
        client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw IOException("HTTP ${response.code}")
            val body = response.body ?: throw IOException("Respuesta vacía")
            body.byteStream().use { input ->
                zip.outputStream().use { output -> input.copyTo(output) }
            }
        }

        // El zip trae una carpeta raíz: la quitamos al extraer.
        val staging = File(context.filesDir, "$NAME.tmp")
        staging.deleteRecursively()
        ZipInputStream(zip.inputStream()).use { zin ->
            var entry = zin.nextEntry
            while (entry != null) {
                val parts = entry.name.split('/')
                val relative = if (parts.size > 1) parts.drop(1).joinToString("/") else ""
                // Extracción segura: nunca se escribe fuera de la carpeta
                // destino aunque el zip trajera rutas raras («..»).
                if (relative.isNotEmpty() && !relative.contains("..")) {
                    val out = File(staging, relative)
                    if (entry.isDirectory) {
                        out.mkdirs()
                    } else {
                        out.parentFile?.mkdirs()
                        out.outputStream().use { zin.copyTo(it) }
                    }
                }
                zin.closeEntry()
                entry = zin.nextEntry
            }
        }
        zip.delete()

        target.deleteRecursively()
        if (!staging.renameTo(target)) throw IOException("No se pudo instalar el modelo")
        // Marcador de instalado: el modelo REAL queda en `am/final.mdl` (no
        // en la raíz), así que sin este archivo se volvía a bajar los 39 MB
        // en cada arranque del servicio.
        File(target, OK_MARKER).writeText("ok")
    }
}
