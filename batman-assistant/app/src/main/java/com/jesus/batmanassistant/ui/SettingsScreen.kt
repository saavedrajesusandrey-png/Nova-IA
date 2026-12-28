package com.jesus.batmanassistant.ui

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.PlayArrow

import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.jesus.batmanassistant.R
import com.jesus.batmanassistant.biometrics.BiometricGate
import com.jesus.batmanassistant.data.AppPrefs
import com.jesus.batmanassistant.data.CommandLog
import com.jesus.batmanassistant.data.SecureStore
import com.jesus.batmanassistant.perms.PermItem
import com.jesus.batmanassistant.perms.PermissionChecker
import com.jesus.batmanassistant.service.BatmanOverlayService
import com.jesus.batmanassistant.ui.theme.BatmanColors
import com.jesus.batmanassistant.update.UpdateChecker
import com.jesus.batmanassistant.update.UpdateState
import com.jesus.batmanassistant.voice.VoiceEnroller
import com.jesus.batmanassistant.voice.VoicePrint
import com.jesus.batmanassistant.wake.VoskModel

/**
 * Permisos sin los cuales el servicio no puede arrancar. Todo lo demás es
 * opcional y no bloquea la activación.
 *
 * `notifications` NO bloquea: sin permiso de notificación el servicio en
 * primer plano igual funciona (solo no se ve en el cajón) — bloquearlo era
 * un falso bloqueo en Android 13+.
 */
private val BLOCKING_IDS = setOf("mic", "overlay")

/**
 * Punto de entrada de la UI: conecta permisos, estado del servicio y las
 * zonas protegidas con el checklist de la pantalla principal.
 */
