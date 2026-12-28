# 🦇 Batman Assistant

Asistente de voz **personal y local** para tu teléfono Android (APK propio, sideload,
sin Play Store). Palabra clave **«Oye Batman»** → círculo flotante sobre cualquier app,
saludo en voz alta, escucha, acción real o búsqueda en vivo.

> Uso **estrictamente personal en tu dispositivo**: sin telemetría, sin anuncios,
> sin cuentas y sin restricciones de publicación.

---

## ✨ Novedades (v1.12)

- 🎨 **Ícono nuevo**: el logo ahora es un **emblema dorado con resplandor**
  sobre fondo negro con textura hexagonal, rayos y anillo (icono adaptativo
  completo, también en los temas monocromáticos del sistema).
- 🐛 **«A veces no me activa» — arreglo de fondo**: el búfer de audio se
  **reiniciaba mal al arrancar**, así que las ventanas cortas de la puerta
  devolvían silencio justo cuando hablabas. Además el piso de energía ya no
  se calcula del pico (un golpe o la TV te dejaban fuera) sino de un
  percentil, y basta ~0,24 s de voz clara para juzgar.
- 🗣️ **La palabra clave se reconoce en todas sus formas**: «bat man»,
  «bátman», «¡Batman!»… antes una transcripción distinta ni siquiera
  llegaba a la verificación (fallaba sin diagnóstico).
- ⚖️ **Se juzga por el timbre de tu voz** (los coeficientes que te
  identifican) con un piso de seguridad, en vez de promediar media +
  desviación: antes necesitabas ~0,95 efectivos para pasar el umbral de
  0,90 y quedabas en el borde.
- 🚨 **Sin crashes de servicio**: «Probar overlay ahora» sin permiso ya no
  mata la app (`ForegroundServiceDidNotStartInTime`), el arranque automático
  tras reiniciar/actualizar vuelve a funcionar en Android 14/15 (tipo de
  servicio `specialUse` de respaldo) y la exención de batería se pide bien
  desde el servicio.
- 🔇 **Sin respuestas mudas ni cuelgues**: si el TTS de nube falla al
  reproducir se cae a la voz del sistema (antes seguía «hablando» en
  silencio), la ruta nube tiene plazo máximo, y cortar ya no puede disparar
  el «fin de frase» dos veces.
- 🧰 También: el historial se puede ocultar de verdad, la huella no se pide
  de nuevo en cada recreación de la pantalla, «gracias, ¿qué hora es?» ya
  no se come la orden, el chequeo de actualización no gasta el límite de
  GitHub, y el APK descargado se valida antes de instalar.

## ✨ Novedades (v1.11)

- 🎯 **Tu voz entra siempre**: la puerta ahora juzga la frase en **tres
  ventanas** (los 3 segundos completos y las últimas 2 s y 1,5 s) y toma
  la mejor — la palabra clave nunca queda fuera del tramo medido aunque el
  reconocimiento avise tarde, y tu voz se compara donde suena más clara.
  Con eso se acaba el «a veces me activa y a veces no».
- 📉 **Menos falsos rechazos por audio corto**: basta ~0,3 s de voz clara
  para juzgar (antes pedía ~0,4 s y un silencio de más dejaba la prueba
  sin efecto). Y un «sin voz» tardío ya **no borra** la prueba real
  reciente: en Ajustes siempre ves la similitud que importa.

## ✨ Novedades (v1.10)

- 🚪 **Cierre total: nadie más te despierta**. Con «Solo mi voz» encendido
  ya **no hay forma de saltarse la verificación**: si no hay voz registrada,
  **nadie** puede activarlo con «Oye Batman» (hay que grabarla con el botón);
  si la huella guardada no se puede leer, se niega; y el **plan B**
  (reconocimiento del sistema, que no verifica voz) **ya no entra nunca**
  mientras el modo esté encendido. Antes, sin registro la **primera persona
  que hablara quedaba como dueña** y por eso otros seguían despertándote.
- 🎙️ **Varias lecturas de tu voz**: «Recordar mi voz» guarda la frase
  completa y, si suenan a la misma persona, también cada mitad — así te
  acepta aunque cambies el tono (ronquera, mañana temprano, despertado).
