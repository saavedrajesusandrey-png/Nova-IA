package com.jesus.batmanassistant.service

import android.Manifest
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.PixelFormat
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.util.Log
import android.view.Gravity
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.jesus.batmanassistant.MainActivity
import com.jesus.batmanassistant.R
import com.jesus.batmanassistant.brain.AssistantBrainClient
import com.jesus.batmanassistant.brain.CommandRouter
import com.jesus.batmanassistant.data.AppPrefs
import com.jesus.batmanassistant.data.CommandLog
import com.jesus.batmanassistant.data.SecureStore
import com.jesus.batmanassistant.perms.PermissionChecker
import com.jesus.batmanassistant.overlay.BatCircleView
import com.jesus.batmanassistant.overlay.CircleMode
import com.jesus.batmanassistant.overlay.CircleSpec
import com.jesus.batmanassistant.overlay.CircleTouchView
import com.jesus.batmanassistant.update.UpdateChecker
import com.jesus.batmanassistant.update.UpdateState
import com.jesus.batmanassistant.voice.Greetings
import com.jesus.batmanassistant.voice.SpeechEngine
import com.jesus.batmanassistant.voice.VoiceEngine
import com.jesus.batmanassistant.wake.VoskModel
import com.jesus.batmanassistant.wake.VoskWakeWordEngine
import com.jesus.batmanassistant.wake.WakeWordEngine
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.withContext
import java.util.Locale

/**
 * Servicio en primer plano que:
 *  1. Muestra el círculo flotante sobre cualquier app (WindowManager).
 *  2. Escucha la palabra clave «Oye Batman» ([WakeWordEngine]).
 *  3. Saluda en voz alta **y solo al terminar de hablar** abre el micrófono.
 *  4. Transcribe la orden, la manda al [CommandRouter] y lee la respuesta.
 *
 * Cadena estricta:  TTS(saludo) → onDone → STT(orden) → Router → TTS(respuesta)
 */
class BatmanOverlayService : android.app.Service() {

    companion object {
        private const val TAG = "BatmanOverlay"
        private const val CHANNEL_ID = "batman_assistant"
        private const val NOTIF_ID = 47
        private const val UPDATE_NOTIF_ID = 48

        /** Consulta de actualización en segundo plano: 1 vez cada 20 horas. */
        private const val UPDATE_CHECK_MS = 20L * 60L * 60L * 1000L

        const val ACTION_START = "com.jesus.batmanassistant.START"
        const val ACTION_TEST = "com.jesus.batmanassistant.TEST"
        const val ACTION_STOP = "com.jesus.batmanassistant.STOP"
        const val ACTION_REFRESH = "com.jesus.batmanassistant.REFRESH"

        /** «Recordar mi voz»: suelta el micrófono para grabar en Ajustes. */
        const val ACTION_LISTEN_PAUSE = "com.jesus.batmanassistant.LISTEN_PAUSE"

        /** Fin de la grabación: vuelve a escuchar «Oye Batman». */
        const val ACTION_LISTEN_RESUME = "com.jesus.batmanassistant.LISTEN_RESUME"

        /** Silencios seguidos antes de volver al reposo sin hablar. */
        const val MAX_SILENT_ATTEMPTS = 4

        /** Turnos extra que se sigue escuchando tras responder (modo Siri). */
        const val MAX_FOLLOW_UP = 3

        /** Estado observable por la pantalla de configuración. */
        val isActive = MutableStateFlow(false)

        /**
         * true mientras hay una conversación en curso (saludo → orden →
         * respuesta). La ventana [com.jesus.batmanassistant.service.LockWakeActivity]
         * la mira para mantener la pantalla encendida **solo** durante la
         * charla y apagarse sola al volver al reposo.
         */
        val sessionActive = MutableStateFlow(false)

        /** La exención de batería se pide una sola vez por proceso. */
        private var batteryAsked = false
    }

    private lateinit var windowManager: WindowManager
    private lateinit var prefs: AppPrefs
    private var circle: BatCircleView? = null

    /** Ventana de toques (pequeña, solo el círculo): la visual no toca nada. */
    private var touchWindow: CircleTouchView? = null

    private lateinit var voice: VoiceEngine
    private lateinit var speech: SpeechEngine
    private lateinit var wake: WakeWordEngine
    private lateinit var router: CommandRouter
    private lateinit var secure: SecureStore

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val mainHandler = Handler(Looper.getMainLooper())
    private var busy = false   // evita encadenar dos activaciones a la vez
    private var silentAttempts = 0   // silencios seguidos del usuario (modo Siri)
    private var followUpTurns = 0    // turnos de seguimiento tras responder

