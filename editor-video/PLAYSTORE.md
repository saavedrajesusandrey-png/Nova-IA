# 📱 Cómo publicar NovaCut en Google Play Store

NovaCut es una **PWA** (app web instalable). Para Play Store se empaqueta como **TWA**
(Trusted Web Activity) usando [PWABuilder](https://www.pwabuilder.com) — no necesitas
programar nada más. Sigue estos pasos:

---

## 0️⃣ Requisitos previos

- [ ] Que NovaCut esté **publicada en internet** con HTTPS.
      La más fácil: sube el proyecto a **GitHub Pages** (gratis):
      https://saavedrajesusandrey-png.github.io/Nova-IA/editor-video/
      (mientras tanto también sirve probar con `https://` en tu servidor).
- [ ] Una cuenta de **Google Play Console** (cuesta **USD 25** una sola vez):
      https://play.google.com/console
- [ ] Un **ordenador** con Chrome (para firmar el paquete).

> ✅ Ya tienes todo lo de Play Store en orden: `manifest.json` con iconos 192/512,
> `start_url`, `scope`, colores y nombre. Solo hay que empaquetarlo.

---

## 1️⃣ Empaqueta la app con PWABuilder

1. Abre **https://www.pwabuilder.com**.
2. Pega la URL de tu app (la de GitHub Pages) y pulsa **Start**.
3. PWABuilder analiza el manifiesto → pulsa **Package for stores**.
4. Elige **Android** → **Download Package**.
   - Te pedirá iniciar sesión (cuenta Microsoft/gratuita) para generar el paquete.
5. Descargas un **ZIP** que contiene:
   - `app-release.aab` ← el archivo que subes a Play Store
   - `assetlinks.json` ← verificación de dominio
   - instrucciones de firma

## 2️⃣ Firma el paquete (.aab)

Play Store exige que la app esté **firmada con tu llave**:

1. En el ZIP viene un `.keystore` y las instrucciones. Si no, crea tu llave con:
   ```
   keytool -genkey -v -keystore novacut.keystore -alias novacut -keyalg RSA -keysize 2048 -validity 10000
   ```
   (guarda muy bien la contraseña y el archivo `.keystore` — si los pierdes,
   no podrás actualizar la app).
2. Firma con `jarsigner` o usa **Android Studio** (*Build → Generate Signed Bundle*).
   PWABuilder también tiene **Cloud APK** que firma por ti si prefieres.

## 3️⃣ Crea la app en Play Console

1. Entra a https://play.google.com/console → **Crear app**.
2. **Nombre:** `NovaCut · Editor de videos con IA`
   **Idioma:** Español · **Gratuita** · **App** → **Juegos** no.
3. **Formulario de datos obligatorios:**
   - **Datos de seguridad:** la app **no recopila datos personales**.
     Marca: *no se recopilan datos*, *se cifran en tránsito*, *puedes solicitar borrado*.
   - La **IA de creación** envía solo el texto de tu prompt a servicios gratuitos
     externos (Pollinations / Stable Horde) — menciónalo en la descripción.
   - **Política de privacidad:** obligatoria. Crea una página gratuita
     (GitHub Pages, Notion, etc.) diciendo que todo se procesa en tu dispositivo y
     pega su URL.
   - **Clasificación por edad:** responde el cuestionario (sin contenido violento
     → suele salir **PEGI 3 / Todo público**).
4. **Ficha de la app:**
   - Descripción corta y larga (usa la del `README.md`).
   - **Capturas:** al menos 2 de teléfono (1080×1920 px). Las sacas del emulador
     o de tu celular con la app abierta.
   - **Icono 512×512** → usa `icons/icon-512.png`.
   - Categoría: **Foto y video**.
5. **Versionado:** `versionCode: 1`, `versionName: 1.0`.

## 4️⃣ Sube y publica

1. Play Console → **Producción** (o primero **Pruebas internas** para probar
   en tu propio celular — recomendado).
2. Sube el `app-release.aab`.
3. Espera la revisión automática (minutos a horas) y, si sale *Aprobada*,
   pulsa **Publicar**. 🎉

---

## 💡 Consejos

- **Empieza por Pruebas internas**: agregas tu correo como probador y instalas
  la app con un enlace antes de hacerla pública.
- **Actualizaciones:** solo subes un `.aab` con `versionCode` mayor; PWABuilder
  vuelve a empaquetar desde tu URL (sube los cambios a GitHub Pages primero).
- **¿Play pide algo raro?** Responde "no recopila datos" con sinceridad: NovaCut
  no tiene servidores propios ni cuentas.
- Alternativa técnica: [Bubblewrap CLI](https://github.com/GoogleChromeLabs/bubblewrap)
  (para quien prefiera la terminal).

Hecho con PWABuilder + Play Console. ¡A publicar! 🚀