- 🔊 **Sabés cuándo te rechazan**: si alguien dice «Oye Batman» y no sos
  vos, el círculo no se enciende pero el teléfono **vibra dos veces**
  (distinto del «activado»). Y en Ajustes ves **la última prueba**:
  similitud, si fue aceptada o rechazada y hace cuánto.
- 💾 **El modelo de voz ya no se vuelve a bajar**: el marcador de instalación
  apuntaba a un archivo que nunca existía, así que **cada arranque bajaba
  otros 39 MB** (y si fallaba, la escucha se caía). Ahora se descarga una
  sola vez y hay botón **«Reintentar»** si algo falla.
- 🐛 **Micrófono sin peleas**: al abrir y cerrar el asistente muy seguido
  ya no quedan dos escuchas pisándose (huellas corruptas o micrófono
  bloqueado para siempre).
- 🧭 **Menos batería y sin silencios raros**: el círculo en reposo anima 5
  veces por segundo en vez de 60; sin internet la respuesta sale con la voz
  del sistema **ya** (sin ~12 s de silencio esperando la nube); el
  historial se escribe sin trabar la animación; el eco del altavoz se
  filtra mejor (el asistente ya no se responde a sí mismo).
- ⚙️ **Ajustes más honestes**: «Probar overlay» ya no deja el servicio
  prendido para siempre, falta el permiso de notificación ya no bloquea el
  interruptor (Android 13+), el desbloqueo con PIN siempre tiene salida,
  borrar la voz registrada apaga también el modo (nada de protección de
  mentira) y si GitHub falla la consulta de actualización se repite en
  1 hora en lugar de esperar 20.

> **v1.9:** botón «Recordar mi voz» (5 segundos, todo en el teléfono),
> «Solo mi voz» con umbral 0,90 que solo se afina con lecturas tuyas, sin
> plan B mientras el modo esté encendido y pausa del micrófono al grabar.

## ✨ Novedades (v1.9)

- 🎙️ **Botón «Recordar mi voz»** (Ajustes → Voz): tocás el botón, hablás
  **5 segundos** (un saludo o tu nombre) y el asistente **guarda tu voz en
  el teléfono** — con cuenta regresiva en pantalla y confirmación «✓ Tu
  voz quedó identificada». Si hay otra persona hablando, no se registra.
- 🔒 **Solo esa voz**: al grabarla se enciende solo **«Solo mi voz»**:
  a partir de ahí «Oye Batman» **solo te responde a vos** — si habla otra
  persona ni se enciende (ni vibra ni dice nada). Botón aparte **«Borrar mi
  voz registrada»** si querés volver a empezar.
- 🎛️ **Sin pelea por el micrófono**: mientras se graba, el servicio **hace
  una pausa** de la escucha «Oye Batman» y al terminar vuelve solo; si el
  micrófono está ocupado se avisa en pantalla (nada de fallos silenciosos).
- 🔐 **Sin permiso no pasa nada raro**: si todavía no diste el permiso de
  micrófono, al tocar el botón se pide y la grabación arranca **sola** en
  cuanto lo otorgás.
- 🚪 **Cierre total (solo tu voz)**: umbral de identificación más estricto
  (**0,90** en vez de 0,85), la huella **solo se afina con lecturas muy
  tuyas** (una voz parecida ya no puede "empujar" el registro hacia ella),
  si no se puede leer la voz **no se abre** (no poder verificar ≠ ser vos) y
  si el motor de escucha falla **ya no cae al plan B** (que no verifica voz):
  se reintenta hasta que vuelva el micrófono. Antes, cualquier persona
  podía despertarlo cuando el plan B entraba en acción.

> **v1.8:** preguntas y errores siempre en voz alta, contactos más seguros
> (nunca marca al primero parecido), «¿qué es…?» se contesta con el cerebro,
> animación sin tirones y con menos batería, audio y caché del TTS limpios,
> «Después» en actualizaciones persistente y desbloqueo que no se pierde al
> girar.

## ✨ Novedades (v1.8)

- 🗣️ **Nunca más quedás sin respuesta**: con las acciones en silencio
  (por defecto) ahora **se contestan igual las preguntas y los errores** —
  «¿A qué hora pongo la alarma?», «Esa hora no existe», «Este teléfono no
  tiene linterna» se hablan en voz alta (antes solo vibraban).
