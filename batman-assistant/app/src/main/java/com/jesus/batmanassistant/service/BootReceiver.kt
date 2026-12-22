package com.jesus.batmanassistant.service

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.core.content.ContextCompat
import com.jesus.batmanassistant.data.AppPrefs

/**
 * Segundo plano permanente: si el asistente estaba activado, vuelve a
 * encender solo cuando:
 *
 *  - se **enciende el teléfono** (`BOOT_COMPLETED`), y
 *  - se **actualiza la app** (`MY_PACKAGE_REPLACED`), para que la escucha
 *    no se pierda después de instalar una versión nueva.
 *
 * Si el usuario lo había apagado, no hace nada.
 */
class BootReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) return

        val prefs = AppPrefs(context)
        if (!prefs.serviceEnabled) {
            Log.i(TAG, "BootReceiver: el servicio estaba apagado; no se reinicia")
            return
        }

        try {
            val start = Intent(context, BatmanOverlayService::class.java)
                .setAction(BatmanOverlayService.ACTION_START)
            ContextCompat.startForegroundService(context, start)
            Log.i(TAG, "BootReceiver: servicio reactivado tras $action")
        } catch (t: Throwable) {
            // Android puede negar el arranque en segundo plano: nunca debe
            // romper el arranque del teléfono.
            Log.w(TAG, "BootReceiver: no se pudo reactivar el servicio", t)
        }
    }

    private companion object {
        const val TAG = "BatmanOverlay"
    }
}
