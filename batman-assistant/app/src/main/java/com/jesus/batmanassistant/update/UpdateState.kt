package com.jesus.batmanassistant.update

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import java.io.File

/**
 * Estado compartido de la actualización entre la app y el servicio:
 * así el aviso que publica el servicio (en segundo plano) se ve igual en
 * la pantalla, y el botón «Actualizar» descarga e instala una sola vez.
 */
object UpdateState {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    private val _available = MutableStateFlow<UpdateChecker.Available?>(null)
    val available: StateFlow<UpdateChecker.Available?> = _available

    private val _progress = MutableStateFlow(-1)   // -1 = sin descarga, 0..100
    val progress: StateFlow<Int> = _progress

    private val _installing = MutableStateFlow(false)
    val installing: StateFlow<Boolean> = _installing

    private val _error = MutableStateFlow<String?>(null)
    val error: StateFlow<String?> = _error

    /** APK ya bajado: si el sistema pide permiso de instalación, al volver
     *  no hace falta descargar otra vez los ~30 MB. */
    private var downloaded: java.io.File? = null

    /** Se está bajando o instalando ahora mismo. */
    val busy: Boolean
        get() = _progress.value >= 0 || _installing.value

    /** Consulta la release en un hilo aparte y publica el resultado. */
    fun check(context: android.content.Context, force: Boolean = false) {
        if (busy) return
        if (!force && _available.value != null) return
        // Tope de 20 h (igual que el servicio): sin esto, cada arranque o
        // recreación de la Activity consulta GitHub y, al llegar al
        // rate-limit (403), el aviso de actualización desaparece.
        if (!force) {
            try {
                val prefs = com.jesus.batmanassistant.data.AppPrefs(context)
                if (System.currentTimeMillis() - prefs.lastUpdateCheck < CHECK_EVERY_MS) return
            } catch (_: Throwable) {
            }
        }
        scope.launch {
            val outcome = UpdateChecker.checkFull(context)
            // Solo con una consulta exitosa se publica el resultado: si la
            // red falló, `available` vendría en null y BORRARÍA el aviso que
            // ya publicó el servicio en segundo plano.
            if (outcome.ok) {
                try {
                    com.jesus.batmanassistant.data.AppPrefs(context)
                        .lastUpdateCheck = System.currentTimeMillis()
                } catch (_: Throwable) {
                }
                _available.value = outcome.available
            }
        }
    }

    /** Publica una versión encontrada (la usa el servicio en segundo plano). */
    fun publish(update: UpdateChecker.Available?) {
        _available.value = update
    }

    /** Descarga el APK (con avance) y deja listo el instalador del sistema. */
    fun startInstall(context: android.content.Context) {
        val update = _available.value ?: return
        if (busy) return

        // Si ya se bajó (por ejemplo, el sistema pidió permiso de instalación
        // y el usuario volvió), se instala directo: sin bajar otra vez.
        val cached = downloaded
        if (cached != null && cached.exists() && cached.length() > 100_000L) {
            install(context, cached)
            return
        }

        scope.launch {
            _progress.value = 0
            _error.value = null
            val file = UpdateChecker.download(context, update.downloadUrl) { value ->
                _progress.value = value
            }
            _progress.value = -1
            if (file == null) {
                _error.value = "No se pudo descargar. Probá de nuevo."
                return@launch
            }
            downloaded = file
            install(context, file)
        }
    }

    /** Abre el instalador del sistema (o pide permiso para instalar). */
    private fun install(context: android.content.Context, file: File) {
        _installing.value = true
        val ok = UpdateChecker.install(context, file)
        _installing.value = false
        if (!ok) {
            _error.value = "Habilitá «Instalar apps desconocidas» para esta app y volvé a tocar «Actualizar»."
        }
    }

    /**
     * Intervalo mínimo entre consultas a GitHub desde la Activity
     * (el servicio ya tiene el suyo; este tope evita gastar el rate-limit).
     */
    private const val CHECK_EVERY_MS = 20L * 60L * 60L * 1000L

    /**
     * Limpia el aviso («Después»): se guarda qué versión se descartó para
     * no volver a mostrarla, y se borra el APK ya bajado.
     */
    fun dismiss(context: android.content.Context? = null) {
        val tag = _available.value?.updatedAt
        _available.value = null
        _error.value = null
        downloaded?.delete()
        downloaded = null
        if (context != null && tag != null) {
            try {
                com.jesus.batmanassistant.data.AppPrefs(context).updateDismissedTag = tag
            } catch (_: Throwable) {
            }
        }
    }
}