@Composable
fun SettingsRoute(activity: FragmentActivity) {
    var tick by remember { mutableIntStateOf(0) }
    fun refresh() { tick++ }

    // Si el usuario toca «Recordar mi voz» sin permiso de micrófono, se pide
    // el permiso y, en cuanto lo otorgue, se lanza la grabación sola.
    var pendingEnroll by remember { mutableStateOf(false) }

    // Vuelve a medir los permisos cada vez que la app vuelve a primer plano
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) refresh()
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    val multiplePermissions = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { refresh() }
    val singlePermission = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        refresh()
        if (pendingEnroll) {
            pendingEnroll = false
            if (granted) VoiceEnroller.start(activity)
        }
    }
    val specialAccess = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { refresh() }

    val items = remember(tick) { PermissionChecker.checklist(activity) }

    fun request(item: PermItem) {
        val pkg = activity.packageName
        when (item.id) {
            "mic" -> singlePermission.launch(Manifest.permission.RECORD_AUDIO)
            "camera" -> singlePermission.launch(Manifest.permission.CAMERA)
            "contacts" -> singlePermission.launch(Manifest.permission.READ_CONTACTS)
            "phone" -> singlePermission.launch(Manifest.permission.CALL_PHONE)
            "notifications" ->
                if (Build.VERSION.SDK_INT >= 33) {
                    singlePermission.launch(Manifest.permission.POST_NOTIFICATIONS)
                }
            "overlay" -> specialAccess.launch(
                Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:$pkg")
                )
            )
            "battery" -> specialAccess.launch(
                Intent(
                    Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:$pkg")
                )
            )
            // Cualquier otro ítem (p. ej. «Inicio automático»): se abre la
            // pantalla de la app para que el usuario conceda lo que falte.
            else -> specialAccess.launch(
                Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:$pkg")
                )
            )
        }
    }

    val serviceActive by BatmanOverlayService.isActive.collectAsState()

    // Aviso de actualización (estado compartido con el servicio en segundo plano)
    val update by UpdateState.available.collectAsState()
    val updateProgress by UpdateState.progress.collectAsState()
    val updateInstalling by UpdateState.installing.collectAsState()
    val updateError by UpdateState.error.collectAsState()

    val appPrefs = remember { AppPrefs(activity) }
    var humanVoice by remember { mutableStateOf(appPrefs.humanVoice) }
    var stealthCircle by remember { mutableStateOf(appPrefs.stealthCircle) }
    var userName by remember { mutableStateOf(appPrefs.userName) }
    var confirmActions by remember { mutableStateOf(appPrefs.confirmActions) }
    var bargeIn by remember { mutableStateOf(appPrefs.bargeIn) }
    var voiceLock by remember { mutableStateOf(appPrefs.voiceLock) }
    // Se vuelve a medir en cada ciclo de vida: la huella puede cambiar desde
    // el servicio (se registra sola al decir «Oye Batman»).
    val voiceEnrolled = remember(tick) { appPrefs.voicePrint.isNotEmpty() }

    // Botón «Recordar mi voz»: estado de la grabación en curso.
    val enrollStatus by VoiceEnroller.status.collectAsState()
    val enrollLeft by VoiceEnroller.secondsLeft.collectAsState()
    // Resultado de la última prueba de voz (lo escribe VoiceGate) y si la
    // huella guardada se puede leer: así se ve de una si algo anda mal.
    val lastGateSim = remember(tick) { appPrefs.lastGateSim }
    val lastGateOk = remember(tick) { appPrefs.lastGateOk }
    val lastGateAt = remember(tick) { appPrefs.lastGateAt }
    val voicePrintBroken = remember(tick) {
        val raw = appPrefs.voicePrint
        raw.isNotEmpty() && raw.split("|")
            .none { it.isNotBlank() && VoicePrint.decode(it) != null }
    }
    // Al terminar de grabar se activó «solo mi voz»: se refleja al instante.
    LaunchedEffect(enrollStatus) {
        if (enrollStatus == VoiceEnroller.Status.DONE) {
            voiceLock = appPrefs.voiceLock
            refresh()
        }
    }
    // Mientras la pantalla está visible, «solo mi voz» se re-sincroniza solo:
    // el servicio puede escribirlo (al registrar la voz) y el switch no debe
    // quedar mostrando lo contrario hasta que se salga y se vuelva a entrar.
    LaunchedEffect(Unit) {
        while (true) {
            delay(3_000L)
            val real = appPrefs.voiceLock
            if (real != voiceLock) voiceLock = real
        }
    }
    val voskStatus by VoskModel.status.collectAsState()

    fun startService() {
        val intent = Intent(activity, BatmanOverlayService::class.java)
            .setAction(BatmanOverlayService.ACTION_START)
        androidx.core.content.ContextCompat.startForegroundService(activity, intent)
    }

    fun stopService() {
        // Se manda la acción STOP (no stopService) para que el servicio
        // registre que el usuario lo apagó a mano y no lo reencienda solo.
        activity.startService(
            Intent(activity, BatmanOverlayService::class.java)
                .setAction(BatmanOverlayService.ACTION_STOP)
        )
    }

    fun testOverlay() {
        val intent = Intent(activity, BatmanOverlayService::class.java)
            .setAction(BatmanOverlayService.ACTION_TEST)
        androidx.core.content.ContextCompat.startForegroundService(activity, intent)
    }

    SettingsScreen(
        items = items,
        serviceActive = serviceActive,
        onToggleService = { on -> if (on) startService() else stopService() },
        onTestOverlay = ::testOverlay,
        onRequestPermission = ::request,
        humanVoice = humanVoice,
        onHumanVoiceChange = { value ->
            appPrefs.humanVoice = value
            humanVoice = value
        },
        stealthCircle = stealthCircle,
        onStealthChange = { value ->
            appPrefs.stealthCircle = value
            stealthCircle = value
            // Si el servicio está corriendo, le pedimos que aplique el cambio
            // al instante (oculta/muestra el círculo sin reiniciar nada).
            if (serviceActive) {
                activity.startService(
                    Intent(activity, BatmanOverlayService::class.java)
                        .setAction(BatmanOverlayService.ACTION_REFRESH)
                )
            }
        },
        voskStatus = voskStatus,
        userName = userName,
        onUserNameChange = { value ->
            appPrefs.userName = value
            userName = value
        },
        confirmActions = confirmActions,
        onConfirmActionsChange = { value ->
            appPrefs.confirmActions = value
            confirmActions = value
        },
        bargeIn = bargeIn,
        onBargeInChange = { value ->
            appPrefs.bargeIn = value
            bargeIn = value
        },
        voiceLock = voiceLock,
        onVoiceLockChange = { value ->
            appPrefs.voiceLock = value
            voiceLock = value
        },
        voiceEnrolled = voiceEnrolled,
        onReenrollVoice = {
            // Se borra la huella Y se apaga «solo mi voz»: así no queda la
            // ilusión de protección sin registro (el próximo en grabar vuelve
            // a encenderlo con el botón).
            appPrefs.clearVoicePrint()
            appPrefs.voiceLock = false
            voiceLock = false
            VoiceEnroller.status.value = VoiceEnroller.Status.IDLE
            refresh()
        },
        enrollStatus = enrollStatus,
        enrollLeft = enrollLeft,
        lastGateSim = lastGateSim,
        lastGateOk = lastGateOk,
        lastGateAt = lastGateAt,
        voicePrintBroken = voicePrintBroken,
        onEnrollVoice = {
            val granted = androidx.core.content.ContextCompat.checkSelfPermission(
                activity, Manifest.permission.RECORD_AUDIO
            ) == android.content.pm.PackageManager.PERMISSION_GRANTED
            if (granted) {
                VoiceEnroller.start(activity)
            } else {
                pendingEnroll = true
                singlePermission.launch(Manifest.permission.RECORD_AUDIO)
            }
        },
        update = update,
        updateProgress = updateProgress,
        updateInstalling = updateInstalling,
        updateError = updateError,
        onUpdateInstall = { UpdateState.startInstall(activity) },
        onUpdateDismiss = { UpdateState.dismiss(activity) },
        activity = activity
    )
}

