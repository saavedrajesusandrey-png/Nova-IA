package com.jesus.batmanassistant.perms

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.content.ContextCompat

/** Fila del checklist de permisos de la pantalla de configuración. */
data class PermItem(
    val id: String,
    val label: String,
    val detail: String,
    val granted: Boolean
)

/**
 * Verificación de los permisos necesarios para que «Oye Batman» funcione
 * sobre cualquier app: micrófono, superposición, notificaciones, batería
 * y cámara (para la linterna).
 */
object PermissionChecker {

    fun has(context: Context, permission: String): Boolean =
        ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

    fun canDrawOverlays(context: Context): Boolean = Settings.canDrawOverlays(context)

    fun ignoringBatteryOptimizations(context: Context): Boolean {
        val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return false
        return pm.isIgnoringBatteryOptimizations(context.packageName)
    }

    /** Checklist completo, recalculado en cada ON_RESUME. */
    fun checklist(context: Context): List<PermItem> = buildList {
        add(
            PermItem(
                id = "mic",
                label = "Micrófono",
                detail = "Escuchar «Oye Batman» y tus órdenes",
                granted = has(context, Manifest.permission.RECORD_AUDIO)
            )
        )
        add(
            PermItem(
                id = "overlay",
                label = "Superpuesta sobre otras apps",
                detail = "Mostrar el círculo flotante encima de cualquier pantalla",
                granted = canDrawOverlays(context)
            )
        )
        add(
            PermItem(
                id = "notifications",
                label = "Notificaciones",
                detail = "Mantener el servicio en primer plano visible",
                granted = if (Build.VERSION.SDK_INT >= 33) {
                    has(context, Manifest.permission.POST_NOTIFICATIONS)
                } else {
                    true // en Android 12 o menos se conceden al instalar
                }
            )
        )
        add(
            PermItem(
                id = "battery",
                label = "Ignorar optimización de batería",
                detail = "Que el sistema no mate la escucha en segundo plano",
                granted = ignoringBatteryOptimizations(context)
            )
        )
        add(
            PermItem(
                id = "camera",
                label = "Cámara (linterna)",
                detail = "Encender y apagar la linterna por voz",
                granted = has(context, Manifest.permission.CAMERA)
            )
        )
        add(
            PermItem(
                id = "contacts",
                label = "Contactos",
                detail = "«Escribe a María en WhatsApp» usando tus contactos",
                granted = has(context, Manifest.permission.READ_CONTACTS)
            )
        )
        add(
            PermItem(
                id = "phone",
                label = "Teléfono (llamadas)",
                detail = "«Llamá al 300 555 1234» marca directo, sin tocar nada",
                granted = has(context, Manifest.permission.CALL_PHONE)
            )
        )
        add(
            PermItem(
                id = "boot",
                label = "Inicio automático",
                detail = "Vuelve a encender solo al prender el celular o actualizar la app",
                granted = has(context, Manifest.permission.RECEIVE_BOOT_COMPLETED)
            )
        )
    }

    fun missing(context: Context): List<PermItem> = checklist(context).filterNot { it.granted }
}
