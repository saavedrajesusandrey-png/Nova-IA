package com.jesus.batmanassistant.update

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit

/**
 * Actualizador propio de la app: consulta la release de GitHub y, si hay un
 * APK más nuevo que el instalado, lo **descarga e instala con un toque**
 * (sin volver a entrar al navegador ni a bajar nada a mano).
 *
 * - La comparación se hace contra `PackageInfo.lastUpdateTime`: como CI
 *   sube el APK nuevo en cada cambio, el `updated_at` del archivo de la
 *   release siempre es más nuevo cuando hay versión nueva.
 * - Cualquier fallo (sin internet, API limitada) devuelve `null` y la app
 *   sigue funcionando igual: la actualización nunca bloquea nada.
 */
object UpdateChecker {

    /** Hay una versión nueva para instalar. */
    data class Available(
        val downloadUrl: String,
        val sizeBytes: Long,
        val updatedAt: String
    )

    private const val RELEASES_URL =
        "https://api.github.com/repos/saavedrajesusandrey-png/Nova-IA/releases/latest"
    private const val ASSET_NAME = "Batman-Assistant.apk"

    private val client: OkHttpClient = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .callTimeout(180, TimeUnit.SECONDS)
        .build()

    /**
     * Mira si la release trae un APK posterior a la instalación actual.
     * Devuelve `null` si no hay nada nuevo o si algo falla.
     */
    suspend fun check(context: Context): Available? = checkFull(context).available

    /**
     * Igual que [check] pero distingue **«no hay novedad»** (ok = true)
     * de **«la consulta falló»** (ok = false): sin eso, el llamador anota
     * el timestamp igual y no vuelve a intentar en 20 h aunque no hubiera
     * internet, perdiendo el aviso de actualización casi un día.
     */
    data class Outcome(val available: Available?, val ok: Boolean)

    suspend fun checkFull(context: Context): Outcome = withContext(Dispatchers.IO) {
        try {
            val json = fetchLatestRelease() ?: return@withContext Outcome(null, false)
            val found = parseAvailable(json, context)
            // El usuario dijo «Después» para ESTA versión: no se vuelve a
            // molestar hasta que se publique una más nueva (otro updated_at).
            val dismissed = com.jesus.batmanassistant.data.AppPrefs(context).updateDismissedTag
            if (found != null && found.updatedAt == dismissed) {
                cleanStaleUpdates(context)
                return@withContext Outcome(null, true)
            }
            if (found == null) cleanStaleUpdates(context)
            Outcome(found, true)
        } catch (t: Throwable) {
            Outcome(null, false)   // sin internet o con la API limitada
        }
    }

    /**
     * Borra los .apk de más de un día que quedaron en `updates/` (el
     * instalador ya no los necesita). Así la caché no crece sin límite con
     * cada versión publicada.
     */
    private fun cleanStaleUpdates(context: Context) {
        try {
            val dir = File(context.getExternalFilesDir(null) ?: return, "updates")
            val cutoff = System.currentTimeMillis() - 24L * 60L * 60L * 1000L
            dir.listFiles()?.forEach { f ->
                if (f.lastModified() < cutoff) f.delete()
            }
        } catch (_: Throwable) {
        }
    }

    /** Baja el APK a los archivos privados de la app (0..100 de avance). */
    suspend fun download(
        context: Context,
        url: String,
        onProgress: (Int) -> Unit = {}
    ): File? = withContext(Dispatchers.IO) {
        val target = try {
            val dir = File(context.getExternalFilesDir(null), "updates").apply { mkdirs() }
            val file = File(dir, ASSET_NAME)
            if (file.exists()) file.delete()
            if (fetchToFile(url, file, onProgress)) file else null
        } catch (t: Throwable) {
            null
        }

        // Un APK real pesa varios MB: si quedó casi vacío, es un error.
        if (target == null || target.length() < 100_000L) {
            target?.delete()
            null
        } else if (!looksLikeApk(target)) {
            // Bajada corrupta o página de error guardada como .apk: sin
            // validar, cada toque en «Actualizar» reintentaría instalar
            // SIEMPRE el mismo archivo roto.
            target.delete()
            null
        } else {
            onProgress(100)
            target
        }
    }