// --------------------------------------------------------------------- pantalla
@Composable
private fun SettingsScreen(
    items: List<PermItem>,
    serviceActive: Boolean,
    onToggleService: (Boolean) -> Unit,
    onTestOverlay: () -> Unit,
    onRequestPermission: (PermItem) -> Unit,
    humanVoice: Boolean,
    onHumanVoiceChange: (Boolean) -> Unit,
    stealthCircle: Boolean,
    onStealthChange: (Boolean) -> Unit,
    voskStatus: VoskModel.Status,
    userName: String,
    onUserNameChange: (String) -> Unit,
    confirmActions: Boolean,
    onConfirmActionsChange: (Boolean) -> Unit,
    bargeIn: Boolean,
    onBargeInChange: (Boolean) -> Unit,
    voiceLock: Boolean,
    onVoiceLockChange: (Boolean) -> Unit,
    voiceEnrolled: Boolean,
    onReenrollVoice: () -> Unit,
    enrollStatus: VoiceEnroller.Status,
    enrollLeft: Int,
    lastGateSim: Float,
    lastGateOk: Boolean,
    lastGateAt: Long,
    voicePrintBroken: Boolean,
    onEnrollVoice: () -> Unit,
    update: UpdateChecker.Available?,
    updateProgress: Int,
    updateInstalling: Boolean,
    updateError: String?,
    onUpdateInstall: () -> Unit,
    onUpdateDismiss: () -> Unit,
    activity: FragmentActivity
) {
    var warning by remember { mutableStateOf<String?>(null) }
    val missing = items.filterNot { it.granted }
    // Sin estos tres el asistente no puede funcionar y el arranque se bloquea.
    // Los demás (batería, cámara, contactos, teléfono…) son opcionales: se
    // piden con un toque y nunca impiden encender el servicio.
    val blocking = missing.filter { it.id in BLOCKING_IDS }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(BatmanColors.Background)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 18.dp, vertical = 20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Header(name = userName)

        // --------------------------------------------------- tu nombre
        Card(
            colors = CardDefaults.cardColors(containerColor = BatmanColors.Card),
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(Modifier.padding(16.dp)) {
                SectionTitle("¿Cómo te llamás?")
                Spacer(Modifier.height(6.dp))
                Text(
                    text = "Así te saluda y te responde a vos " +
                        "(«Buenas tardes, " + userName.trim().ifEmpty { "tu nombre" } +
                        "») en vez de decir «señor».",
                    color = BatmanColors.TextSecondary,
                    fontSize = 12.5.sp,
                    lineHeight = 17.sp
                )
                Spacer(Modifier.height(10.dp))
                OutlinedTextField(
                    value = userName,
                    onValueChange = { value ->
                        if (value.length <= 24) onUserNameChange(value)
                    },
                    singleLine = true,
                    label = { Text("Tu nombre", color = BatmanColors.TextSecondary) },
                    placeholder = { Text("Ej: Jesús", color = BatmanColors.TextSecondary) },
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedTextColor = BatmanColors.TextPrimary,
                        unfocusedTextColor = BatmanColors.TextPrimary,
                        focusedBorderColor = BatmanColors.Accent,
                        unfocusedBorderColor = BatmanColors.Border,
                        focusedLabelColor = BatmanColors.Accent
                    ),
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }

        // ------------------------------------------------ actualización
        if (update != null) {
            UpdateCard(
                update = update!!,
                progress = updateProgress,
                installing = updateInstalling,
                error = updateError,
                onInstall = onUpdateInstall,
                onDismiss = onUpdateDismiss
            )
        }

        // ---------------------------------------------------- estado
        Card(
            colors = CardDefaults.cardColors(containerColor = BatmanColors.Card),
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(
                modifier = Modifier.padding(16.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        text = "Servicio «Oye Batman»",
                        color = BatmanColors.TextPrimary,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 16.sp
                    )
                    Text(
                        text = if (serviceActive) "Escuchando la palabra clave…" else "Apagado",
                        color = if (serviceActive) BatmanColors.Accent
                        else BatmanColors.TextSecondary,
                        fontSize = 13.sp
                    )
                }
                Switch(
                    checked = serviceActive,
                    onCheckedChange = { on ->
                        if (on && blocking.isNotEmpty()) {
                            warning = "Faltan permisos: " +
                                blocking.joinToString(", ") { it.label }
                        } else {
                            warning = null
                            onToggleService(on)
                        }
                    },
                    colors = SwitchDefaults.colors(
                        checkedTrackColor = BatmanColors.Accent,
                        checkedThumbColor = Color(0xFF141414)
                    )
                )
            }
        }

        // El aviso se deriva de los datos: si otorgás los permisos y volvés,
        // desaparece solo (antes quedaba el texto rojo «Faltan permisos»
        // hasta volver a tocar el switch).
        val visibleWarning = if (blocking.isEmpty()) null else warning
        visibleWarning?.let {
            Text(it, color = BatmanColors.Danger, fontSize = 13.sp, lineHeight = 18.sp)
        }

        // ---------------------------------------------------- checklist
        Card(
            colors = CardDefaults.cardColors(containerColor = BatmanColors.Card),
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(Modifier.padding(16.dp)) {
                SectionTitle("Permisos necesarios")
                Spacer(Modifier.height(10.dp))
                items.forEachIndexed { index, item ->
                    if (index > 0) HorizontalDivider(
                        color = BatmanColors.Border,
                        modifier = Modifier.padding(vertical = 6.dp)
                    )
                    PermissionRow(item = item, onRequest = { onRequestPermission(item) })
                }
            }
        }

        // ---------------------------------------------------- acciones
        Button(
            onClick = {
                if (serviceActive) {
                    onToggleService(false)
                } else if (blocking.isNotEmpty()) {
                    warning = "Otorgá primero: " + blocking.joinToString(", ") { it.label }
                } else {
                    warning = null
                    onToggleService(true)
                }
            },
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp),
            shape = RoundedCornerShape(16.dp),
            colors = ButtonDefaults.buttonColors(
                containerColor = if (serviceActive) BatmanColors.Card else BatmanColors.Accent,
                contentColor = if (serviceActive) BatmanColors.TextPrimary else Color(0xFF141414)
            )
        ) {
            Icon(
                imageVector = if (serviceActive) Icons.Default.Close else Icons.Default.PlayArrow,
                contentDescription = null,
                modifier = Modifier.size(20.dp)
            )
            Spacer(Modifier.width(8.dp))
            Text(
                text = if (serviceActive) "Detener servicio"
                else "Activar servicio Oye Batman",
                fontWeight = FontWeight.SemiBold
            )
        }

        OutlinedButton(
            onClick = {
                // Mismo control que el switch: sin permiso de superposición
                // el servicio se detiene sin haber llamado startForeground()
                // y Android mata la app (ForegroundServiceDidNotStartInTime).
                if (blocking.isNotEmpty()) {
                    warning = "Otorgá primero: " + blocking.joinToString(", ") { it.label }
                } else {
                    warning = null
                    onTestOverlay()
                }
            },
            modifier = Modifier
                .fillMaxWidth()
                .height(52.dp),
            shape = RoundedCornerShape(16.dp),
            border = androidx.compose.foundation.BorderStroke(1.dp, BatmanColors.AccentDim),
            colors = ButtonDefaults.outlinedButtonColors(contentColor = BatmanColors.Accent)
        ) {
            Text("Probar overlay ahora", fontWeight = FontWeight.SemiBold)
        }

        // ---------------------------------------------------- voz y escucha
        Card(
            colors = CardDefaults.cardColors(containerColor = BatmanColors.Card),
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(Modifier.padding(16.dp)) {
                SectionTitle("Voz y escucha")
                Spacer(Modifier.height(10.dp))

                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            text = "Voz humana (nube)",
                            color = BatmanColors.TextPrimary,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Medium
                        )
                        Text(
                            text = "Siempre la misma voz de Batman (Gemini Fenrir); sin " +
                                "internet se usa la voz del sistema. Nunca cambia a mitad " +
                                "de conversación.",
                            color = BatmanColors.TextSecondary,
                            fontSize = 11.5.sp,
                            lineHeight = 15.sp
                        )
                    }
                    Switch(
                        checked = humanVoice,
                        onCheckedChange = onHumanVoiceChange,
                        colors = SwitchDefaults.colors(
                            checkedTrackColor = BatmanColors.Accent,
                            checkedThumbColor = Color(0xFF141414)
                        )
                    )
                }

                HorizontalDivider(
                    color = BatmanColors.Border,
                    modifier = Modifier.padding(vertical = 10.dp)
                )

                // ------------------------- identificación de voz (botón)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            text = "Solo mi voz (identificación)",
                            color = BatmanColors.TextPrimary,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Medium
                        )
                        Text(
                            text = when (enrollStatus) {
                                VoiceEnroller.Status.DONE ->
                                    "✓ Tu voz quedó identificada: «Oye Batman» ahora solo " +
                                        "te responde a vos (a los demás ni se enciende)."

                                VoiceEnroller.Status.NO_VOICE ->
                                    "No se escuchó tu voz: hablá con naturalidad durante " +
                                        "los 5 segundos (un saludo, tu nombre) e intentá " +
                                        "de nuevo."

                                VoiceEnroller.Status.MIC_BUSY ->
                                    "No pude usar el micrófono: puede estar ocupado por " +
                                        "el asistente. Esperá un momento y probá de nuevo."

                                VoiceEnroller.Status.RECORDING ->
                                    "Grabando tu voz… hablá ahora."

                                else -> if (voiceEnrolled) {
                                    "Tu voz ya está identificada: «Oye Batman» solo te " +
                                        "responde a vos. Si habla otra persona, el " +
                                        "asistente no se activa (ni vibra ni dice nada)."
                                } else {
                                    "Todavía no hay voz identificada: grabá la tuya acá " +
                                        "abajo, o se registra sola la primera vez que " +
                                        "digás «Oye Batman»."
                                }
                            },
                            color = when (enrollStatus) {
                                VoiceEnroller.Status.DONE -> BatmanColors.Accent
                                VoiceEnroller.Status.NO_VOICE,
                                VoiceEnroller.Status.MIC_BUSY -> Color(0xFFFF8A80)
                                else -> BatmanColors.TextSecondary
                            },
                            fontSize = 11.5.sp,
                            lineHeight = 15.sp
                        )

                        // Aviso según el estado REAL: si el modo está apagado,
                        // si nadie registró voz o si la huella no se puede leer.
                        val warning = when {
                            !voiceLock ->
                                "⚠ «Solo mi voz» está APAGADO: cualquier persona " +
                                    "puede activarlo con «Oye Batman»."
                            voicePrintBroken ->
                                "⚠ La huella guardada no se puede leer: volvé a " +
                                    "grabar tu voz con el botón de abajo."
                            !voiceEnrolled ->
                                "⚠ Nadie registrado todavía: mientras no grabes tu " +
                                    "voz, «Oye Batman» no se activa para NADIE. " +
                                    "Tocá el botón de abajo y decí un saludo durante " +
                                    "los 5 segundos."
                            else -> null
                        }
                        if (warning != null) {
                            Text(
                                text = warning,
                                color = Color(0xFFFFB74D),
                                fontSize = 11.5.sp,
                                lineHeight = 15.sp,
                                modifier = Modifier.padding(top = 6.dp)
                            )
                        }

                        // Resultado de la ÚLTIMA prueba de voz: así se ve si
                        // entró, por cuánto y cuándo (clave para afinar).
                        if (lastGateAt > 0L) {
                            val detail = when {
                                lastGateSim <= -3.5f ->
                                    "huella ilegible → volvé a grabar"
                                lastGateSim <= -2.5f ->
                                    "sin registro → grabá tu voz"
                                lastGateSim < -1.5f ->
                                    "sin voz clara → ✗ no se verificó"
                                else -> "%.2f".format(
                                    java.util.Locale("es"), lastGateSim
                                ) + (if (lastGateOk) " → ✓ aceptada"
                                else " → ✗ rechazada")
                            }
                            Text(
                                text = "Última prueba: $detail · " + hace(lastGateAt),
                                color = if (lastGateOk) BatmanColors.Accent
                                else Color(0xFFFF8A80),
                                fontSize = 11.sp,
                                lineHeight = 14.sp,
                                modifier = Modifier.padding(top = 4.dp)
                            )
                        }
                    }
                    Switch(
                        checked = voiceLock,
                        onCheckedChange = onVoiceLockChange,
                        colors = SwitchDefaults.colors(
                            checkedTrackColor = BatmanColors.Accent,
                            checkedThumbColor = Color(0xFF141414)
                        )
                    )
                }

                Spacer(Modifier.height(10.dp))
                Button(
                    onClick = onEnrollVoice,
                    enabled = enrollStatus != VoiceEnroller.Status.RECORDING,
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = BatmanColors.Accent,
                        contentColor = Color(0xFF141414),
                        disabledContainerColor = BatmanColors.AccentDim,
                        disabledContentColor = Color(0xFF141414)
                    ),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text(
                        text = when (enrollStatus) {
                            VoiceEnroller.Status.RECORDING ->
                                "Grabando tu voz… ${enrollLeft}s"
                            else -> if (voiceEnrolled) {
                                "Volver a grabar mi voz"
                            } else {
                                "🎙️  Recordar mi voz"
                            }
                        },
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 14.sp
                    )
                }
                Text(
                    text = when (enrollStatus) {
                        VoiceEnroller.Status.RECORDING ->
                            "Hablá con normalidad durante 5 segundos: un saludo o tu " +
                                "nombre. Se guarda solo en el teléfono."
                        VoiceEnroller.Status.DONE ->
                            "Listo: la huella se guardó en el teléfono y «Solo mi voz» " +
                                "quedó encendido. Cada uso la afina un poco más."
                        VoiceEnroller.Status.NO_VOICE,
                        VoiceEnroller.Status.MIC_BUSY ->
                            "Tocá el botón para intentarlo otra vez."
                        else ->
                            "Se calcula tu huella de voz en el teléfono (sin internet " +
                                "ni envío de audio): a partir de ahí solo vos podés " +
                                "activar al asistente."
                    },
                    color = BatmanColors.TextSecondary,
                    fontSize = 11.sp,
                    lineHeight = 14.sp,
                    modifier = Modifier.padding(top = 6.dp)
                )

                if (voiceEnrolled && enrollStatus != VoiceEnroller.Status.RECORDING) {
                    TextButton(
                        onClick = onReenrollVoice,
                        modifier = Modifier.padding(top = 2.dp)
                    ) {
                        Text(
                            text = "Borrar mi voz registrada",
                            color = BatmanColors.TextSecondary,
                            fontSize = 12.sp
                        )
                    }
                }

                HorizontalDivider(
                    color = BatmanColors.Border,
                    modifier = Modifier.padding(vertical = 10.dp)
                )

                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            text = "Motor de escucha «Oye Batman»",
                            color = BatmanColors.TextPrimary,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Medium
                        )
                        Text(
                            text = voskStatusText(voskStatus),
                            color = when (voskStatus) {
                                VoskModel.Status.READY -> BatmanColors.Accent
                                VoskModel.Status.ERROR -> Color(0xFFFF8A80)
                                else -> BatmanColors.TextSecondary
                            },
                            fontSize = 11.5.sp,
                            lineHeight = 15.sp
                        )
                    }
                    if (voskStatus == VoskModel.Status.ERROR ||
                        voskStatus == VoskModel.Status.MISSING
                    ) {
                        OutlinedButton(
                            onClick = { VoskModel.ensure(activity) },
                            shape = RoundedCornerShape(12.dp),
                            border = androidx.compose.foundation.BorderStroke(
                                1.dp, BatmanColors.AccentDim
                            ),
                            colors = ButtonDefaults.outlinedButtonColors(
                                contentColor = BatmanColors.Accent
                            )
                        ) {
                            Text("Reintentar", fontSize = 12.sp)
                        }
                    }
                }

                HorizontalDivider(
                    color = BatmanColors.Border,
                    modifier = Modifier.padding(vertical = 10.dp)
                )

                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            text = "Círculo oculto en segundo plano",
                            color = BatmanColors.TextPrimary,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Medium
                        )
                        Text(
                            text = "El teléfono se ve normal, sin logo flotante: el círculo " +
                                "aparece solo al decir «Oye Batman» y se oculta al volver " +
                                "al reposo. Desactivalo si lo querés ver siempre.",
                            color = BatmanColors.TextSecondary,
                            fontSize = 11.5.sp,
                            lineHeight = 15.sp
                        )
                    }
                    Switch(
                        checked = stealthCircle,
                        onCheckedChange = onStealthChange,
                        colors = SwitchDefaults.colors(
                            checkedTrackColor = BatmanColors.Accent,
                            checkedThumbColor = Color(0xFF141414)
                        )
                    )
                }

                HorizontalDivider(
                    color = BatmanColors.Border,
                    modifier = Modifier.padding(vertical = 10.dp)
                )

                // ------------------------------------ órdenes sin respuesta
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            text = "Confirmar acciones en voz alta",
                            color = BatmanColors.TextPrimary,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Medium
                        )
                        Text(
                            text = "Apagado (por defecto): «abre WhatsApp», «encendé la " +
                                "linterna» o «envia mensaje» se ejecutan sin hablar, " +
                                "solo con una vibración. Los saludos, la hora y las " +
                                "preguntas sí se contestan.",
                            color = BatmanColors.TextSecondary,
                            fontSize = 11.5.sp,
                            lineHeight = 15.sp
                        )
                    }
                    Switch(
                        checked = confirmActions,
                        onCheckedChange = onConfirmActionsChange,
                        colors = SwitchDefaults.colors(
                            checkedTrackColor = BatmanColors.Accent,
                            checkedThumbColor = Color(0xFF141414)
                        )
                    )
                }

                HorizontalDivider(
                    color = BatmanColors.Border,
                    modifier = Modifier.padding(vertical = 10.dp)
                )

                // ------------------------- orden inmediata / interrupción
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            text = "Orden de una vez (tipo Siri)",
                            color = BatmanColors.TextPrimary,
                            fontSize = 14.sp,
                            fontWeight = FontWeight.Medium
                        )
                        Text(
                            text = "Si decís «Oye Batman» y seguis hablando de inmediato, " +
                                "se escucha sin esperar el saludo. También corta lo que " +
                                "esté diciendo si le hablás mientras responde.",
                            color = BatmanColors.TextSecondary,
                            fontSize = 11.5.sp,
                            lineHeight = 15.sp
                        )
                    }
                    Switch(
                        checked = bargeIn,
                        onCheckedChange = onBargeInChange,
                        colors = SwitchDefaults.colors(
                            checkedTrackColor = BatmanColors.Accent,
                            checkedThumbColor = Color(0xFF141414)
                        )
                    )
                }
            }
        }

        // ---------------------------------------------------- zonas protegidas
        SensitiveSections(activity = activity)

        // ---------------------------------------------------- nota
        Text(
            text = "Uso personal en tu dispositivo · sin telemetría, sin anuncios " +
                "y sin cuentas. Todo (voz, historial y clave) se queda en el teléfono.",
            color = BatmanColors.TextSecondary,
            fontSize = 12.sp,
            lineHeight = 17.sp,
            modifier = Modifier.padding(horizontal = 4.dp)
        )
        Spacer(Modifier.height(20.dp))
    }
}

