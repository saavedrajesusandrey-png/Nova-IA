# 🦜 Loro Loco — aprende inglés hablando con un loro

Una **app para el celular** (PWA) que te enseña inglés de forma divertida:
un **loro realista en pantalla** (foto generada con IA) que **mueve el pico
cuando habla**, te escucha con el micrófono y **te corrige al instante**.
Además tiene **llamada con IA**: tú preguntas y él te contesta, con **voz humana**.

> Gratis, sin registro, sin anuncios. Solo necesitas internet para la llamada.

---

## ▶️ Cómo usarla

| Modo | Qué hace |
|---|---|
| 🗣 **Repite** | Loro Loco dice una frase en inglés y tú la repites al micrófono. Te da puntaje y te corrige. |
| 🔄 **Traduce** | Ves la frase en español y la dices en inglés. Si te atoras, toca la burbuja. |
| 📞 **Llamada** | **Hablas y te responde de verdad** (IA). Toca 🎙 y pregúntale en inglés **o en español**: te contesta y te **explica en tu idioma**, y si dices una frase del curso te la enseña con su **traducción oficial**. Pídele «enséñame una frase». |
| 📚 **Lecciones** | 16 temas × 10 frases (160 frases): saludos, restaurante, viajes, trabajo, transporte, tecnología… con tarjetas y mini-prueba. |
| 🎮 **Juego** | Reto relámpago: 10 preguntas, 12 segundos, combo de puntos y récord. |
| 🏆 **Perfil** | Nivel, XP, racha diaria, insignias y ajustes (voz y velocidad). |

---

## 📲 Instalarla en el celular

### Android (Chrome)
1. Abre la app en Chrome.
2. Menú **⋮** → **«Instalar aplicación»** (o *Añadir a pantalla de inicio*).
3. Confirma. Tendrás el icono 🦜 y se abrirá en pantalla completa.

### iPhone (Safari)
1. Ábrela en **Safari** (no en Chrome).
2. Botón **Compartir ⬆️** → **«Añadir a pantalla de inicio»** → **Añadir**.

> **Importante:** el micrófono solo funciona en **https://** (o en tu PC con
> `Iniciar-servidor.bat`). Si la abres con doble clic (`file://`) el
> reconocimiento de voz no estará disponible, pero el resto sí.

---

## 🤖 La llamada con IA

Al entrar en **📞 Llamada** verás el cartel amarillo **🚀 Activar la IA gratis**:

1. Tócalo **una sola vez**.
2. Se abre una ventana → crea tu **cuenta gratuita** con Google, Microsoft o
   Apple (solo la primera vez; Loro Loco no ve tu contraseña) y toca **Continue**.
3. Listo: a partir de ahí **Loro Loco te responde de verdad**, en inglés sencillo,
   con la traducción al español debajo y correcciones si te equivocas.
   **Si le hablas en español, te contesta y te explica en español**, y te
   muestra la frase en inglés para que la practiques; el micrófono se adapta
   solo a tu idioma.

- **Traducciones de la fuente**: si dices una frase de las lecciones (aunque
  esté dentro de una frase más larga), la traducción sale de `data.js`, la
  fuente del curso — no la inventa la IA.
- **«Enséñame una frase»**: el Loro elige una frase de tus lecciones sin
  terminar, te la explica en español y luego la dice en inglés para que la
  repitas en voz alta (así se practica la fluidez).

- **¿No quieres crear cuenta?** La llamada sigue funcionando en **modo
  básico** con respuestas de respaldo, para que nunca se rompa.
- El motor usado es **Puter.js** (gratis, sin clave que copiar). La app
  intenta además un servicio alternativo gratuito por si está disponible.

---

## 🔊 Que no suene robótico

La app prueba **tres niveles de voz**, en este orden:

1. **Voz humana (IA)** — al conectar la IA (ver arriba), Loro Loco habla con
   voces neuronales de alta calidad (AWS Polly *neural*): suena **natural,
   como una persona**. Se activa sola y se guarda un mensaje
   `🔊 Voz humana activada`.
2. **Voz natural de Google** — sin cuenta ni configuración, usa la voz neural
   de Google Translate (`translate_tts`): suena **humana**, no robótica.
   Aviso `🔊 Voz natural activada`.
3. **Voz del dispositivo** — último recurso si falla lo anterior.

Para afinar la voz del dispositivo, en **🏆 Perfil → Ajustes**:

1. **Velocidad de Loro Loco**: déjala en `0.9 – 1.0`.
2. **Voz de Loro Loco**: elige la voz que diga **“Online”**, **“Natural”** o
   **“Enhanced”** — suena más humana.
3. Si **no hay voces en inglés**: en Android ve a *Ajustes → Idioma y voz →
   Google → Texto a voz → Instalar voces → Inglés*. En iPhone ya vienen.

---

## 📁 Estructura

```
loro-ingles/
├── index.html      ← estructura de la app
├── styles.css      ← diseño (tema tropical, para el pulgar)
├── data.js         ← 160 frases, chistes y respuestas (en inglés y español)
├── app.js          ← voz, micrófono, lecciones, juego, perfil
├── call.js         ← la llamada con IA
├── manifest.json   ← manifiesto PWA (para instalar)
├── sw.js           ← service worker (funciona sin internet)
├── assets/
│   └── loro-real.jpg ← retrato realista del loro (imagen generada con IA)
└── icons/          ← iconos 192 / 512 / favicon
```

No hay dependencias: es HTML + CSS + JavaScript puros.

---

## 🌐 Publicarla (para abrirla desde el celular)

Esta carpeta está dentro del repositorio **Nova-IA** (GitHub Pages):

1. Sube la carpeta `loro-ingles` a GitHub.
2. Ábrela en `https://saavedrajesusandrey-png.github.io/Nova-IA/loro-ingles/`
3. Instálala desde ahí (el micrófono y la instalación funcionan en https).

En local: ejecuta `Iniciar-servidor.bat` en la carpeta raíz y abre
`http://127.0.0.1:8000/loro-ingles/`.

---

## 🔒 Privacidad

- Tu progreso (XP, racha, lecciones) se guarda **en tu navegador**.
- En la llamada, solo el texto que dices viaja al servicio de IA para
  generar la respuesta. No hay base de datos ni cuentas.
- El micrófono solo se enciende cuando tú tocas 🎙.

---

Hecho con 💚 para practicar inglés todos los días. 🦜