    /**
     * true cuando quedó pendiente el corte automático de una **prueba**
     * (el servicio no estaba activado). El flag reemplaza al solo-callback:
     * `removeCallbacksAndMessages(null)` lo borra, y sin esto la prueba
     * dejaría el servicio escuchando para siempre con el servicio apagado.
     */
    private var testPendingStop = false

    /**
     * Generación del flujo actual: se incrementa en cada activación o
     * interrupción para que los callbacks de un flujo anterior (TTS, STT,
     * reintentos por silencio) se descarten y nunca quede un micrófono
     * «fantasma» escuchando en segundo plano.
     */
    private var flowGen = 0

    /**
     * Flujo para el que hay un reconocedor de voz activo (-1 = ninguno):
     * evita destruir y recrear el micrófono cuando el saludo termina mientras
     * el usuario ya se puso a hablar («Oye Batman» + orden de una vez).
     */
    private var listeningGen = -1

    /** Texto que el asistente está diciendo (para filtrar su propio eco). */
    private var speakingText: String? = null

    /** true mientras se procesa una orden (no arrancar otra escucha). */
    private var processingCommand = false

    // ------------------------------------------------------------------ ciclo
    override fun onCreate() {
        super.onCreate()
        windowManager = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        secure = SecureStore(this)
        prefs = AppPrefs(this)

        val brain = AssistantBrainClient(
            apiKeyProvider = { secure.brainKey() },
            userNameProvider = { prefs.userName }
        )
        router = CommandRouter(this, brain)
        voice = VoiceEngine(this) { secure.brainKey() }
        speech = SpeechEngine(this)
        wake = VoskWakeWordEngine(this)   // escucha offline; ver WakeWordEngine

        createNotificationChannel()

        // Primera ejecución: descarga del modelo de voz (39 MB, una sola vez)
        VoskModel.ensure(this)
        scope.launch {
            VoskModel.status.collect { st -> notifyModelStatus(st) }
        }

        // Segundo plano: mira si hay versión nueva (1 vez cada 20 h) y avisa
        // con una notificación que lleva directo a la actualización.
        scope.launch { watchForUpdates() }
    }

    /**
     * Consulta la release de GitHub cada [UPDATE_CHECK_MS]. Si sale una
     * versión más nueva, publica una notificación con el botón «Actualizar»
     * (todo desde la app: sin entrar al navegador ni bajar nada a mano).
     *
     * Si ya se conoce la versión disponible no se vuelve a preguntar.
     */
    private suspend fun watchForUpdates() {
        while (true) {
            // Si la consulta FALLA (sin red, API limitada) se reintenta en
            // 1 h en lugar de esperar otras 20: así no se pierde el aviso
            // de actualización hasta el día siguiente.
            var waitMs = UPDATE_CHECK_MS
            try {
                val now = System.currentTimeMillis()
                if (now - prefs.lastUpdateCheck >= UPDATE_CHECK_MS) {
                    val outcome = UpdateChecker.checkFull(this)
                    // El timestamp SOLO se guarda si la consulta salió bien:
                    // si falló (sin red, API limitada) se reintenta en 1 h.
                    if (outcome.ok) prefs.lastUpdateCheck = System.currentTimeMillis()
                    else waitMs = 60L * 60L * 1000L
                    val update = outcome.available
                    if (update != null && UpdateState.available.value == null) {
                        UpdateState.publish(update)
                        notifyUpdate(update)
                    }
                }
            } catch (t: Throwable) {
                Log.i(TAG, "No se pudo consultar actualización: $t")
                waitMs = 60L * 60L * 1000L
            }
            kotlinx.coroutines.delay(waitMs)
        }
    }