// ------------------------------------------------------------------ componentes
/** Estado del motor de escucha en lenguaje claro. */
private fun voskStatusText(status: VoskModel.Status): String = when (status) {
    VoskModel.Status.READY -> "Vosk offline · funciona con el celular en el bolsillo"
    VoskModel.Status.DOWNLOADING -> "Descargando modelo de voz (39 MB, una sola vez)…"
    VoskModel.Status.LOADING -> "Cargando el modelo de voz…"
    VoskModel.Status.ERROR ->
        "Sin modelo de voz: no se puede verificar quién habla. Reintentá la descarga."
    VoskModel.Status.MISSING -> "Preparando el motor de escucha…"
}

/** «hace 2 min», «hace 5 h», «recién» a partir de un timestamp (ms). */
private fun hace(at: Long): String {
    if (at <= 0L) return ""
    val diff = System.currentTimeMillis() - at
    return when {
        diff < 60_000L -> "recién"
        diff < 3_600_000L -> "hace ${diff / 60_000} min"
        diff < 86_400_000L -> "hace ${diff / 3_600_000} h"
        else -> "hace ${diff / 86_400_000} d"
    }
}

/**
 * Aviso de actualización: aparece solo cuando GitHub trae un APK más nuevo
 * que el instalado. Con un toque se descarga (con barra de avance) y se abre
 * el instalador del sistema: sin entrar al navegador ni bajar nada a mano.
 */
