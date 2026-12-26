package com.jesus.batmanassistant.biometrics

import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity

/**
 * Puerta biométrica: exige huella / rostro o el PIN, patrón o contraseña del
 * sistema antes de mostrar configuración, historial o la API key.
 *
 * Se apoya en FragmentActivity (MainActivity la extiende) para que
 * BiometricPrompt pueda mostrar su diálogo nativo sobre Compose.
 */
class BiometricGate(private val activity: FragmentActivity) {

    private var prompt: BiometricPrompt? = null

    /**
     * @param onSuccess el dispositivo reconoció al dueño.
     * @param onError   mensaje amable en español si falla o se cancela.
     */
    fun authenticate(onSuccess: () -> Unit, onError: (String) -> Unit) {
        val manager = BiometricManager.from(activity)
        // Se chequea SOLO la biometría fuerte: con «débil» (rostro sin
        // seguridad) el prompt no podía completarse y nunca se llegaba al
        // PIN, dejando al usuario sin entrada a Ajustes.
        val strongOk = manager.canAuthenticate(
            BiometricManager.Authenticators.BIOMETRIC_STRONG
        ) == BiometricManager.BIOMETRIC_SUCCESS

        val callback = object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                onSuccess()
            }

            override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                onError(
                    when (errorCode) {
                        BiometricPrompt.ERROR_USER_CANCELED,
                        BiometricPrompt.ERROR_NEGATIVE_BUTTON,
                        BiometricPrompt.ERROR_CANCELED -> "Desbloqueo cancelado."
                        BiometricPrompt.ERROR_LOCKOUT -> "Demasiados intentos. Esperá 30 segundos."
                        BiometricPrompt.ERROR_LOCKOUT_PERMANENT -> "Demasiados intentos. Usá el PIN del sistema."
                        else -> "No se pudo verificar tu identidad."
                    }
                )
            }

            override fun onAuthenticationFailed() {
                // El sistema muestra su propio mensaje ("No coincide"); no cortamos el flujo.
            }
        }

        val newPrompt = BiometricPrompt(
            activity,
            ContextCompat.getMainExecutor(activity),
            callback
        )

        val info = if (strongOk) {
            val builder = BiometricPrompt.PromptInfo.Builder()
                .setTitle("Batman Assistant")
                .setSubtitle("Zona reservada al dueño del dispositivo")
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                // Desde Android 11 el mismo prompt ofrece el PIN/patrón del
                // sistema como alternativa (sin botón «Cancelar» roto).
                builder.setAllowedAuthenticators(
                    BiometricManager.Authenticators.BIOMETRIC_STRONG or
                        BiometricManager.Authenticators.DEVICE_CREDENTIAL
                )
            } else {
                builder.setNegativeButtonText("Cancelar")
            }
            builder.build()
        } else {
            // Sin biométricos fuertes: usamos el bloqueo del sistema (PIN/patrón).
            BiometricPrompt.PromptInfo.Builder()
                .setTitle("Batman Assistant")
                .setSubtitle("Ingresá el PIN, patrón o contraseña del teléfono")
                .setAllowedAuthenticators(BiometricManager.Authenticators.DEVICE_CREDENTIAL)
                .build()
        }

        prompt = newPrompt
        newPrompt.authenticate(info)
    }
}