    /** Notificación discreta: «Hay versión nueva» → toque = app lista para instalar. */
    private fun notifyUpdate(update: UpdateChecker.Available) {
        try {
            val open = Intent(this, MainActivity::class.java)
                .putExtra(MainActivity.EXTRA_UPDATE, true)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            val pending = PendingIntent.getActivity(
                this, 91,
                open,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            val mb = String.format(Locale.US, "%.1f", update.sizeBytes / 1024.0 / 1024.0)
            val notification = NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(R.drawable.logo_bat)
                .setContentTitle("Hay una versión nueva de Batman Assistant")
                .setContentText("Tocá para actualizar ($mb MB).")
                .setContentIntent(pending)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .build()
            val manager = getSystemService(NotificationManager::class.java)
            manager.notify(UPDATE_NOTIF_ID, notification)
        } catch (t: Throwable) {
            Log.i(TAG, "No se pudo publicar la notificación de actualización: $t")
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // El apagado a mano se persiste ANTES del chequeo de superposición:
        // si el permiso fue revocado, un ACTION_STOP no puede salir por el
        // early-return sin anotar que el servicio quedó apagado (si no, al
        // próximo reinicio BootReceiver lo reintentaría en bucle).
        if (intent?.action == ACTION_STOP) {
            prefs.serviceEnabled = false   // apagado a mano: no reactivar al prender
            testPendingStop = false
            stopSelf()
            return START_NOT_STICKY
        }

        // Permiso de superposición estrictamente necesario para dibujar el círculo
        if (!Settings.canDrawOverlays(this)) {
            Log.w(TAG, "Sin permiso de superposición: se detiene el servicio")
            // El servicio se pidió con startForegroundService(): SIEMPRE hay
            // que llamar startForeground() antes de stopSelf(), o el sistema
            // mata la app con ForegroundServiceDidNotStartInTimeException.
            promoteQuietly()
            stopSelf()
            return START_NOT_STICKY
        }

        when (intent?.action) {
            ACTION_REFRESH -> {
                // Reaplica la configuración al instante (círculo oculto/visible)
                startAsForeground()
                updateCircleVisibility()
                return START_STICKY
            }
            ACTION_LISTEN_PAUSE -> {
                // «Recordar mi voz» desde Ajustes: se suelta el micrófono
                // (solo en reposo; en una conversación no se interrumpe).
                if (!busy) wake.stop()
                return START_STICKY
            }
            ACTION_LISTEN_RESUME -> {
                // Fin de la grabación de voz: se vuelve a la escucha normal.
                if (!busy && isActive.value) startWakeWord()
                return START_STICKY
            }
            ACTION_TEST -> {
                // Solo prueba visual + activación: NO enciende el servicio
                // para siempre (eso lo hace el switch «Activar servicio»).
                startAsForeground()
                showCircle()
                activate("prueba manual")
                // Si el servicio no estaba activado, se corta solo a los
                // 10 s: la prueba no deja la escucha de fondo «eterna».
                // El flag importa: tocar el círculo cancela el callback y,
                // sin él, la prueba dejaría el servicio escuchando para
                // siempre con el servicio «apagado».
                if (!prefs.serviceEnabled) {
                    testPendingStop = true
                    mainHandler.postDelayed({ stopTestIfIdle() }, 10_000L)
                }
            }
            null -> {
                // Reinicio del sistema (START_STICKY con intent nulo): SOLO
                // se restaura si el usuario lo había dejado activado. Si no,
                // el sistema «reviviría» un servicio que estaba apagado.
                if (!prefs.serviceEnabled) {
                    promoteQuietly()
                    stopSelf()
                    return START_NOT_STICKY
                }
                startAsForeground()
                showCircle()
                startWakeWord()
            }
            else -> {   // ACTION_START: arranque a pedido o tras actualizar
                prefs.serviceEnabled = true
                startAsForeground()
                showCircle()
                startWakeWord()
            }
        }
        return START_STICKY
    }

    /**
     * Cierra la «prueba» cuando corresponde: solo si el usuario no activó
     * el servicio y no hay una conversación en curso (no se mata el flujo
     * a mitad del saludo).
     */
    private fun stopTestIfIdle() {
        if (!testPendingStop) return
        // Servicio activado a mano: esto ya no es una prueba.
        if (prefs.serviceEnabled) {
            testPendingStop = false
            return
        }
        // Conversación en curso: no se mata el flujo a mitad del saludo;
        // se vuelve a mirar en unos segundos (cuando vuelva al reposo).
        if (busy) {
            mainHandler.postDelayed({ stopTestIfIdle() }, 3_000L)
            return
        }
        testPendingStop = false
        stopSelf()
    }

    /**
     * `removeCallbacksAndMessages(null)` (tocar el círculo o la «×») borra
     * también el corte de la prueba: sin reprogramarlo, la prueba dejaría el
     * servicio escuchando para siempre con el servicio «apagado».
     */
    private fun reprogramTestStop() {
        if (!testPendingStop) return
        mainHandler.postDelayed({ stopTestIfIdle() }, 10_000L)
    }

    /**
     * Pasa a primer plano «sin ruido» para cumplir el contrato de
     * `startForegroundService()` antes de un `stopSelf()`. Si el tipo
     * `microphone` está prohibido en este contexto (arranque desde
     * BOOT_COMPLETED en Android 14/15), se reintenta con `specialUse`,
     * que sí está permitido: sin esto, el arranque automático muere en
     * silencio y «Oye Batman» no vuelve tras reiniciar el teléfono.
     */
    private fun promoteQuietly() {
        val notification = buildNotification()
        try {
            @Suppress("DEPRECATION")
            startForeground(NOTIF_ID, notification)
        } catch (t: Throwable) {
            Log.w(TAG, "No se pudo pasar a primer plano: $t")
            try {
                ServiceCompat.startForeground(
                    this, NOTIF_ID, notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                )
            } catch (_: Throwable) {
            }
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onDestroy() {
        isActive.value = false
        sessionActive.value = false
        busy = false
        flowGen++          // invalida cualquier callback pendiente
        mainHandler.removeCallbacksAndMessages(null)

        try {
            wake.stop()
        } catch (_: Throwable) {
        }
        speech.destroy()
        voice.shutdown()

        circle?.let {
            try {
                windowManager.removeView(it)
            } catch (_: Throwable) {
            }
        }
        circle = null
        touchWindow?.let {
            try {
                windowManager.removeView(it)
            } catch (_: Throwable) {
            }
        }
        touchWindow = null
        scope.cancel()
        super.onDestroy()
    }

    // -------------------------------------------------- servicio en 1er plano
    private fun startAsForeground() {
        val notification = buildNotification()
        val micGranted = ContextCompat.checkSelfPermission(
            this, Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED

        try {
            when {
                Build.VERSION.SDK_INT >= 34 -> {
                    val type = if (micGranted) {
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                    } else {
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                    }
                    try {
                        ServiceCompat.startForeground(this, NOTIF_ID, notification, type)
                    } catch (t: Throwable) {
                        // Arranque desde segundo plano (BOOT_COMPLETED en
                        // Android 14/15): «microphone» está prohibido ahí.
                        // Se reintenta con «specialUse», que sí está en la
                        // lista permitida, antes de rendirse.
                        Log.w(TAG, "Tipo de servicio rechazado ($type): reintento con specialUse", t)
                        ServiceCompat.startForeground(
                            this, NOTIF_ID, notification,
                            ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                        )
                    }
                }
                Build.VERSION.SDK_INT >= 29 && micGranted -> {
                    ServiceCompat.startForeground(
                        this, NOTIF_ID, notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                    )
                }
                else -> {
                    @Suppress("DEPRECATION")
                    startForeground(NOTIF_ID, notification)
                }
            }
            isActive.value = true
            requestBatteryExemption()
        } catch (t: Throwable) {
            Log.e(TAG, "No se pudo iniciar en primer plano", t)
            stopSelf()
        }
    }

    private fun buildNotification(text: String? = null): Notification {
        val body = text ?: getString(R.string.notif_text)
        val stopIntent = PendingIntent.getService(
            this, 1,
            Intent(this, BatmanOverlayService::class.java).setAction(ACTION_STOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val testIntent = PendingIntent.getService(
            this, 2,
            Intent(this, BatmanOverlayService::class.java).setAction(ACTION_TEST),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.logo_bat)
            .setContentTitle(getString(R.string.notif_title))
            .setContentText(body)
            .setColor(ContextCompat.getColor(this, R.color.batman_accent))
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .addAction(0, getString(R.string.notif_action_test), testIntent)
            .addAction(0, getString(R.string.notif_action_stop), stopIntent)
            .build()
    }

    /** Texto de la notificación según el estado del modelo de voz. */
    private fun notifyModelStatus(status: VoskModel.Status) {
        val text = when (status) {
            VoskModel.Status.DOWNLOADING -> "Descargando modelo de voz offline (39 MB, una sola vez)…"
            VoskModel.Status.LOADING -> "Cargando el modelo de voz…"
            VoskModel.Status.READY -> "Escuchando «Oye Batman» · offline, sin datos"
            // Sin modelo no se puede verificar QUIÉN habla: con «solo mi
            // voz» la escucha queda apagada (no se le abre la puerta a
            // nadie). Se dice claro en lugar de prometer «escuchando».
            VoskModel.Status.ERROR ->
                "Sin modelo de voz: escucha desactivada hasta poder descargar"
            VoskModel.Status.MISSING -> "Preparando el motor de escucha…"
        }
        try {
            val manager = getSystemService(NotificationManager::class.java)
            manager.notify(NOTIF_ID, buildNotification(text))
        } catch (_: Throwable) {
        }
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT < 26) return
        val manager = getSystemService(NotificationManager::class.java)
        val channel = NotificationChannel(
            CHANNEL_ID,
            getString(R.string.channel_name),
            NotificationManager.IMPORTANCE_LOW
        ).apply { description = getString(R.string.channel_desc) }
        manager.createNotificationChannel(channel)
    }

    // ------------------------------------------------------------ círculo
    /**
     * Agrega las DOS ventanas del asistente:
     *
     * 1. **Visual** (grande, con margen para ondas/halo): `FLAG_NOT_TOUCHABLE`
     *    → jamás intercepta un toque, así que nunca bloquea la app de abajo.
     * 2. **De toques** (pequeña, exactamente el círculo): recoge los toques
     *    del botón «×» y del centro. El resto de la pantalla sigue siendo
     *    totalmente usable.
     *
     * Ambas usan `Gravity.BOTTOM or CENTER_HORIZONTAL`: la visual deja el
     * centro del círculo a `bottomInset + círculo/2` del borde inferior y la
     * de toques se eleva `bottomInset` con `LayoutParams.y`, así que los
     * centros coinciden exactamente.
     */
    private fun showCircle() {
        if (circle != null) return

        // 1) Ventana visual (no recibe toques → nunca tapa nada)
        val visual = BatCircleView(this)
        val visualParams = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            x = 0
            y = 0
        }

        // 2) Ventana de toques (solo el disco)
        val touch = CircleTouchView(this)
        touch.onClose = { onCircleDismiss() }
        touch.onTrigger = { onCircleTap() }
        val touchParams = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            // NOT_TOUCH_MODAL es obligatorio: sin él, esta ventana recibiría
            // (y secuestraría) TODOS los toques de la pantalla, incluso los
            // que caen fuera del círculo, y la app de abajo quedaría bloqueada.
            // SHOW_WHEN_LOCKED deja el círculo visible y tocable sobre la
            // pantalla de bloqueo («Oye Batman» con el celular bloqueado).
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL
            x = 0
            // La ventana visual deja bottomInset de aire debajo del círculo;
            // esta ventana mide solo el círculo, así que se eleva ese mismo
            // espacio para que ambos centros queden en el mismo punto.
            y = (resources.displayMetrics.density * CircleSpec.BOTTOM_INSET_DP).toInt()
        }

        try {
            windowManager.addView(visual, visualParams)
            circle = visual           // se registra ya: si falla la 2ª ventana
            windowManager.addView(touch, touchParams)
            touchWindow = touch
            updateCircleVisibility()
        } catch (t: Throwable) {
            Log.e(TAG, "No se pudo agregar el círculo", t)
            // Se quita lo que sí se llegó a agregar (evita ventana huérfana)
            // y se reintenta todo en el próximo arranque.
            circle?.let { v ->
                try {
                    windowManager.removeView(v)
                } catch (_: Throwable) {
                }
            }
            circle = null
            touchWindow?.let { v ->
                try {
                    windowManager.removeView(v)
                } catch (_: Throwable) {
                }
            }
            touchWindow = null
            stopSelf()
        }
    }

    /**
     * Modo del círculo + visibilidad según el modo discreto: en reposo el
     * círculo **no se ve ni se toca** (el celular luce normal en segundo
     * plano) y aparece en cuanto se activa con «Oye Batman».
     */
    private fun setMode(mode: CircleMode) {
        circle?.setMode(mode)
        updateCircleVisibility()
    }

    /** Oculta/muestra las dos ventanas del círculo según la preferencia. */
    private fun updateCircleVisibility() {
        val visual = circle ?: return
        val touch = touchWindow ?: return
        val hide = prefs.stealthCircle && visual.currentMode() == CircleMode.IDLE
        val visibility = if (hide) android.view.View.GONE else android.view.View.VISIBLE
        if (visual.visibility != visibility) {
            visual.visibility = visibility
            touch.visibility = visibility
        }
    }

    /**
     * Pide al sistema **no matar la escucha por ahorro de batería**: es lo
     * que mantiene «Oye Batman» vivo con el celular en el bolsillo y la
     * pantalla apagada. Se pide una sola vez por proceso.
     */
    private fun requestBatteryExemption() {
        if (batteryAsked) return
        if (PermissionChecker.ignoringBatteryOptimizations(this)) return
        try {
            startActivity(
                Intent(
                    Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:$packageName")
                )
                // Desde un Service el flag es OBLIGATORIO: sin él lanza
                // AndroidRuntimeException y la exención nunca se llega a
                // pedir (batteryAsked quedaba en true y ni se reintentaba).
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
            batteryAsked = true
        } catch (t: Throwable) {
            // Si el sistema lo bloquea (arranque en segundo plano), no pasa
            // nada: la fila de permisos de la app sigue ofreciéndolo.
            Log.i(TAG, "No se pudo pedir la exención de batería: $t")
        }
    }

    // ------------------------------------------------- flujo voz completo
    private fun startWakeWord() {
        if (busy) return
        setMode(CircleMode.IDLE)
        wake.stop()
        wake.start { activate("palabra clave «Oye Batman»") }
    }

    /**
     * Toque en el círculo:
     *  - en reposo → activa el asistente;
     *  - hablando o escuchando → **corta** lo actual y escucha de inmediato
     *    (igual que tocar la onda de Siri).
     */
    private fun onCircleTap() {
        if (!busy) {
            activate("toque en el círculo")
            return
        }
        flowGen++                       // invalida todos los callbacks viejos
        listeningGen = -1
        processingCommand = false
        speakingText = null
        voice.stop()                    // corta el TTS y libera su onDone
        speech.destroy()                // libera el micrófono del reconocedor
        mainHandler.removeCallbacksAndMessages(null)   // cancela reintentos
        reprogramTestStop()
        vibrateOnce()
        circle?.setLevel(0f)
        setMode(CircleMode.LISTENING)
        startListeningAfterGreeting(flowGen)
    }

    /**
     * Botón «×»: **corta la conversación y vuelve al reposo, pero el
     * servicio sigue vivo** (igual que cerrar Siri). Así, sin tocar nada,
     * se puede decir «Oye Batman» otra vez y vuelve a abrir.
     *
     * Para apagar del todo está el toggle de la app o la acción «Detener»
     * de la notificación.
     */
    private fun onCircleDismiss() {
        flowGen++                            // invalida callbacks viejos
        listeningGen = -1
        processingCommand = false
        speakingText = null
        voice.stop()                         // corta el TTS
        speech.destroy()                     // libera el micrófono
        mainHandler.removeCallbacksAndMessages(null)
        reprogramTestStop()
        busy = false
        sessionActive.value = false          // la pantalla puede volver a ahorrar
        silentAttempts = 0
        followUpTurns = 0
        circle?.setLevel(0f)
        vibrateOnce()
        setMode(CircleMode.IDLE)
        // Respiro corto para que el reconocedor suelte el micrófono antes
        // de reanudar la escucha de «Oye Batman».
        mainHandler.postDelayed({ if (!busy) startWakeWord() }, 300)
    }

    /**
     * Activación central: saluda → **al terminar de hablar** escucha →
     * procesa → responde → vuelve a escuchar la palabra clave.
     *
     * Estilo Siri: si el usuario no habla, **no se cierra ni se habla ningún
     * error**: se reintentan silencio las veces que haga falta (con un toque
     * de vibración) y solo después de varios intentos se vuelve al modo
     * reposo sin decir nada.
     */
    private fun activate(reason: String) {
        if (busy) return
        busy = true
        val gen = ++flowGen
        Log.i(TAG, "Activado por: $reason (flujo #$gen)")

        // Celular apagado o bloqueado: se prende la pantalla para poder
        // escuchar la orden (el reconocimiento no funciona con la pantalla
        // en negro). La ventana es invisible y no toca nada más.
        sessionActive.value = true
        ensureAwake()

        wake.stop()          // libera el micrófono para el TTS/STT
        vibrateOnce()
        circle?.setLevel(0f)
        setMode(CircleMode.SPEAKING)
        silentAttempts = 0
        followUpTurns = 0
        listeningGen = -1
        processingCommand = false

        val greeting = Greetings.next(prefs.userName)
        speakingText = greeting
        voice.speak(greeting) {
            // onDone: el saludo terminó → se abre el micrófono (si el modo
            // «hablar de una vez» todavía no lo había abierto).
            if (gen == flowGen && !processingCommand) startListeningAfterGreeting(gen)
            // El texto se conserva unos segundos para seguir detectando el
            // eco del altavoz aunque el TTS haya terminado.
            forgetSpeakingTextLater(greeting)
        }

        // «Oye Batman» + orden de una vez: si ya estás hablando, se escucha
        // desde el principio sin esperar a que termine el saludo.
        if (prefs.bargeIn) {
            mainHandler.postDelayed(
                { if (gen == flowGen) startListeningAfterGreeting(gen) },
                150
            )
        }
    }

    /**
     * Enciende la pantalla si está apagada (o saca la ventana invisible
     * encima del bloqueo) para que el micrófono del sistema pueda escuchar
     * la orden con el celular bloqueado.
     */
    private fun ensureAwake() {
        try {
            val power = getSystemService(Context.POWER_SERVICE) as? PowerManager
            val keyguard = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
            val locked = keyguard?.isKeyguardLocked == true
            if (power?.isInteractive == true && !locked) return
            startActivity(
                Intent(this, LockWakeActivity::class.java).addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION
                )
            )
        } catch (t: Throwable) {
            // Sin poder encender la pantalla se sigue igual: puede que el
            // reconocimiento ande igualmente en este teléfono.
            Log.i(TAG, "No pude encender la pantalla: $t")
        }
    }

    private fun startListeningAfterGreeting(gen: Int) {
        if (gen != flowGen) return
        if (processingCommand) return        // se está resolviendo una orden
        if (listeningGen == gen) return      // ya está escuchando (no reiniciar)
        listeningGen = gen
        setMode(CircleMode.LISTENING)
        speech.listen(
            onResult = { text ->
                if (gen == flowGen) {
                    listeningGen = -1
                    if (isEchoOfAssistant(text)) {
                        // Era la voz del propio asistente (altavoz): no se
                        // atiende y se sigue escuchando.
                        mainHandler.postDelayed(
                            { if (gen == flowGen) startListeningAfterGreeting(gen) },
                            150
                        )
                    } else {
                        handleCommand(text, gen)
                    }
                }
            },
            onError = { message ->
                if (gen == flowGen) {
                    listeningGen = -1
                    setMode(CircleMode.SPEAKING)
                    speakingText = message
                    voice.speak(message) {
                        if (gen == flowGen && !processingCommand) resumeListening(gen)
                        forgetSpeakingTextLater(message)
                    }
                }
            },
            onRms = { rms ->
                if (gen == flowGen) circle?.setLevel(rms)
            },
            onSilent = {
                if (gen == flowGen) {
                    listeningGen = -1
                    onSilence(gen)
                }
            }
        )
    }

    /** El usuario no habló: reintenta sin hablar (no cierra a la primera). */
    private fun onSilence(gen: Int) {
        if (gen != flowGen) return
        silentAttempts++
        Log.i(TAG, "Silencio ($silentAttempts/$MAX_SILENT_ATTEMPTS): se reescucha")
        if (silentAttempts >= MAX_SILENT_ATTEMPTS) {
            // Varios intentos sin palabra: vuelta al reposo, sin hablar.
            resumeListening(gen)
            return
        }
        vibrateOnce()   // pitido háptico corto: «sigo escuchando»
        mainHandler.postDelayed({ if (gen == flowGen) startListeningAfterGreeting(gen) }, 200)
    }

    private fun handleCommand(text: String, gen: Int) {
        if (gen != flowGen) return
        Log.i(TAG, "Orden: $text (flujo #$gen)")
        silentAttempts = 0
        processingCommand = true
        speakingText = null
        voice.stop()                // corta el saludo si aún está hablando
        scope.launch {
            try {
                if (gen != flowGen) return@launch
                // Contactos, GPU (EGL) y apps se consultan en IO: en el hilo
                // principal tironearían la animación del círculo.
                val result = withContext(Dispatchers.IO) { router.route(text) }
                if (gen != flowGen) return@launch
                // El historial es E/S de archivo: en el hilo principal
                // podía trabar el arranque de la respuesta hablada.
                withContext(Dispatchers.IO) {
                    CommandLog.add(this@BatmanOverlayService, text, result.spoken)
                }

                circle?.setLevel(0f)

                // Acción en silencio (ajuste «confirmar acciones» apagado): se
                // ejecuta y solo vibra, sin hablar — como se pidió. Los errores
                // (contacto no encontrado, permiso faltante…) sí se dicen.
                val error = isSpokenError(result.spoken)
                if (result.isAction && !prefs.confirmActions && !error) {
                    processingCommand = false
                    vibrateOnce()
                    if (result.stopService) {
                        prefs.serviceEnabled = false
                        stopSelf()
                    } else {
                        continueFlow(gen)
                    }
                    return@launch
                }

                setMode(CircleMode.SPEAKING)
                val answer = shorten(result.spoken)
                speakingText = answer
                processingCommand = false
                voice.speak(answer) {
                    forgetSpeakingTextLater(answer)
                    if (gen != flowGen || processingCommand) return@speak
                    if (result.stopService) {
                        prefs.serviceEnabled = false   // apagado por voz: no reencender solo
                        stopSelf()
                    } else {
                        continueFlow(gen)
                    }
                }
                // Interrupción tipo Siri: si el usuario habla mientras responde,
                // se corta la respuesta y se atiende la orden nueva.
                if (prefs.bargeIn && !result.stopService) {
                    mainHandler.postDelayed(
                        { if (gen == flowGen) startListeningAfterGreeting(gen) },
                        250
                    )
                }
            } catch (t: Throwable) {
                // Nunca se queda colgado: se avisa en el log y se vuelve a
                // escuchar «Oye Batman» como si nada hubiera pasado.
                Log.e(TAG, "Error al procesar la orden: $t")
                processingCommand = false
                if (gen == flowGen) {
                    vibrateOnce()
                    resumeListening(gen)
                }
            }
        }
    }

    /**
     * Sigue el modo Siri tras responder: un turno más de escucha sin tener
     * que repetir «Oye Batman», o vuelta al reposo si ya hubo varios.
     */
    private fun continueFlow(gen: Int) {
        if (gen != flowGen) return
        followUpTurns++
        if (followUpTurns <= MAX_FOLLOW_UP) {
            silentAttempts = 0
            startListeningAfterGreeting(gen)
        } else {
            resumeListening(gen)
        }
    }

    /**
     * ¿Lo reconocido es el eco del altavoz con lo que el asistente acaba de
     * decir (saludo o respuesta)? Mientras habla, el STT puede traer una
     * palabra rara de más: si la **gran mayoría** de lo escuchado coincide
     * con lo dicho (a lo sumo una palabra nueva), es eco y se ignora. Si
     * mezclás tu orden con el saludo («buenas noches, ¿qué hora es?»),
     * tus palabras no coinciden y tu orden sí se atiende.
     */
    private fun isEchoOfAssistant(text: String): Boolean {
        val spoken = speakingText ?: return false
        val heard = echoTokens(text)
        // Una o dos palabras no son eco confiable: puede ser el usuario que
        // responde algo corto («buenas noches») al saludo. Se atiende igual.
        if (heard.size < 3) return false
        val said = echoTokens(spoken).toSet()
        if (said.isEmpty()) return false
        val hits = heard.count { it in said }
        val novel = heard.size - hits
        return novel <= 1 && hits >= maxOf(1, (heard.size * 0.7).toInt())
    }

    /** Palabras limpias (sin acentos ni puntuación) de una frase. */
    private fun echoTokens(text: String): List<String> =
        java.text.Normalizer.normalize(
            text.lowercase(java.util.Locale("es")),
            java.text.Normalizer.Form.NFD
        )
            .replace(Regex("\\p{M}"), "")
            .replace(Regex("[^a-z0-9 ]"), " ")
            .split(Regex("\\s+"))
            .filter { it.length > 2 }

    /** Deja de contar como eco el texto [text] pasados 4 segundos. */
    private fun forgetSpeakingTextLater(text: String) {
        mainHandler.postDelayed({
            if (speakingText == text) speakingText = null
        }, 4_000)
    }

    /**
     * ¿Es un mensaje que **hay que decir** aunque las acciones estén en
     * silencio? Incluye preguntas («¿A qué hora pongo la alarma?»),
     * negaciones de datos («Esa hora no existe») y los errores típicos.
     */
    private fun isSpokenError(text: String): Boolean {
        val t = text.trim().lowercase(java.util.Locale("es"))
        // Toda pregunta se contesta en voz alta (el usuario espera respuesta).
        if ('?' in t || t.startsWith("¿")) return true
        return t.startsWith("no ") || t.startsWith("falta") ||
            t.startsWith("necesito") || t.startsWith("no pude") ||
            t.startsWith("no encuentro") || t.startsWith("no lo escuch") ||
            t.startsWith("el reconocedor") || t.startsWith("no tengo") ||
            t.startsWith("esta ") || t.startsWith("este ") ||
            t.startsWith("ese ") || t.startsWith("esa ") ||
            t.startsWith("no entend") || t.startsWith("no se") ||
            t.startsWith("no hay") || t.startsWith("no está") ||
            t.startsWith("no esta") || t.startsWith("no pude")
    }

    /**
     * Respuestas cortas estilo Siri: máximo dos frases (o ~150 caracteres),
     * cortadas **en el borde de una palabra** (nunca a la mitad).
     */
    private fun shorten(text: String): String {
        val clean = text.trim()
        if (clean.length <= 150) return clean

        val twoSentences = clean.split(Regex("(?<=[.!?])\\s+")).take(2).joinToString(" ")
        if (twoSentences.length <= 150) return twoSentences

        val cut = twoSentences.lastIndexOf(' ', 148)
        return (if (cut > 60) twoSentences.take(cut) else twoSentences.take(147)).trimEnd() + "…"
    }

    private fun resumeListening(gen: Int) {
        if (gen != flowGen) return
        speech.destroy()               // libera el micrófono del reconocedor
        busy = false
        sessionActive.value = false   // fin de la charla: la pantalla se libera
        listeningGen = -1
        processingCommand = false
        speakingText = null
        setMode(CircleMode.IDLE)
        // Respiro corto: si Vosk intenta abrir el micrófono mientras el
        // reconocedor todavía lo tiene, sumaría 3 fallos y caería al plan B.
        mainHandler.postDelayed({ if (!busy) startWakeWord() }, 300)
    }

    // ------------------------------------------------------------- extras
    private fun vibrateOnce() {
        try {
            val vibrator = if (Build.VERSION.SDK_INT >= 31) {
                val vm = getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                vm?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            } ?: return

            if (Build.VERSION.SDK_INT >= 26) {
                vibrator.vibrate(VibrationEffect.createOneShot(45, VibrationEffect.DEFAULT_AMPLITUDE))
            } else {
                @Suppress("DEPRECATION")
                vibrator.vibrate(45)
            }
        } catch (t: Throwable) {
            // Los teléfonos sin vibrador no deben romper el flujo.
        }
    }
}