@Composable
private fun UpdateCard(
    update: UpdateChecker.Available,
    progress: Int,
    installing: Boolean,
    error: String?,
    onInstall: () -> Unit,
    onDismiss: () -> Unit
) {
    val mb = "%.1f".format(java.util.Locale.US, update.sizeBytes / 1024.0 / 1024.0)
    val downloading = progress in 0..100

    Card(
        colors = CardDefaults.cardColors(containerColor = Color(0xFF1E1A0B)),
        shape = RoundedCornerShape(18.dp),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = "🔔",
                    fontSize = 20.sp,
                    modifier = Modifier.padding(end = 10.dp)
                )
                Column(Modifier.weight(1f)) {
                    Text(
                        text = "Actualización disponible",
                        color = BatmanColors.Accent,
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 15.sp
                    )
                    Text(
                        text = "Nueva versión lista para instalar · $mb MB",
                        color = BatmanColors.TextSecondary,
                        fontSize = 12.5.sp,
                        lineHeight = 17.sp
                    )
                }
            }

            if (downloading) {
                Spacer(Modifier.height(12.dp))
                LinearProgressIndicator(
                    progress = { progress / 100f },
                    modifier = Modifier.fillMaxWidth(),
                    color = BatmanColors.Accent,
                    trackColor = BatmanColors.Border
                )
                Spacer(Modifier.height(6.dp))
                Text(
                    text = "Descargando… $progress%",
                    color = BatmanColors.TextSecondary,
                    fontSize = 12.sp
                )
            }

            error?.let {
                Spacer(Modifier.height(8.dp))
                Text(it, color = BatmanColors.Danger, fontSize = 12.5.sp, lineHeight = 17.sp)
            }

            Spacer(Modifier.height(12.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Button(
                    onClick = onInstall,
                    enabled = !downloading && !installing,
                    modifier = Modifier
                        .weight(1f)
                        .height(44.dp),
                    shape = RoundedCornerShape(14.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = BatmanColors.Accent,
                        contentColor = Color(0xFF141414)
                    )
                ) {
                    Icon(
                        imageVector = Icons.Default.PlayArrow,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp)
                    )
                    Spacer(Modifier.width(6.dp))
                    Text(
                        text = if (installing) "Abriendo…" else if (downloading) "Descargando" else "Actualizar",
                        fontWeight = FontWeight.SemiBold,
                        fontSize = 14.sp
                    )
                }
                OutlinedButton(
                    onClick = onDismiss,
                    enabled = !downloading && !installing,
                    modifier = Modifier.height(44.dp),
                    shape = RoundedCornerShape(14.dp)
                ) {
                    Text("Después", fontSize = 14.sp, color = BatmanColors.TextSecondary)
                }
            }
        }
    }
}

