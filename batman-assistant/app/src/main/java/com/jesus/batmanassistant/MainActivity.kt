package com.jesus.batmanassistant

import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.fragment.app.FragmentActivity
import com.jesus.batmanassistant.biometrics.BiometricGate
import com.jesus.batmanassistant.ui.SettingsRoute
import com.jesus.batmanassistant.ui.theme.BatmanColors
import com.jesus.batmanassistant.ui.theme.BatmanTheme
import com.jesus.batmanassistant.update.UpdateState

/**
 * Pantalla inicial.
 *
 * - Arranca **protegida con BiometricPrompt** (huella/rostro o PIN, patrón y
 *   contraseña del sistema): sin verificar al dueño no se ve ni la lista de
 *   permisos, ni el historial, ni la API key.
 * - La UI real vive en [SettingsRoute] (Jetpack Compose, tema oscuro).
 *
 * Se extiende de FragmentActivity porque BiometricPrompt lo exige; Compose
 * funciona igual (setContent es una extensión de ComponentActivity).
 */
class MainActivity : FragmentActivity() {

    companion object {
        /** Extra que manda la notificación «Hay versión nueva». */
        const val EXTRA_UPDATE = "update"
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Aviso de actualización: si se llegó desde la notificación se
        // consulta YA (force); si no, una vez cada 20 h en segundo plano.
        val fromNotification = intent?.getBooleanExtra(EXTRA_UPDATE, false) == true
        UpdateState.check(this, force = fromNotification)

        setContent {
            BatmanTheme {
                // rememberSaveable: al girar la pantalla no vuelve a pedir
                // huella/PIN (el desbloqueo sobrevive a la recreación).
                var unlocked by rememberSaveable { mutableStateOf(false) }
                var lockMessage by remember { mutableStateOf("") }
                var attempt by remember { mutableIntStateOf(0) }
                val gate = remember(this) { BiometricGate(this) }

                LaunchedEffect(attempt) {
                    // Solo se pide si aún no está desbloqueado: si no, cualquier
                    // recreación (tema, idioma, tamaño de fuente, muerte de
                    // proceso) relanza el prompt y, al cancelarlo, `unlocked`
                    // volvería a false perdiendo el acceso a Ajustes.
                    if (!unlocked) {
                        gate.authenticate(
                            onSuccess = {
                                unlocked = true
                                lockMessage = ""
                            },
                            onError = { message ->
                                unlocked = false
                                lockMessage = message
                            }
                        )
                    }
                }

                Surface(
                    modifier = Modifier.fillMaxSize(),
                    color = BatmanColors.Background
                ) {
                    if (unlocked) {
                        SettingsRoute(activity = this)
                    } else {
                        LockedScreen(message = lockMessage, onUnlock = { attempt++ })
                    }
                }
            }
        }
    }
}

@Composable
private fun LockedScreen(message: String, onUnlock: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(BatmanColors.Background)
            .padding(28.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        Image(
            painter = painterResource(R.drawable.logo_bat),
            contentDescription = null,
            modifier = Modifier.size(72.dp)
        )
        Spacer(Modifier.height(20.dp))
        Text(
            text = "Zona privada",
            color = BatmanColors.TextPrimary,
            style = MaterialTheme.typography.headlineSmall
        )
        Spacer(Modifier.height(8.dp))
        Text(
            text = "Verificá tu identidad para entrar a la configuración,\n" +
                "al historial y a la clave de búsqueda.",
            color = BatmanColors.TextSecondary,
            fontSize = 14.sp,
            lineHeight = 20.sp,
            textAlign = TextAlign.Center
        )
        if (message.isNotBlank()) {
            Spacer(Modifier.height(12.dp))
            Text(text = message, color = BatmanColors.Danger, fontSize = 13.sp)
        }
        Spacer(Modifier.height(24.dp))
        Button(
            onClick = onUnlock,
            colors = ButtonDefaults.buttonColors(containerColor = BatmanColors.Accent)
        ) {
            Text("Desbloquear", color = Color(0xFF141414))
        }
    }
}
