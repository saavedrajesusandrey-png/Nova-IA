# 🦇 Batman Assistant

Asistente de voz **personal y local** para tu teléfono Android (APK propio, sideload,
sin Play Store). Palabra clave **«Oye Batman»** → círculo flotante sobre cualquier app,
saludo en voz alta, escucha, acción real o búsqueda en vivo.

> Uso **estrictamente personal en tu dispositivo**: sin telemetría, sin anuncios,
> sin cuentas y sin restricciones de publicación.

---

## ⬇️ Descargar APK en tu teléfono

**[Tocá aquí para descargar Batman-Assistant.apk](https://github.com/saavedrajesusandrey-png/Nova-IA/releases/latest/download/Batman-Assistant.apk)**

1. Abrí el link desde el celular → *Descargar*.
2. Tocá el archivo descargado → *Instalar* (aceptá "fuentes desconocidas" si lo pide).
3. Abrí la app → desbloqueá con huella/PIN → otorgá los permisos con un toque → *Activar servicio Oye Batman*.

> Cada cambio en esta carpeta regenera el APK solo con GitHub Actions
> (`.github/workflows/build-apk.yml`) y lo publica en la release `v1.0.0`.

## 📱 Capturas (diseño real de la app)

| Pantalla de configuración (bloqueada con huella/PIN) | Círculo flotante sobre cualquier app |
|---|---|
| ![Pantalla de configuración](docs/preview-settings.jpg) | ![Círculo flotante](docs/preview-overlay.jpg) |

> Las capturas son fiel al tema implementado (`#070709` / `#121217` / `#F5C518`);
> los HTML fuente están en `docs/preview-*.html` por si querés regenerarlas.

---

## ▶️ Cómo compilar el APK (Android Studio)

1. **Abrir el proyecto**
   Android Studio → *File → Open* → seleccioná la carpeta `batman-assistant/`.
   (Dejá que descargue Gradle 8.9 y sincronice; si pide el SDK 35, aceptalo.)
   *Si avisa que falta el wrapper de Gradle, aceptá su sugerencia de crearlo
   (o desde una terminal con Gradle instalado: `gradle wrapper`).*
2. **API key de búsqueda** (opcional pero recomendada)
   Copiá `local.properties.example` → `local.properties` y pegá la clave:
   ```properties
   BRAIN_API_KEY=AIza...
   ```
   Clave gratis: <https://aistudio.google.com/apikey>
   > También podés pegarla dentro de la app (Zona protegida → *Clave de búsqueda*),
   > ahí queda **cifrada** con `EncryptedSharedPreferences`.
   Sin clave, todo lo local funciona igual (apps, alarmas, linterna, música, hora);
   solo fallan las consultas con búsqueda en vivo.
3. **Generar el APK**
   `Build → Build App Bundle(s) / APK(s) → Build APK(s)`
   → sale en `app/build/outputs/apk/debug/app-debug.apk`.
4. **Instalar en el teléfono** (sideload, sin Play Store)
   - Copiá el APK al celular y tocá el archivo → *Instalar*.
   - Si te lo pide: *Ajustes → Seguridad → Permitir fuentes desconocidas* (solo esa vez).
   - O por consola: `adb install -r app/build/outputs/apk/debug/app-debug.apk`

---

## ✅ Primera ejecución (checklist de un toque)

La app abre **bloqueada con huella / PIN** (BiometricPrompt). Verificada la identidad
ves el checklist; cada fila se otorga con un toque:

| Permiso | Para qué |
|---|---|
| Micrófono | Escuchar «Oye Batman» y las órdenes |
| Superpuesta sobre otras apps | Dibujar el círculo encima de cualquier pantalla |
| Notificaciones | Servicio en primer plano visible |
| Ignorar optimización de batería | Que el sistema no mate la escucha |
| Cámara (linterna) | Android exige este permiso para el modo antorcha |

Luego: **«Activar servicio Oye Batman»** (o **«Probar overlay ahora»** para ver el
círculo sin activar la escucha).

---

## 🎙️ Cómo se usa

1. Decí **«Oye Batman»** (o tocá el círculo para una prueba rápida).
2. La app saluda exactamente: **«¿En qué le puedo ayudar, señor Jesús?»**
3. **Solo cuando termina de hablar** abre el micrófono (`UtteranceProgressListener.onDone`).
4. Decí la orden → se ejecuta o se responde en voz alta (2-3 oraciones).

Ejemplos de órdenes:

| Tipo | Ejemplos |
|---|---|
| Apps | *«Abrí WhatsApp»*, *«Abrí YouTube»*, *«Abrí la cámara»*, *«Abrí Spotify»* |
| Alarmas | *«Poné una alarma a las 7:30»*, *«Despiértame a las 8»* |
| Temporizador | *«Temporizador de 10 minutos»* |
| Llamadas | *«Llamá al 300 555 1234»*, *«WhatsApp al 3005551234»* |
| Música | *«Reproducí»*, *«Pausa»*, *«Siguiente canción»*, *«Subí el volumen»* |
| Linterna | *«Encendé la linterna»*, *«Apagá la linterna»* |
| Info | *«¿Qué hora es?»*, *«¿Qué día es hoy?»* |
| Búsqueda en vivo | *«¿Cómo va el clima mañana?»*, *«¿Cuánto vale el dólar?»* |
| Apagar | *«Adiós»*, *«Apagá el asistente»* |

---

## 🧠 Arquitectura

```
app/src/main/java/com/jesus/batmanassistant/
├── MainActivity.kt                 ← bloqueo biométrico + checklist + switch + prueba
├── ui/SettingsScreen.kt            ← UI Compose (tema oscuro #070709 / #121217 / #F5C518)
├── ui/theme/Theme.kt               ← MaterialTheme oscuro
├── service/BatmanOverlayService.kt ← ForegroundService (microphone|specialUse) + flujo TTS→STT→Router→TTS
├── overlay/BatCircleView.kt        ← círculo con WindowManager (TYPE_APPLICATION_OVERLAY), onda radial reactiva
├── wake/WakeWordEngine.kt          ← interfaz limpia + fallback «Oye Batman» con SpeechRecognizer
├── voice/VoiceEngine.kt            ← TTS es-CO/es-ES, pitch 0.85, rate 0.98, onDone fiable
├── voice/SpeechEngine.kt           ← STT es-CO con fallback es-ES + nivel de voz (RMS)
├── brain/CommandRouter.kt          ← intents locales: apps, alarmas, llamadas, música, linterna…
├── brain/AssistantBrainClient.kt   ← OkHttp + Gemini con Google Search Grounding (2-3 oraciones)
├── data/SecureStore.kt             ← API key cifrada (EncryptedSharedPreferences) → BuildConfig
├── data/CommandLog.kt              ← historial local de órdenes
├── biometrics/BiometricGate.kt     ← BiometricPrompt (huella/rostro o PIN del sistema)
└── perms/PermissionChecker.kt      ← checklist de permisos
```

**Flujo estricto del servicio**

```
palabra clave / botón
   → wake.stop()                (libera el micrófono)
   → TTS: "¿En qué le puedo ayudar, señor Jesús?"
   → onDone                     (¡recién acá se abre el micrófono!)
   → STT: orden del usuario
   → CommandRouter (local o Gemini+Search)
   → TTS: respuesta corta
   → wake.start()               (vuelve a escuchar «Oye Batman»)
```

**Orden del `CommandRouter`:** cortesía/hora/fecha → linterna → alarma →
temporizador → llamada/WhatsApp → apps (con verbo) → música/volumen →
apps (suelto) → apagar asistente → Gemini + búsqueda.

---

## 🔌 Cómo conectar Porcupine / Vosk / ElevenLabs (opcional)

Todo está aislado tras interfaces, así que es un cambio de una línea:

- **Wake word offline (Picovory Porcupine):** implementá `WakeWordEngine`
  (ver el comentario en `wake/WakeWordEngine.kt` con el esqueleto) y cambialo en
  `BatmanOverlayService.onCreate()`: `wake = PorcupineWakeEngine(this)`.
  Batería mucho menor que el fallback con `SpeechRecognizer`.
- **Voz premium (ElevenLabs / OpenAI TTS):** implementá una interfaz
  `speak(text, onDone)` y reemplazá `VoiceEngine`; el flujo no cambia.
- **STT offline (Vosk):** reemplazá `SpeechEngine.listen(...)` por tu modelo Vosk
  en español.

---

## 🔐 Privacidad

- Sin internet excepto cuando pedís una consulta con búsqueda (Gemini).
- Historial, API key y preferencias viven en el almacenamiento **privado** de la app;
  la pantalla que los muestra exige **biometría/PIN** cada vez.
- `android:allowBackup="false"`: no se copia a la nube.
- La API key **nunca** se sube a un repositorio (`local.properties` está en `.gitignore`).

## 📋 Stack

Kotlin · minSdk 26 · targetSdk 35 · Jetpack Compose (Material 3) ·
BiometricPrompt · OkHttp · security-crypto · Coroutines · sin librerías pesadas.