    /** ¿El archivo empieza con la firma ZIP (`PK`) de un APK real? */
    private fun looksLikeApk(file: File): Boolean = try {
        file.inputStream().use { input ->
            val head = ByteArray(2)
            input.read(head) == 2 &&
                head[0] == 'P'.code.toByte() &&
                head[1] == 'K'.code.toByte()
        }
    } catch (_: Throwable) {
        false
    }

    /**
     * Abre el instalador del sistema con el APK descargado.
     * Devuelve `false` si falta habilitar «instalar apps desconocidas».
     */
    fun install(context: Context, file: File): Boolean {
        // Android 8+: la app necesita el permiso de instalar paquetes propios.
        if (Build.VERSION.SDK_INT >= 26 && !context.packageManager.canRequestPackageInstalls()) {
            return try {
                context.startActivity(
                    Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:${context.packageName}")
                    ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
                false
            } catch (t: Throwable) {
                false
            }
        }

        return try {
            val uri = FileProvider.getUriForFile(
                context,
                "${context.packageName}.fileprovider",
                file
            )
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(intent)
            true
        } catch (t: Throwable) {
            false
        }
    }

    // ------------------------------------------------------------ red (interna)

    /** JSON de la última release; `null` si la petición falla. */
    private fun fetchLatestRelease(): JSONObject? {
        val request = Request.Builder()
            .url(RELEASES_URL)
            .header("Accept", "application/vnd.github+json")
            .header("User-Agent", "BatmanAssistant")
            .build()

        return client.newCall(request).execute().use { response ->
            if (!response.isSuccessful) return@use null
            val text = response.body?.string() ?: return@use null
            if (text.isBlank()) return@use null
            try {
                JSONObject(text)
            } catch (t: Throwable) {
                null
            }
        }
    }

    /** Saca de la release el APK con fecha posterior a la instalación. */
    private fun parseAvailable(json: JSONObject, context: Context): Available? {
        val assets = json.optJSONArray("assets") ?: return null
        val asset = (0 until assets.length())
            .mapNotNull { assets.optJSONObject(it) }
            .firstOrNull { it.optString("name") == ASSET_NAME }
            ?: return null

        val url = asset.optString("browser_download_url")
        val updatedAt = asset.optString("updated_at")
        if (url.isBlank() || updatedAt.isBlank()) return null

        val releasedAt = parseIso(updatedAt) ?: return null
        if (releasedAt <= installedAt(context)) return null

        return Available(url, asset.optLong("size"), updatedAt)
    }

    /** Copia el cuerpo de la respuesta a `target` mostrando el avance. */
    private fun fetchToFile(url: String, target: File, onProgress: (Int) -> Unit): Boolean =
        try {
            val request = Request.Builder().url(url).build()
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) return@use false
                val body = response.body ?: return@use false
                val total = body.contentLength()

                body.byteStream().use { input ->
                    target.outputStream().use { output ->
                        val buffer = ByteArray(64 * 1024)
                        var read: Int
                        var done = 0L
                        while (input.read(buffer).also { read = it } > 0) {
                            output.write(buffer, 0, read)
                            done += read
                            if (total > 0) onProgress(((done * 100) / total).toInt())
                        }
                    }
                }
                true
            }
        } catch (t: Throwable) {
            false
        }

    /** Momento en que se instaló la versión actual. */
    private fun installedAt(context: Context): Long = try {
        context.packageManager.getPackageInfo(context.packageName, 0).lastUpdateTime
    } catch (t: Throwable) {
        0L
    }

    /** «2026-12-22T00:45:13Z» → milisegundos epoch. */
    private fun parseIso(value: String): Long? = try {
        SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }.parse(value)?.time
    } catch (t: Throwable) {
        null
    }
}