@Composable
private fun Header(name: String = "") {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Image(
            painter = painterResource(R.drawable.logo_bat),
            contentDescription = null,
            modifier = Modifier.size(46.dp)
        )
        Spacer(Modifier.width(12.dp))
        Column {
            Text(
                text = "BATMAN ASSISTANT",
                color = BatmanColors.TextPrimary,
                fontWeight = FontWeight.Bold,
                fontSize = 20.sp,
                letterSpacing = 2.sp
            )
            Text(
                text = name.trim().ifEmpty { "Asistente personal" },
                color = BatmanColors.Accent,
                fontSize = 12.sp,
                letterSpacing = 1.sp
            )
        }
    }
}

@Composable
private fun SectionTitle(text: String) {
    Text(
        text = text.uppercase(),
        color = BatmanColors.TextSecondary,
        fontSize = 11.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = 1.5.sp
    )
}

@Composable
private fun PermissionRow(item: PermItem, onRequest: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            imageVector = if (item.granted) Icons.Default.Check else Icons.Default.Close,
            contentDescription = null,
            tint = if (item.granted) BatmanColors.Accent else BatmanColors.TextSecondary,
            modifier = Modifier.size(18.dp)
        )
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) {
            Text(
                text = item.label,
                color = BatmanColors.TextPrimary,
                fontSize = 14.sp,
                fontWeight = FontWeight.Medium
            )
            Text(
                text = item.detail,
                color = BatmanColors.TextSecondary,
                fontSize = 11.5.sp,
                lineHeight = 15.sp
            )
        }
        if (!item.granted) {
            TextButton(onClick = onRequest) {
                Text("Otorgar", color = BatmanColors.Accent, fontSize = 13.sp)
            }
        }
    }
}

