# 🚀 Nova IA

**Una página web con inteligencia artificial que crea, edita y guarda código por ti — gratis.**

> 🌐 **Úsala ya desde el celular o cualquier navegador:**
> **https://saavedrajesusandrey-png.github.io/Nova-IA/**
> (también puedes descargar esta carpeta y abrir `index.html` con doble clic)

Le pides lo que quieras y ella escribe el código, lo muestra en vivo, lo corrige cuando se lo pides
y lo guarda en tu computador (o en tu móvil, descargándolo).

> Estilo Claude / ChatGPT / Gemini: conversación libre + generación de código + vista previa en vivo.

---

## ▶️ Cómo usarla (elige una)

### Opción A — La más fácil: doble clic
1. Abre la carpeta `nova-ia`.
2. **Doble clic en `index.html`** → se abre en tu navegador (Chrome, Edge o Brave).
3. Escribe tu idea en el chat y listo.

### Opción B — Con servidor local (recomendada en PC)
Permite **leer y escribir archivos y carpetas directamente en tu computador**.
1. Doble clic en **`Iniciar-servidor.bat`** (necesitas [Python](https://www.python.org/downloads/), marca *Add Python to PATH*).
2. Se abre solo en `http://127.0.0.1:8000`.
3. Los archivos que pides a la IA se guardan en la carpeta **`sitios/`**.
4. Cierra la ventana negra para detener el servidor.

> Para usarla **desde el celular**: ejecuta `Iniciar-servidor.bat --lan` en tu PC y desde el móvil
> abre la dirección IP que aparece en pantalla (misma Wi-Fi). Luego, en ⚙️ Configuración →
> *Dirección del servidor*, pon esa IP.

### Opción C — Solo con el navegador (móvil o sin instalar nada)
- Todo el chat, el código y la vista previa funcionan igual.
- Los archivos se guardan en el navegador y se **descargan** (botón ⬇ o ⬇ ZIP).
- En PC con Chrome/Edge, el botón **📂 Carpeta** te deja elegir una carpeta real de tu equipo:
  la IA escribe y edita los archivos ahí directamente.
- El botón **📁 Guardar en carpeta** (bajo cada respuesta con código) **crea la carpeta que le
  pidas a la IA** — por ejemplo *«crea una carpeta llamada joyeriaaa»* — con todos los archivos
  dentro. En celular, en vez de la carpeta descarga un **ZIP con ese mismo nombre**.

---

## 📱 Nova IA en el celular

1. Abre en el navegador del móvil: **https://saavedrajesusandrey-png.github.io/Nova-IA/** (sin instalar nada).
2. **Instálala como app** (botón 📲 **Instalar** arriba): en Android elige *«Instalar aplicación»*
   en el menú de Chrome; en iPhone, en Safari toca **Compartir ⬆️ → Añadir a pantalla de inicio**.
   Así la abres con su propio icono 🚀, en pantalla completa y **funciona sin internet**
   (el chat con IA sí necesita red).
3. **Se adapta sola**: detecta automáticamente si estás en celular o PC y cambia la interfaz
   (en celular la vista previa se abre sola al aplicar código y los botones son grandes para el pulgar).
4. Chatea igual que en PC: la IA **primero te hará 2-4 preguntas** para conocer los requisitos
   (tipo de web, colores, secciones…) y luego creará el sitio.
5. **📷 Adjunta imágenes** con el botón de la cámara: abre la galería o la cámara; la foto se
   guarda en el proyecto (`assets/…`) y la IA la usa como logo o ilustración. En PC también
   puedes pegarla con **Ctrl+V**.
6. Para llevártelo: **⬇ ZIP** (se abre en Descargas) o **📁 Guardar en carpeta** (nombre que
   le pidas a la IA).
7. Para verla en vivo usa la pestaña **👁 Vista previa**; el editor **`</>` Código** también
   está optimizado para pantalla chica (sin zoom automático y botones grandes al alcance del pulgar).

---

## ✨ Qué puede hacer

| Función | Cómo |
|---|---|
| Crear páginas web completas | Escribe: *«haz una web de una panadería con menú y pedidos»* |
| Editar lo que ya existe | *«pon el fondo en negro y agrega un formulario de contacto»* |
| Verlo en vivo al instante | Pestaña **👁 Vista previa** (escritorio / tablet / móvil) |
| Corregir a mano el código | Pestaña **`</>` Código** con editor; **Ctrl+S** guarda y refresca la vista previa |
| Ver errores y `console.log` | Pestaña **🖨 Consola** |
| Guardar en tu PC | **📂 Carpeta** o **Iniciar-servidor.bat** |
| **Crear la carpeta que pidas** (p. ej. `joyeriaaa`) | **📁 Guardar en carpeta** bajo la respuesta: en PC la crea donde elijas; en celular descarga el ZIP con ese nombre |
| Llevártelo a otro lado | **⬇ ZIP** (todo el proyecto comprimido) |
| Agregar archivos existentes | Arrastra y suelta sobre la ventana, o **⬆ Subir** |
| **Adjuntar imágenes** (logo, foto) | **📷** en el chat (galería/cámara en móvil, archivo o **Ctrl+V** en PC): se guarda en `assets/` y la IA la usa |
| Que la IA te pida los requisitos | Si tu idea es vaga, responde **2-4 preguntas** (tipo, colores, secciones…) antes de generar — como ChatGPT |
| **Instalarla como app** | Botón **📲 Instalar**: icono propio, pantalla completa y editor que funciona **sin internet** |
| Trabajar en el móvil | Chat, vista previa y descargas; servidor local desde tu PC con `--lan` |

---

## 🧠 Motores de IA · rotación automática (⚙️ Configuración)

**Nunca te frena un límite.** Nova usa varios motores en cadena: si el principal se queda sin cupo
(429), falla o está mal configurado, pasa **solo** al siguiente motor disponible y sigue respondiendo.
Al terminar ves un aviso como *«⚠️ Gratis no respondió (429) → probando Gemini»*.

Motores disponibles (puedes activar **todos los que quieras**):

1. **Gratis sin clave** *(por defecto)* — servicio público gratuito, sin registro ni tarjeta.
   Funciona desde el primer momento; puede tener límites de uso, pero la rotación lo compensa.
2. **OpenRouter** — clave **gratuita** en [openrouter.ai/keys](https://openrouter.ai/keys); usa los
   modelos con `:free` (sin tarjeta). Respaldo excelente.
3. **Google Gemini** — clave gratuita en [aistudio.google.com](https://aistudio.google.com/apikey).
4. **Groq** — [console.groq.com/keys](https://console.groq.com/keys), nivel gratuito, muy rápido.
5. **DeepInfra** — [deepinfra.com/dash/api_keys](https://deepinfra.com/dash/api_keys), gratis.
6. **Otro compatible con OpenAI** — LM Studio, Ollama o tu propia API.

En *⚙️ Configuración → Empezar siempre por* eliges el motor principal; el resto entra en rotación
automática cuando haga falta. Los motores sin clave se saltan solos (no gastas nada).

**Además, Nova se repara sola:**
- Si el motor corta la respuesta a mitad (límites de salida), **pide el archivo completo pero más corto** y lo reemplaza automáticamente.
- Si la petición es demasiado grande para el motor gratis (16.000 caracteres), **recorta el contexto y reintenta**.
- Si el `index.html` viene incompleto o referencia `styles.css`/`app.js` que no llegaron, **se los pide a la IA automáticamente** y los aplica (1 sola petición por archivo que falte).

También puedes personalizar las **instrucciones** que recibe la IA (mismo cuadro de configuración).

---

## 🎬 NovaCut · Editor de videos e imágenes con IA (app incluida)

En la carpeta **`editor-video/`** viene **NovaCut**, un editor de videos **e imágenes** para celular
(PWA, se instala como app) que funciona **100% en tu navegador** — nada se sube a internet
(solo la creación con IA usa servicios gratuitos de imagen).

| Función | Qué hace |
|---|---|
| ✨ **Auto-mejora (IA)** | Analiza el video y ajusta solo brillo, contraste y saturación |
| 💎 **Calidad 4K (IA)** | Sube la nitidez de verdad (filtro de enfoque), mejora el contraste y exporta un nivel por encima (1080p → 2K → 4K) |
| 🎬 **Detectar escenas (IA)** | Marca en la línea de tiempo los cambios de plano |
| ✂️ **Quitar silencios (IA)** | Recorta solo el inicio y el fin donde no hay sonido |
| 🪄 **Modo mágico** | Ejecuta todas las anteriores de una vez |
| ✨ **Crear video con IA (texto)** | Escribes tu idea y la IA dibuja cada escena y las anima en un video con movimiento, textos y música |
| 🖼️ **Editor de imágenes** | Filtros, textos, rotación, ✨ auto-mejora, 💎 nitidez + guardar al doble de tamaño en PNG sin pérdida |
| 🎚️ Filtros | Presets (Cine, Vintage, Noir, Frío, Cálido, Vibrante, Suave) + 8 controles manuales (incluye **nitidez**) |
| 📝 Textos | Varios textos, colores, sombra, y se arrastran con el dedo sobre el video |
| 📐 Formato | 9:16 (Reels/TikTok), 1:1, 4:5, 16:9, rotar y voltear |
| 🎵 Audio | Volumen del video + música de fondo que se mezcla al exportar |
| ⏱ Recorte | Inicio/fin arrastrables, marcadores ▸| / |◂ y navegación por escenas |
| ⬇ Exportar video | **720p · 1080p FHD · 2K · 4K UHD**, se descarga o se comparte |
| ⬇ Guardar imagen | PNG sin pérdida a resolución completa (×2 con 💎) |

**Sobre la creación con IA:** usa el servicio gratuito *Pollinations* (~1 imagen cada 45 segundos)
y, si está saturado, la cola gratuita de *Stable Horde*. No necesita claves ni cuentas.

**Para usarla:**
1. Con el servidor local: `Iniciar-servidor.bat` → `http://127.0.0.1:8000/editor-video/`
2. O en GitHub Pages: `https://saavedrajesusandrey-png.github.io/Nova-IA/editor-video/`
3. O doble clic en `editor-video/index.html` (modo navegador).

En el celular: ábrela y toca **📲 Instalar** (Chrome → *Instalar aplicación*, iPhone → *Compartir → Añadir a pantalla de inicio*).
Recomendado **Chrome / Edge** para exportar video (usa MediaRecorder).

### 🏪 Publicarla en Google Play Store

NovaCut es una PWA y se empaqueta como **TWA** sin programar nada más.
La guía paso a paso está en **[`editor-video/PLAYSTORE.md`](editor-video/PLAYSTORE.md)**:
PWABuilder → paquete `.aab` → Play Console (USD 25 una sola vez) → publicar.

---

## 📈 Crece · Panel de crecimiento real (app incluida)

En **`sitios/crecer/`** viene **Crece**, una app para medir y hacer crecer tus cuentas de
YouTube, TikTok, Instagram y Facebook **con datos reales** — sin bots ni seguidores fake.

| Sección | Qué hace |
|---|---|
| 📊 **Panel** | Seguidores totales, crecimiento de 7 días, engagement medio, curva de historial y puntaje /100 |
| 🔗 **Cuentas** | YouTube se conecta con la **API oficial de Google** (gratis): trae suscriptores, vistas y métricas de tus últimos videos |
| 🎬 **Contenido** | Registro de publicaciones → top, **heatmap de mejor día y hora** y engagement por pieza |
| 🚀 **Plan** | Meta semanal, racha diaria, plan de 7 días con ideas según tu nicho y reglas que funcionan |

**Para usarla:**
1. En GitHub Pages: `https://saavedrajesusandrey-png.github.io/Nova-IA/sitios/crecer/`
2. Con el servidor local: `Iniciar-servidor.bat` → `http://127.0.0.1:8000/sitios/crecer/`
3. O doble clic en `sitios/crecer/index.html`.

En el celular: toca **📲 Instalar** y la dejas como app (funciona sin internet una vez abierta).
Tus datos se guardan en el navegador y, con el servidor local, también en
`sitios/crecer/crece-datos.json`. Guía completa: `sitios/crecer/README.md`.

---

## 📁 Estructura

```
nova-ia/
├── index.html              ← ábrelo o sírvelo
├── manifest.json           ← manifiesto PWA (para instalar la app)
├── sw.js                   ← service worker (funciona sin internet)
├── favicon.ico             ← icono de la pestaña
├── icons/                  ← iconos PNG (192/512/apple-touch) para PWA
├── editor-video/           ← 🎬 NovaCut: editor de videos con IA (PWA aparte)
├── Iniciar-servidor.bat    ← servidor local con un clic (Windows)
├── assets/
│   ├── styles.css          ← interfaz (tema oscuro)
│   ├── util.js             ← utilidades, markdown, toasts
│   ├── zip.js              ← generador de ZIP sin dependencias
│   ├── store.js            ← configuración y conversaciones
│   ├── ai.js               ← motores de IA con streaming
│   ├── preview.js          ← vista previa en vivo + consola
│   ├── files.js            ← carpetas, servidor, subidas, descargas
│   └── app.js              ← chat, editor y todo el cableado
├── server/
│   └── servidor.py         ← servidor local (solo biblioteca estándar)
└── sitios/                 ← aquí se guardan tus proyectos (con servidor)
    └── crecer/             ← 📈 Crece: panel de crecimiento real (PWA)
```

No hay dependencias que instalar: todo es HTML, CSS y JavaScript puro + Python estándar.

---

## 🔒 Privacidad

- Tus **conversaciones y archivos se guardan en tu navegador** (y en tu carpeta/servidor si los usas).
- **No hay backend propio**: las peticiones van directamente al motor de IA que elijas.
  Si usas el motor *gratis*, tu mensaje viaja al servicio público gratuito correspondiente.
- El servidor local solo escucha en tu computador (o en tu red local con `--lan`).

---

## 🩺 Problemas frecuentes

| Problema | Solución |
|---|---|
| «no respondió (429) → probando…» | Va bien: es la rotación cambiando de motor automáticamente |
| «La petición es demasiado grande (413)» | Nova ya recorta y reintenta solo; si insiste, empieza un chat nuevo |
| «No se pudo conectar con el servicio de IA» | Revisa tu internet; o activa más motores en ⚙️ (OpenRouter/Gemini gratis) |
| «Límite de uso alcanzado (429)» en todos los motores | Espera unos minutos o agrega una clave gratuita (OpenRouter `:free`, Gemini, Groq) |
| «No se pudo conectar… CORS» en tu propia clave | El proveedor debe permitir llamadas desde el navegador (OpenRouter sí lo hace) |
| El botón 📂 Carpeta no aparece | Usa Safari/Firefox o el servidor local (esa API es de Chrome/Edge) |
| `Iniciar-servidor.bat` no abre | Instala Python y marca *Add Python to PATH*; o prueba `python server\servidor.py --port 9080` |
| Puerto ocupado | `python server\servidor.py --port 9080` |
| La vista previa no muestra imágenes | Sube las imágenes al proyecto (arrastrarlas) o usa el servidor local |

---

## 💡 Trucos

- **Ctrl+S** en el editor guarda el archivo y actualiza la vista previa.
- Escribe `Shift+Enter` para salto de línea en el chat.
- Pide **varios archivos a la vez**: la IA devuelve `index.html`, `styles.css` y `app.js` juntos.
- Si la IA devuelve código pero no lo aplica, pulsa **📥 Aplicar al proyecto** bajo la respuesta.
- Para empezar de cero, borra los archivos con 🗑 y pide una web nueva.

---

Hecho para crear sin cobros ni instalaciones raras. ¡A crear! 🚀