- 🎯 **Llamadas más seguras**: «llama a Juana» solo marca si hay un
  contacto que **coincida de verdad** (exacto o por palabra del nombre, sin
  tildes): nunca más el primer contacto parecido del listado.
- ❓ **«¿Qué es…?» se contesta**: las preguntas van al cerebro en vez de
  abrir la app de Google a mitad de la frase.
- 🧠 **Más fluido**: contactos, estado de GPU y consulta de apps se
  resuelven en un hilo aparte (el círculo ya no tirea) y la animación se
  **apaga sola** cuando el círculo está oculto (menos batería).
- 🔊 **Audio siempre limpio**: al cortar una frase se libera el enfoque de
  audio (la música no queda bajada de más) y los .wav del TTS ya no se
  acumulan en la caché.
- 🔄 **Actualizaciones a la medida**: si tocás «Después», la misma versión
  no vuelve a aparecer (sí la próxima), los APK viejos se borran solos y
  el desbloqueo con huella **no se pierde al girar la pantalla**.
- 🧹 **Pulido general**: «Probar» ya no deja el servicio encendido para
  siempre, la descarga del modelo de escucha reintenta si falla, y el
  círculo no deja ventanas huérfanas si algo falla al abrirlo.

> **v1.7:** una sola voz (Fenrir), órdenes al instante (0,15 s), pantalla
> bloqueada con «Oye Batman», identificación de tu voz (solo tu voz te
> despierta) y permiso para abrir todas las apps.

## ✨ Novedades (v1.7)

- 🦇 **Una sola voz, la de Batman**: siempre la misma (la grave *Fenrir* de
  Gemini) y, sin internet, la voz del sistema. Se sacaron los respaldos que
  **cambiaban la voz a mitad de conversación** (otra voz de Gemini y el TTS
  de Google): ahora el tono es uno solo de principio a fin.
- ⚡ **Órdenes al instante**: el micrófono se abre a los **0,15 s** de decir
  «Oye Batman» (antes 0,3 s), el eco del altavoz se descarta y se vuelve a
  escuchar **al instante** (0,15 s), el silencio corta antes (**4 s** en vez
  de 6) y si el micrófono está ocupado se reintenta a los **0,25 s**.
- 🔒 **Hablando con el celular bloqueado**: si decís «Oye Batman» con la
  pantalla apagada o bloqueada, el asistente **enciende la pantalla solo
  para escuchar** (ventana invisible de 1×1 px que no toca nada), el círculo
  queda **visible y tocable sobre la pantalla de bloqueo** y, al terminar la
  charla, la pantalla vuelve a apagarse sola.
- 🗣️ **Solo tu voz lo despierta (identificación de voz)**: la primera
  persona que diga «Oye Batman» queda identificada como **dueña** — su
  huella de voz (26 valores calculados en el teléfono, sin internet ni
  modelos). Después, cada intento se compara: si habla otra persona, el
  asistente **no se activa** (ni vibra ni dice nada). En *Voz y escucha*
  están el switch **«Solo mi voz»** y el botón **«Volver a registrar mi
  voz»** por si la registró alguien de más.
- 📲 **Permiso para abrir todas las apps**: `QUERY_ALL_PACKAGES` → reconoce
  y abre **cualquier app instalada** (también las que antes no aparecían) y
  compara los nombres **sin tildes ni mayúsculas** («clash royale» encuentra
  *Clash Royale*).
- 🧹 **Pulido general**: ventana de bloqueo sin tareas huérfanas, micrófono
  de la palabra clave liberado siempre en su hilo, TTS con enfoque de audio
  en ambas rutas y textos de ajustes actualizados.

> **v1.6:** chat de cualquier persona, mensaje dictado con el texto escrito,
> abrir cualquier app instalada, «orden de una vez» tipo Siri, acciones en
> silencio (solo vibración), escucha y audio mejorados y barge-in «Oye
> Batman».

## ✨ Novedades (v1.6)

- 💬 **Mensaje de WhatsApp con el texto dictado**: *«Envía mensaje a Yuli
  diciendo ok, hola»* → abre el chat con el mensaje **ya escrito** (tocá
  «enviar»: WhatsApp no permite enviarlo solo, por seguridad del sistema).
  *«Mándale mensaje a María»* (sin texto) abre la conversación directo.