// --------------------------------------------------- zonas protegidas (biometría)
@Composable
private fun SensitiveSections(activity: FragmentActivity) {
    val gate = remember { BiometricGate(activity) }
    val secure = remember { SecureStore(activity) }

    var showLog by remember { mutableStateOf(false) }
    var logUnlocked by remember { mutableStateOf(false) }
    var keyUnlocked by remember { mutableStateOf(false) }
    var keyDialog by remember { mutableStateOf(false) }
    var apiKey by remember { mutableStateOf("") }
    var gateError by remember { mutableStateOf<String?>(null) }
    var logVersion by remember { mutableIntStateOf(0) }

    Card(
        colors = CardDefaults.cardColors(containerColor = BatmanColors.Card),
        shape = RoundedCornerShape(18.dp),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    imageVector = Icons.Default.Lock,
                    contentDescription = null,
                    tint = BatmanColors.Accent,
                    modifier = Modifier.size(16.dp)
                )
                Spacer(Modifier.width(8.dp))
                SectionTitle("Zona protegida por huella / PIN")
            }

            TextButton(
                onClick = {
                    // Ya desbloqueado: el botón solo oculta/muestra (antes
                    // volvía a pedir huella y dejaba el historial abierto
                    // el resto de la sesión, sin forma de ocultarlo).
                    if (logUnlocked) {
                        showLog = !showLog
                        if (showLog) logVersion++
                        return@TextButton
                    }
                    gate.authenticate(
                        onSuccess = {
                            gateError = null
                            logUnlocked = true
                            showLog = true
                            logVersion++
                        },
                        onError = { gateError = it }
                    )
                },
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    text = if (logUnlocked) "Ocultar historial de órdenes"
                    else "Ver historial de órdenes",
                    color = BatmanColors.TextPrimary,
                    fontSize = 14.sp
                )
            }

            TextButton(
                onClick = {
                    gate.authenticate(
                        onSuccess = {
                            gateError = null
                            keyUnlocked = true
                            apiKey = secure.brainKey()
                            keyDialog = true
                        },
                        onError = { gateError = it }
                    )
                },
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    text = if (secure.hasBrainKey()) "Editar clave de búsqueda (Gemini)"
                    else "Agregar clave de búsqueda (Gemini)",
                    color = BatmanColors.TextPrimary,
                    fontSize = 14.sp
                )
            }

            gateError?.let {
                Text(it, color = BatmanColors.Danger, fontSize = 12.sp)
            }

            if (showLog && logUnlocked) {
                Spacer(Modifier.height(8.dp))
                HorizontalDivider(color = BatmanColors.Border)
                Spacer(Modifier.height(8.dp))
                LogList(version = logVersion)
                TextButton(
                    onClick = {
                        CommandLog.clear(activity)
                        logVersion++
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(
                        imageVector = Icons.Default.Delete,
                        contentDescription = null,
                        tint = BatmanColors.Danger,
                        modifier = Modifier.size(16.dp)
                    )
                    Spacer(Modifier.width(6.dp))
                    Text("Borrar historial", color = BatmanColors.Danger, fontSize = 13.sp)
                }
            }
        }
    }

    if (keyDialog && keyUnlocked) {
        AlertDialog(
            onDismissRequest = { keyDialog = false },
            containerColor = BatmanColors.Card,
            title = { Text("Clave de búsqueda (Gemini)", color = BatmanColors.TextPrimary) },
            text = {
                Column {
                    Text(
                        text = "Se guarda cifrada en tu teléfono. Si la dejás vacía se " +
                            "usa la de local.properties (BuildConfig).",
                        color = BatmanColors.TextSecondary,
                        fontSize = 13.sp,
                        lineHeight = 18.sp
                    )
                    Spacer(Modifier.height(8.dp))
                    TextButton(
                        onClick = {
                            try {
                                activity.startActivity(
                                    Intent(
                                        Intent.ACTION_VIEW,
                                        Uri.parse("https://aistudio.google.com/apikey")
                                    ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                )
                            } catch (t: Throwable) {
                            }
                        },
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Text(
                            text = "🔗 Conseguir mi clave gratis (aistudio.google.com)",
                            color = BatmanColors.Accent,
                            fontSize = 13.sp
                        )
                    }
                    Spacer(Modifier.height(4.dp))
                    OutlinedTextField(
                        value = apiKey,
                        onValueChange = { apiKey = it },
                        singleLine = true,
                        placeholder = { Text("AIza… o AQ…", color = BatmanColors.TextSecondary) },
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedTextColor = BatmanColors.TextPrimary,
                            unfocusedTextColor = BatmanColors.TextPrimary,
                            focusedBorderColor = BatmanColors.Accent,
                            unfocusedBorderColor = BatmanColors.Border
                        ),
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    secure.saveBrainKey(apiKey)
                    keyDialog = false
                }) { Text("Guardar", color = BatmanColors.Accent) }
            },
            dismissButton = {
                TextButton(onClick = { keyDialog = false }) {
                    Text("Cancelar", color = BatmanColors.TextSecondary)
                }
            }
        )
    }
}

@Composable
private fun LogList(version: Int) {
    val context = LocalContext.current
    // El historial es un archivo: se lee en el hilo de fondo para no
    // trabar la animación del diálogo (produceState refresca solo si
    // cambia `version`, es decir, al abrir o borrar).
    val entries by produceState<List<CommandLog.Entry>?>(initialValue = null, version) {
        value = withContext(Dispatchers.IO) { CommandLog.read(context) }
    }

    if (entries == null) {
        Text(
            text = "Cargando…",
            color = BatmanColors.TextSecondary,
            fontSize = 13.sp
        )
        return
    }

    if (entries!!.isEmpty()) {
        Text(
            text = "Todavía no hay órdenes registradas.",
            color = BatmanColors.TextSecondary,
            fontSize = 13.sp
        )
        return
    }

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        entries!!.take(20).forEach { entry ->
            Column {
                Text(
                    text = entry.command,
                    color = BatmanColors.TextPrimary,
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.Medium
                )
                Text(
                    text = entry.response,
                    color = BatmanColors.Accent,
                    fontSize = 13.sp,
                    lineHeight = 18.sp
                )
                Text(
                    text = entry.hour,
                    color = BatmanColors.TextSecondary,
                    fontSize = 11.sp
                )
            }
        }
    }
}

