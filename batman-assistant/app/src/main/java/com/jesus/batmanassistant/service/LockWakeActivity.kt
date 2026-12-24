package com.jesus.batmanassistant.service

import android.app.Activity
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.WindowManager

/**
 * Ventana invisible cuya única misión es **encender la pantalla cuando el
 * asistente se activa con el celular bloqueado o apagado** («Oye Batman» en
 * el bolsillo). Sin esto, el reconocimiento del sistema no arranca con la
 * pantalla en negro y las órdenes no se escuchan.
 *
 * Detalles clave:
 *
 *  - Mide **1×1 px**, es transparente y no es «modal»: no tapa nada y los
 *    toques siguen cayendo en la pantalla de bloqueo o en la app de abajo.
 *  - `FLAG_SHOW_WHEN_LOCKED` + `FLAG_TURN_SCREEN_ON`: aparece sobre el
 *    bloqueo y prende el celular sin tocarlo.
 *  - `FLAG_KEEP_SCREEN_ON`: mantiene la pantalla encendida mientras dure la
 *    conversación (se termina sola al volver al reposo).
 */
class LockWakeActivity : Activity() {

    private val handler = Handler(Looper.getMainLooper())
    private var elapsed = 0L

    /** Termina la ventana si el asistente ya no está hablando ni escuchando. */
    private val watchdog = object : Runnable {
        override fun run() {
            elapsed += POLL_MS
            val alive = BatmanOverlayService.isActive.value
            val session = BatmanOverlayService.sessionActive.value
            if (!alive || !session || elapsed >= MAX_MS) {
                finish()
                return
            }
            handler.postDelayed(this, POLL_MS)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        applyWindow()
        dismissInsecureKeyguard()
        handler.postDelayed(watchdog, POLL_MS)
    }

    /**
     * Si el bloqueo es «de mentira» (sin PIN, patrón ni huella), se saca solo
     * así el diálogo del reconocimiento del sistema puede aparecer encima.
     * Con bloqueo real no se toca nada: el asistente sigue escuchando sobre
     * la pantalla de bloqueo.
     */
    private fun dismissInsecureKeyguard() {
        try {
            val keyguard = getSystemService(android.content.Context.KEYGUARD_SERVICE)
                as? android.app.KeyguardManager
            if (keyguard?.isKeyguardLocked == true && !keyguard.isDeviceSecure) {
                keyguard.requestDismissKeyguard(
                    this,
                    object : android.app.KeyguardManager.KeyguardDismissCallback() {
                        override fun onDismissSucceeded() {}
                        override fun onDismissCancelled() {}
                        override fun onDismissError() {}
                    }
                )
            }
        } catch (_: Throwable) {
        }
    }

    override fun onResume() {
        super.onResume()
        // Acá el decor ya existe: se garantiza que la ventana quede en 1×1 y
        // no bloquee los toques de la pantalla de bloqueo.
        applyWindow()
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        super.onDestroy()
    }

    private fun applyWindow() {
        try {
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
            )
            if (Build.VERSION.SDK_INT >= 27) {
                setShowWhenLocked(true)
                setTurnScreenOn(true)
            }
            // Invisible e imperceptible: no roba toques ni tapa nada.
            window.setLayout(1, 1)
            window.setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
        } catch (t: Throwable) {
            // Si algo falla, igual sigue el flujo: esto solo era un refuerzo.
        }
    }

    private companion object {
        /** Revisa el estado de la conversación cada 500 ms. */
        const val POLL_MS = 500L

        /** Tope de seguridad: jamás queda una ventana colgada. */
        const val MAX_MS = 300_000L
    }
}