- 🗨️ **Chat de cualquier persona**: *«Abre el chat de Yuli»*, *«Chat con
  María»*, *«Escribe a Juan»* → busca el contacto en tu agenda y abre la
  charla en WhatsApp (o la app de WhatsApp si nombrás a la app).
- ⚡ **Orden de una vez (tipo Siri)**: decís *«Oye Batman»* y **seguís
  hablando de inmediato**: no esperás a que termine el saludo — se abre el
  micrófono a los 0,3 s y tu orden se cumple igual. Si lo que se escucha es
  el eco del propio altavoz (saludo o respuesta), se descarta y sigue
  escuchando. También **corta la respuesta** si le hablás mientras habla.
- 🤫 **Las acciones no hablan**: por defecto las órdenes (abrir apps,
  linterna, modo vibración, enviar mensajes…) se ejecutan **sin responder**,
  solo con una vibración corta. Saludos, hora y preguntas se contestan
  igual. Switch *«Confirmar acciones en voz alta»* si querés volver a
  oírlas.
- 🎧 **Escucha y audio mejorados**: resultados parciales (corta solo cuando
  dejás de hablar, sin cortarte a mitad de frase), 3 candidatos y elegida la
  mejor frase, dialectos es-CO → es-419 → es-ES con reintento automático,
  reintento silencioso si el micrófono está ocupado, y el TTS del sistema
  declarado como «voz de asistente» para una salida de audio más limpia.

> **v1.5:** tu nombre en lugar de «señor», el «×» cierra sin apagar (se
> puede decir «Oye Batman» de nuevo al instante), abrir cualquier app
> instalada y estado de GPU/temperatura/RAM/CPU por voz.

- 👤 **Tu nombre, no «señor»**: al iniciar aparece la tarjeta
  **«¿Cómo te llamás?»** — cargá tu nombre y el asistente te saluda y te
  responde con él («Buenas tardes, Jesús»). Sin nombre cargado, habla sin
  apodo. **Se acabó «señor»** en toda la app (también en el cerebro).
- 🔁 **«Oye Batman» cuantas veces quieras (como Siri)**: el **«×»** ya no
  apaga el asistente: solo **cierra** la ventana — corta lo que esté
  hablando, libera el micrófono y a los 0,3 s vuelve a escuchar «Oye Batman».
  Decís la palabra clave → tocás × → volvés a decir «Oye Batman» **sin mover
  nada más**. Para apagar de verdad: el switch de la app, la notificación
  **«Detener»** o la orden *«Apagá el asistente»*.
- 📲 **Abrí cualquier app instalada**: *«abre Free Fire»*, *«abre Mercado
  Libre»*, *«abre Instagram»*… busca por el nombre visible o el paquete entre
  **todas** las apps del teléfono (con verbo *abre / inicia / lanzá…*), no
  solo las del atajo conocido.
- 🎮 **Estado del teléfono mientras jugás**: *«¿Cómo está la GPU?»*,
  *«¿Cuánta temperatura tiene?»*, *«¿Cuánta RAM libre queda?»*, *«¿En cuánto
  está la CPU?»* — responde con **modelo de GPU** (leído del hardware),
  **grados**, **RAM libre/total**, **núcleos** y **batería** en segundos.
  (El % de uso real de la GPU lo bloquea Android sin root y lo dice con
  honestidad.)
- 🧠 **Modelo del cerebro nuevo**: `gemini-3.8-flash` con búsqueda de Google
  (el `gemini-2.0-flash` anterior fue dado de baja por Google).
- 🔑 **Link para conseguir la clave de búsqueda**: en *Zona protegida →
  Clave de búsqueda* hay un botón **«Conseguir mi clave gratis»** que abre
  <https://aistudio.google.com/apikey> directo desde la app; ahí se genera
  gratis y se pega en el campo de abajo (queda cifrada).

- 🔄 **Actualización automática desde la app** (v1.4): la propia app mira si
  hay versión nueva (en segundo plano, 1 vez cada 20 h) y avisa con una
  **notificación** o con una **tarjeta «Actualización disponible»** dentro de
  la app. Un toque en **«Actualizar»** baja el APK con **barra de avance** y
  abre el instalador del sistema: **sin entrar al navegador ni bajar nada a
  mano**. Si el sistema pide «instalar apps desconocidas», se habilita una
  vez y listo.
- 🦇 **Logo nuevo**: murciélago **blanco sobre negro** (diseño propio en alta
  resolución) en el icono, en la app y en el círculo flotante.
- 🎨 **Círculo sin recuadro**: las ondas y el halo se dibujan completos (nada
  se recorta). El dibujo va en **una ventana que jamás toca los toques** y los
  toques viven en otra ventana minúscula solo del tamaño del disco: la app de
  abajo **nunca queda bloqueada**.
- 🍎 **Modo Siri completo**: si no hablás, **no se cierra** — vuelve a escuchar
  en silencio (con una vibración corta) hasta 4 veces. Y tras responder
  **te sigue escuchando** (hasta 3 turnos seguidos) sin repetir «Oye Batman».
- ✋ **Tocá el círculo para cortarlo**: mientras habla o escucha, un toque lo
  detiene y escucha de inmediato (como tocar la onda de Siri).
- ⚡ **Respuestas cortas y ágiles**: máximo dos frases cortadas **en el borde
  de una palabra**, saludos cortos y micrófono que corta el silencio antes
  (ver v1.7).
- 💬 **Saludos con la pregunta bien formulada**: *«Buenas tardes. ¿En qué
  puedo ayudarle?»*, *«Aquí estoy. ¿En qué puedo colaborar?»*.
- 👔 **Voz de Batman (hombre)**: tono grave (0.68), voz masculina en español
  si el teléfono la trae, y en la nube la voz masculina **Fenrir** de Gemini.
- 🕶️ **Círculo oculto en segundo plano** (opción activada por defecto): el
  celular luce **normal**, sin logo flotante; el círculo aparece solo al decir
  «Oye Batman» o al tocarlo, y desaparece al volver al reposo.
- 🔋 **Segundo plano permanente**: pide **exención de optimización de
  batería** solo (para que el sistema no mate la escucha), usa
  `stopWithTask="false"` (el gesto de cerrar la app no lo apaga) y vuelve a
  encender **solo** al prender el celular o tras actualizar la app — nunca si
  lo apagaste a mano.
- 📞 **Llamadas directas**: *«Llamá al 300 555 1234»* o *«Llamá a María»*
  (busca el contacto) marca directo con el permiso **Teléfono**; sin él, abre
  el marcador con el número cargado.
- ☁️ **Preguntas a la nube**: Gemini con búsqueda de Google si hay clave; si
  no, responde con la **respuesta instantánea gratis de DuckDuckGo** en vez de
  quedarse sin contestar.
- 🔎 **Google**: *«Buscá recetas de pasta en Google»*, *«Abrí Google»*.
- 💬 **Mensajes**: *«Abrí mensajes»* (SMS) y *«Escribile a María en WhatsApp»*
  (busca el contacto y abre el chat).
- 📱 **Control del teléfono**: batería, WiFi, Bluetooth, ubicación, silencio,
  vibración, datos móviles y brillo por voz.
- ⚙️ **Permisos completos** en la app (micrófono, superposición,
  notificaciones, batería, cámara, contactos, teléfono e inicio automático);
  solo los tres esenciales bloquean el arranque, el resto es opcional.
- ⚙️ En la app: switch **«Voz humana (nube)»**, **«Círculo oculto en segundo
  plano»** y estado del motor de escucha.

> **v1.1:** voz humana en la nube (Gemini → sistema) y
> escucha offline **Vosk** (39 MB, una sola vez) para «Oye Batman» con el
> celular en el bolsillo.

---

## ⬇️ Descargar APK en tu teléfono

**[Tocá aquí para descargar Batman-Assistant.apk](https://github.com/saavedrajesusandrey-png/Nova-IA/releases/latest/download/Batman-Assistant.apk)**

1. Abrí el link desde el celular → *Descargar*.
2. Tocá el archivo descargado → *Instalar* (aceptá "fuentes desconocidas" si lo pide).
3. Abrí la app → desbloqueá con huella/PIN → otorgá los permisos con un toque → *Activar servicio Oye Batman*.

> **A partir de ahí ya no hace falta bajar nada a mano**: la app avisa sola
> cuando sale una versión nueva y la instala con un toque (ver *Novedades*).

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
| Contactos | «Escribile a María en WhatsApp» usando tus contactos |

Luego: **«Activar servicio Oye Batman»** (o **«Probar overlay ahora»** para ver el
círculo sin activar la escucha).

> **Primera vez con Vosk:** al activar el servicio se descarga el modelo de voz
> offline (39 MB, una sola vez) y la notificación muestra el estado. Mientras
> tanto, «Oye Batman» ya funciona con el reconocimiento del sistema.

> **Actualizaciones:** el APK está firmado con `signing.jks` (contraseña
> `android`), así que las nuevas versiones se instalan encima de la anterior.
> Si venís de una versión muy vieja y falla la firma, desinstalá una vez e
> instalá de nuevo.

---

## 🎙️ Cómo se usa

1. Decí **«Oye Batman»** (funciona con el celular en el bolsillo; o tocá el
   círculo para una prueba rápida).
2. La app saluda con una frase **corta y variada** según la hora, con la
   pregunta bien formulada: *«Buenas tardes. ¿En qué puedo ayudarle?»* o
   *«Aquí estoy. ¿En qué puedo colaborar?»*.
3. El micrófono se abre **en cuanto empezás a hablar**: si decís la orden
   seguida de «Oye Batman» no esperás el saludo (se corta solo); si no
   hablás, se abre igual a los 0,15 s (o al terminar el saludo).
4. Decí la orden → se ejecuta (las acciones se cumplen **en silencio**, con
   una vibración) o se responde en voz alta (2-3 oraciones) con la
   **voz humana** de la nube. Si querés oír también las acciones, activá
   *«Confirmar acciones en voz alta»*.
5. Si **no hablás**, no se cierra: vuelve a escuchar en silencio unas veces
   (con una vibración corta) y recién entonces vuelve al reposo.
6. **Modo Siri**: después de responder te **sigue escuchando** unos turnos más
   (hasta 3) sin tener que repetir «Oye Batman»; si guardás silencio, vuelve
   al reposo callado.
7. **Tocá el círculo** cuando está hablando o escuchando para **cortarlo** y
   que escuche de inmediato; el **«×»** solo **cierra** la ventana y deja
   «Oye Batman» activo para la siguiente (como Siri). El asistente se apaga
   con el switch de la app, la notificación «Detener» o *«Apagá el
   asistente»*.

Ejemplos de órdenes:

| Tipo | Ejemplos |
|---|---|
| Apps | *«Abrí WhatsApp»*, *«Abrí YouTube»*, *«Abrí la cámara»*, *«Abrí Spotify»* |
| Cualquier app | *«Abre Free Fire»*, *«Abre Mercado Libre»*, *«Abre Instagram»*, *«Inicia TikTok»* |
| Chat de alguien | *«Abre el chat de Yuli»*, *«Chat con María»*, *«Escribe a Juan»* |
| Mensaje dictado | *«Envía mensaje a Yuli diciendo ok, hola»*, *«Mándale mensaje a María que diga llego»* |
| GPU / gaming | *«¿Cómo está la GPU?»*, *«¿Cuánta temperatura tiene?»*, *«¿Cuánta RAM libre queda?»*, *«¿En cuánto está la CPU?»* |
| Google | *«Buscá recetas de pasta en Google»*, *«¿Qué es el bitcoin?»*, *«Abrí Google»* |
| Mensajes | *«Abrí mensajes»*, *«Escribile a María en WhatsApp»*, *«Abrí WhatsApp»* |
| Dispositivo | *«¿Cuánta batería queda?»*, *«Abrí WiFi»*, *«Modo vibración»*, *«Abrí Bluetooth»*, *«Abrí ubicación»* |
| Alarmas | *«Poné una alarma a las 7:30»*, *«Despiértame a las 8»* |
| Temporizador | *«Temporizador de 10 minutos»* |
| Llamadas | *«Llamá al 300 555 1234»*, *«Llamá a María»*, *«WhatsApp al 3005551234»* |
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
├── service/LockWakeActivity.kt      ← ventana 1×1 que prende la pantalla con el celular bloqueado
├── overlay/BatCircleView.kt        ← círculo con WindowManager (TYPE_APPLICATION_OVERLAY), onda radial reactiva
├── wake/WakeWordEngine.kt          ← interfaz limpia + fallback «Oye Batman» con SpeechRecognizer
├── wake/VoskWakeWordEngine.kt      ← escucha offline con Vosk + audio crudo para la huella de voz
├── wake/VoskModel.kt               ← descarga/carga del modelo español (39 MB, una vez)
├── voice/VoiceEngine.kt            ← orquesta voz humana + TTS del sistema, onDone fiable
├── voice/NaturalVoice.kt           ← Gemini TTS (voz única Fenrir) → voz del sistema
├── voice/VoicePrint.kt             ← huella de voz 100 % local (FFT + bandas mel, 26 valores)
├── voice/VoiceGate.kt              ← «solo mi voz»: registra al dueño y descarta a los demás
├── voice/VoiceEnroller.kt          ← botón «Recordar mi voz»: graba 5 s y guarda tu huella
├── voice/Greetings.kt              ← saludos variados por hora del día
├── voice/SpeechEngine.kt           ← STT es-CO → es-419 → es-ES + nivel de voz (RMS)
├── brain/CommandRouter.kt          ← intents locales: apps, alarmas, llamadas, música, linterna…
├── brain/AssistantBrainClient.kt   ← OkHttp + Gemini con Google Search Grounding (2-3 oraciones)
├── data/SecureStore.kt             ← API key cifrada (EncryptedSharedPreferences) → BuildConfig
├── data/AppPrefs.kt                ← preferencias (voz humana, «solo mi voz», huella, círculo…)
├── data/CommandLog.kt              ← historial local de órdenes
├── biometrics/BiometricGate.kt     ← BiometricPrompt (huella/rostro o PIN del sistema)
└── perms/PermissionChecker.kt      ← checklist de permisos
```

**Flujo estricto del servicio**

```
palabra clave / botón (Vosk offline, pantalla apagada)
   → wake.stop()                (libera el micrófono)
   → TTS: saludo variado (Greetings.next(), por hora del día)
   → STT: se abre a los 0,15 s o en cuanto el usuario habla
          (si lo escuchado es el eco del propio altavoz, se descarta
           y se sigue escuchando — nunca se atiende el eco)
   → CommandRouter (local o Gemini+Search)
   → TTS: respuesta corta con voz humana (nube → respaldo local)
          · las acciones se ejecutan en silencio (solo vibración)
          · si el usuario le habla mientras responde, se corta
   → wake.start()               (vuelve a escuchar «Oye Batman»)
```

**Orden del `CommandRouter`:** cortesía/hora/fecha → linterna → alarma →
temporizador → llamada/WhatsApp (número o contacto) → Google → mensajes →
**GPU/temperatura/RAM/CPU** → dispositivo (batería/WiFi/Bluetooth/ubicación/
silencio…) → apps (con verbo) → música/volumen → apps (suelto) → apagar
asistente → Gemini + búsqueda.

---

## 🔌 Motores extra (opcional)

- **Voz 100% offline:** ya incluido como respaldo (Vosk detecta «Oye Batman»
  sin internet). Si querés, agregá un modelo Vosk más grande (`vosk-model-es-0.42`,
  1.4 GB) en `wake/VoskModel.kt` para mejor precisión.
- **Wake word con menos batería (Picovoice Porcupine):** implementá
  `WakeWordEngine` (ver el esqueleto en `wake/WakeWordEngine.kt`) y cambialo en
  `BatmanOverlayService.onCreate()`: `wake = PorcupineWakeEngine(this)`.
- **Voz premium (ElevenLabs / OpenAI TTS):** implementá `speak(text, onDone)`
  como hace `NaturalVoice` y reemplazá esa clase; el flujo no cambia.
- **STT offline (Vosk):** reemplazá `SpeechEngine.listen(...)` por tu modelo Vosk.

---

## 🔐 Privacidad

- Sin internet excepto cuando pedís una consulta con búsqueda (Gemini).
- Historial, API key y preferencias viven en el almacenamiento **privado** de la app;
  la pantalla que los muestra exige **biometría/PIN** cada vez.
- `android:allowBackup="false"`: no se copia a la nube.
- La API key **nunca** se sube a un repositorio (`local.properties` está en `.gitignore`).

## 📋 Stack

Kotlin · minSdk 26 · targetSdk 35 · Jetpack Compose (Material 3) ·
BiometricPrompt · OkHttp · security-crypto · Coroutines · **Vosk (escucha offline)** ·
TTS en la nube (**Gemini, voz única *Fenrir***) con respaldo en la voz local del
teléfono · huella de voz 100 % en el dispositivo · sin librerías pesadas.
