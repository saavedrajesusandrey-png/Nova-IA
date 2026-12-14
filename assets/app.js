/* ============================================================
   Nova IA — lógica principal de la aplicación
   ============================================================ */
(function () {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const $$ = (s, root) => Array.from((root || document).querySelectorAll(s));

  const state = {
    streaming: false,
    ctrl: null,
    currentFile: null,
    dirty: false,
    streamEl: null,
    streamMsg: null,
    lastPaint: 0,
    autoSaveTimer: null,
    attachments: [],      // imágenes pendientes de enviar en el composer
    deferredPrompt: null, // evento beforeinstallprompt (instalación PWA)
  };

  /* dispositivo detectado en el <head>: 'pc' | 'movil' */
  function isMovil() { return document.documentElement.dataset.device === 'movil'; }

  /* actualiza la detección PC ↔ móvil; en celular nunca se abre la consola */
  function updateDevice() {
    const coarse = window.matchMedia && matchMedia('(pointer:coarse)').matches;
    const chico = Math.min(screen.width, screen.height) <= 820;   // pantalla física pequeña
    document.documentElement.dataset.device = (coarse || chico) ? 'movil' : 'pc';
    if (isMovil()) {
      const activa = document.querySelector('.tab-btn.active');
      if (activa && activa.dataset.tab === 'console') switchTab('preview');
    }
  }

  /* =========================================================
     UTILIDADES DE UI
     ========================================================= */
  function copyText(text) {
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); U.toast('Copiado al portapapeles', 'ok'); }
      catch (e) { U.toast('No se pudo copiar', 'err'); }
      ta.remove();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text)
        .then(() => U.toast('Copiado al portapapeles', 'ok'))
        .catch(fallback);
    } else fallback();
  }

  function iconFor(name) {
    const ext = String(name).split('.').pop().toLowerCase();
    if (['html', 'htm'].includes(ext)) return '🌐';
    if (ext === 'css' || ['scss', 'sass', 'less'].includes(ext)) return '🎨';
    if (['js', 'mjs', 'jsx', 'ts', 'tsx'].includes(ext)) return '⚙️';
    if (ext === 'json') return '🧾';
    if (['md', 'txt'].includes(ext)) return '📝';
    if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico'].includes(ext)) return '🖼️';
    return '📄';
  }

  function isNearBottom() {
    const box = $('#messages');
    return box.scrollHeight - box.scrollTop - box.clientHeight < 160;
  }
  function scrollBottom(force) {
    const box = $('#messages');
    if (force || isNearBottom()) box.scrollTop = box.scrollHeight;
  }

  /* =========================================================
     LISTA DE CONVERSACIONES
     ========================================================= */
  function renderChatList() {
    const box = $('#chatList');
    if (!box) return;
    if (!Store.chats.length) {
      box.innerHTML = '<div class="chat-empty">Aún no hay conversaciones.<br>' +
        'Escribe tu primera idea abajo y quedará guardada aquí. ✨</div>';
      return;
    }
    box.innerHTML = Store.chats.map((c) => {
      const active = c.id === Store.activeId ? ' active' : '';
      const n = (c.messages || []).length;
      const cuando = U.timeAgo(c.updated || c.created || Date.now());
      const meta = n + (n === 1 ? ' mensaje' : ' mensajes') + ' · ' + cuando;
      return '<div class="chat-item' + active + '" data-chat="' + c.id + '" title="' + U.esc(c.title || 'Nuevo chat') + '">' +
        '<span class="ci-main">' +
          '<span class="ctitle">' + U.esc(c.title || 'Nuevo chat') + '</span>' +
          '<span class="cmeta">' + meta + '</span>' +
        '</span>' +
        '<button class="cdel" data-delchat="' + c.id + '" title="Eliminar chat">🗑</button>' +
        '</div>';
    }).join('');
  }

  /* =========================================================
     MENSAJES
     ========================================================= */
  function actionsFor(m, idx, isLast) {
    const btns = [];
    btns.push('<button class="action-btn" data-action="copy" data-mi="' + idx + '">📋 Copiar</button>');
    if (m.role === 'assistant' && isLast && !state.streaming) {
      btns.push('<button class="action-btn" data-action="retry" data-mi="' + idx + '">↻ Regenerar</button>');
    }
    if (m.role === 'assistant' && m.content && !m.applied && U.extractCodeBlocks(m.content).length) {
      btns.push('<button class="action-btn primary" data-action="apply" data-mi="' + idx + '">📥 Aplicar al proyecto</button>');
    }
    if (m.role === 'assistant' && m.content && Files.list().length &&
        (m.applied || U.extractCodeBlocks(m.content).length)) {
      btns.push('<button class="action-btn primary" data-action="savefolder" data-mi="' + idx + '">📁 Guardar en carpeta</button>');
    }
    if (m.role === 'error') {
      btns.push('<button class="action-btn primary" data-action="retry" data-mi="' + idx + '">↻ Reintentar</button>');
    }
    return btns.length ? '<div class="msg-actions">' + btns.join('') + '</div>' : '';
  }

  function appliedBar(m, idx) {
    if (!m.applied || !m.applied.length) return '';
    const files = m.applied.map((n) =>
      '<button class="action-btn" data-action="openfile" data-name="' + U.esc(n) + '">' + iconFor(n) + ' ' + U.esc(n) + '</button>'
    ).join(' ');
    return '<div class="applied-bar">✅ Actualizado en el proyecto: ' + files + '</div>';
  }

  function msgElement(m, idx, isLast) {
    const div = document.createElement('div');
    const role = m.role === 'user' ? 'user' : m.role === 'error' ? 'error' : 'assistant';
    div.className = 'msg ' + role;
    div.dataset.mi = String(idx);

    const ico = role === 'user' ? '🙋' : role === 'error' ? '⚠️' : '🚀';
    const label = role === 'user' ? 'Tú' : role === 'error' ? 'Error' : 'Nova IA';

    /* sello del motor que respondió (como los modelos reales de IA) */
    const badge = (role === 'assistant' && (m.engine || m.model))
      ? '<span class="model-badge" title="Motor de IA que generó esta respuesta">⚡ ' +
        U.esc(m.label || m.engine) + (m.model ? ' · ' + U.esc(m.model) : '') + '</span>'
      : '';

    const imgs = (m.images && m.images.length)
      ? '<div class="msg-images">' + m.images.map((im) => {
          // la imagen vive en el proyecto (Files.binaries); el dataUrl es solo
          // respaldo de los mensajes antiguos (evita duplicar y llenar la caché)
          const src = im.dataUrl || Files.binaries[im.path] || '';
          if (!src) return '';
          return '<img src="' + U.esc(src) + '" alt="' + U.esc(im.name || 'imagen') +
            '" loading="lazy" title="' + U.esc(im.path || im.name || 'imagen') + '">';
        }).join('') + '</div>'
      : '';

    div.innerHTML =
      '<div class="avatar">' + ico + '</div>' +
      '<div class="msg-body">' +
        '<div class="msg-role">' + label + badge + '</div>' +
        imgs +
        '<div class="md"></div>' +
        appliedBar(m, idx) +
        actionsFor(m, idx, isLast) +
      '</div>';

    div.querySelector('.md').innerHTML = U.mdToHtml(m.content);
    return div;
  }

  function renderMessages(forceScroll) {
    const box = $('#messages');
    const chat = Store.active;
    const wasNear = isNearBottom();

    $$('.msg', box).forEach((el) => el.remove());
    $('#emptyState').hidden = !!(chat && chat.messages.length);

    if (chat) {
      chat.messages.forEach((m, i) => box.appendChild(msgElement(m, i, i === chat.messages.length - 1)));
    }
    scrollBottom(forceScroll || wasNear);
  }

  /* =========================================================
     APLICACIÓN DE CÓDIGO AL PROYECTO
     ========================================================= */
  /* Se aplica solo si el usuario pide una acción sobre algo del sitio web.
     Si solo pregunta, se muestra el botón "Aplicar al proyecto". */
  const ACTION_RE = /\b(haz|haga|hacer|hazme|hágame|crea|créeme|creame|construye|diseña|disena|agrega|agregar|añade|añadir|anade|anadir|añádeme|cambia|cambiar|modifica|modificar|edita|editar|correg|corrige|mejora|quita|elimina|pon|pón|actualiza|reescribe|escribe|genera|monta|arma|necesito|quiero|usa|utiliza|hazlo|créalo|crealo)\b/i;
  const CONTEXT_RE = /\b(página|pagina|web|sitio|landing|portafolio|tienda|juego|formulario|archivo|archivos|carpeta|código|codigo|css|html|javascript|diseño|diseno|sección|seccion|botón|boton|estilo|fondo|menú|menu|header|footer|hero|banner|colores|plantilla|plantillas|proyecto|app|blog|cv|curriculum)\b/i;

  /* Auto-aplicar solo cuando hay código y el usuario pidió una acción
     sobre el sitio (o el proyecto está vacío y pidió crear algo).
     Si solo pregunta, se ofrece el botón "Aplicar al proyecto". */
  function shouldAutoApply(text, response) {
    const blocks = response ? U.extractCodeBlocks(response) : [];
    if (!blocks.length) return false;
    const named = blocks.some((b) => b.file);          // la IA ya nombró los archivos
    const accion = ACTION_RE.test(text);
    const contexto = CONTEXT_RE.test(text);
    if (accion && (contexto || named)) return true;
    if (named && contexto) return true;                // respondió a los requisitos con archivos
    if (accion && !Files.list().length) return true;   // proyecto vacío: se crea todo
    return false;
  }

  function extractFilesFrom(msg) {
    const blocks = U.extractCodeBlocks(msg.content);
    const used = new Set();
    const out = [];
    for (const b of blocks) {
      let name = String(b.file || '').replace(/^\.?\//, '').trim();
      if (!name) name = U.defaultFileName(b.lang, []);
      if (!name || used.has(name)) continue;
      if (!b.code || !b.code.trim()) continue;
      used.add(name);
      out.push({ name, content: b.code });
    }
    return out;
  }

  function applyToProject(msg, manual) {
    const files = extractFilesFrom(msg);
    if (!files.length) {
      if (manual) U.toast('Esta respuesta no contiene archivos completos para aplicar.', 'info');
      return 0;
    }
    const good = files.filter((f) => !isInvalidFile(f));
    const bad = files.filter(isInvalidFile);

    if (good.length) {
      Files.setMany(good);
      msg.applied = good.map((f) => f.name);
      U.toast(good.length + ' archivo(s) aplicados al proyecto', 'ok');
      if (Store.settings.autoRefresh) Preview.render(true);
      // en móvil se abre sola la vista previa para ver el resultado
      if (isMovil()) setTimeout(openPreviewPanel, 350);
    } else {
      msg.applied = [];
      U.toast('La IA envió el archivo incompleto: pidiendo la versión completa…', 'info', 5000);
    }
    if (bad.length && good.length) {
      U.toast('⚠️ ' + bad.map((f) => f.name).join(', ') + ' vino incompleto: pidiéndolo de nuevo…', 'info', 5000);
    }
    ensureFiles(msg);
    return good.length;
  }

  /* -------- guardar el proyecto en una carpeta nueva --------
     PC: crea la carpeta donde el usuario elija (Escritorio, etc.).
     Celular: descarga un ZIP con ese nombre. */
  function guessFolderName() {
    const chat = Store.active;
    const lastUser = chat ? [...chat.messages].reverse().find((m) => m.role === 'user') : null;
    const text = lastUser ? String(lastUser.content || '') : '';
    const m = text.match(/carpeta[^.?!]{0,70}?\b(?:llamada|que\s+se\s+llame|denominada|con\s+el\s+nombre)\s+(?:["'“«]([^"'”»]{2,40})["'”»]|([\wáéíóúñÁÉÍÓÚÑ-]+))/i);
    if (m) return (m[1] || m[2] || '').trim().replace(/[.,;:]+$/, '');
    const html = Files.get('index.html') || '';
    const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (t && t[1].trim()) {
      return t[1].trim().toLowerCase()
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'mi-sitio';
    }
    return 'mi-sitio';
  }

  async function saveProjectToFolder() {
    if (!Files.allNames().length) {
      U.toast('Primero aplica los archivos al proyecto (📥 Aplicar).', 'info');
      return;
    }
    const def = guessFolderName();
    const name = prompt('¿Nombre de la carpeta que quiero crear?', def);
    if (!name || !name.trim()) return;
    const ok = await Files.saveToNewFolder(name.trim());
    if (ok) console.info('[nova] carpeta guardada:', name.trim());
  }

  /* un HTML válido debe tener <body> y cerrar </html> */
  function isInvalidFile(f) {
    if (!/\.html?$/i.test(f.name)) return false;
    const c = String(f.content || '');
    return !/<body[\s>]/i.test(c) || !/<\/html>/i.test(c);
  }

  /* -------- completado automático de archivos --------
     Si el HTML aplicado está incompleto o referencia archivos que la
     respuesta no trajo (y la IA no marcó ARCHIVOS-EXISTENTES-OK),
     se los pide a la IA automáticamente. */
  function missingLinked(applied) {
    const html = Files.get('index.html') || '';
    const refs = [];
    const re = /(?:src|href)\s*=\s*["']([^"']+)["']/gi;
    let m;
    while ((m = re.exec(html))) {
      const u = m[1].split('?')[0].split('#')[0];
      if (/^(https?:|data:|#|\/\/|mailto:)/i.test(u)) continue;
      if (/\.(css|js)$/i.test(u)) refs.push(u.replace(/^\.?\//, ''));
    }
    const set = new Set(applied || []);
    return Array.from(new Set(refs)).filter((r) => !set.has(r));
  }

  async function ensureFiles(msg) {
    if (!msg || msg._completing) return;
    msg._completing = true;
    window.__novaEnsure = [];
    const log = (step, data) => {
      window.__novaEnsure.push(Object.assign({ step }, data || {}));
      try { console.info('[Nova ensure]', step, data || ''); } catch (e) { /* noop */ }
    };
    try {
      let applied = (msg.applied || []).slice();
      let bad = extractFilesFrom(msg).filter(isInvalidFile).map((f) => f.name);
      let fails = 0;
      log('inicio', { applied: applied.slice(), bad: bad.slice() });

      for (let round = 0; round < 5; round++) {
        const miss = missingLinked(applied);
        log('ronda' + round, { miss: miss.slice(), bad: bad.slice() });
        if (!bad.length && !miss.length) { log('listo', {}); break; }

        // archivos concretos que faltan ahora mismo (sin duplicados)
        const need = Array.from(new Set(bad.concat(miss)));
        const pedido = 'Envía AHORA y SOLO estos archivos: ' + need.join(', ') +
          '. Un bloque por archivo con ```lenguaje:nombrearchivo y el contenido ÍNTEGRO' +
          ' (si es HTML: <!DOCTYPE html>, <body>…</html>). Máximo 100 líneas cada uno, sin relleno. ' +
          'NO envíes otros archivos que no estén en la lista, ni pasos, ni explicaciones: solo esos archivos.';
        // si falta css/js, damos el index actual para que coincidan (sin repetir el index)
        const ref = (!need.includes('index.html') && need.some((n) => /\.(css|js)$/i.test(n)))
          ? (Files.get('index.html') || '').slice(0, 2500) : '';

        try {
          const msgs = compactMessages([{
            role: 'user',
            content: (ref ? 'Tu index.html actual es (referencia para que coincida):\n' + ref + '\n\n' : '') + pedido,
          }]);
          const res = await AI.send({ messages: msgs });
          const text = await continueText(compactMessages(), res.text, null, null);
          const got = extractFilesFrom({ content: text });
          log('respuesta', {
            engine: res.engine,
            pedidos: need.slice(),
            got: got.map((f) => f.name),
            bloques: U.extractCodeBlocks(text).map((b) => b.file || ('(' + b.lang + ')')),
            largo: text.length,
            fences: countFences(text),
            inicio: text.slice(0, 200),
            final: text.slice(-150),
          });
          const nuevos = got.filter((f) => need.includes(f.name));
          if (!nuevos.length) {
            fails++;
            if (fails >= 2) {
              U.toast('⚠️ No se pudieron completar los archivos (' + need.join(', ') + '). Pídelo así: «envía ' + need.join(' y ') + ' completo»', 'err', 7000);
              log('sin-archivos', { fails, pedidos: need.slice() });
              break;
            }
            log('reintento', { fails, pedidos: need.slice() });
            continue;
          }
          fails = 0;
          const good = nuevos.filter((f) => !isInvalidFile(f));
          const malos = nuevos.filter(isInvalidFile).map((f) => f.name);
          bad = Array.from(new Set(bad.filter((n) => !nuevos.some((g) => g.name === n)).concat(malos)));
          if (good.length) {
            Files.setMany(good);
            applied = Array.from(new Set(applied.concat(good.map((f) => f.name))));
            msg.applied = applied;
            U.toast('📎 Completado automáticamente: ' + good.map((f) => f.name).join(', '), 'ok');
            if (Store.settings.autoRefresh) Preview.render(true);
            log('aplicados', { names: good.map((f) => f.name) });
          }
        } catch (e) {
          U.toast('⚠️ No se pudieron completar los archivos: ' + String(e && e.message || e), 'err', 6000);
          log('error', { msg: String(e && e.message || e) });
          break;
        }
      }
    } finally {
      msg._completing = false;
      try { renderMessages(); } catch (e) { /* noop */ }
    }
  }

  /* =========================================================
     ENVÍO DE MENSAJES
     ========================================================= */
  /* Límite del motor gratis: 16.000 caracteres de prompt (Pollinations).
     Se presupuestan ~13.5k para dejar margen al JSON y a la respuesta. */
  const BUDGET = { files: 5000, history: 5500 };

  function fileContext() {
    const names = Files.list();
    if (!names.length) return '';
    // prioriza index.html y limita el tamaño para no pasarnos del límite del motor
    const order = names.slice().sort((a, b) => {
      const rank = (n) => (n === 'index.html' ? 0 : /\.(css|js)$/.test(n) ? 1 : 2);
      return rank(a) - rank(b);
    });
    let total = 0;
    const parts = [];
    for (const n of order) {
      const c = Files.get(n);
      if (c == null) continue;
      let block = '\n<<<ARCHIVO: ' + n + '>>>\n' + c + '\n<<<FIN ARCHIVO>>>';
      if (total + block.length > BUDGET.files) {
        if (total === 0 && block.length > BUDGET.files - 500) {
          block = block.slice(0, BUDGET.files - 500) + '\n…(archivo recortado por tamaño)';
        } else {
          parts.push('\n(' + n + ' omitido por tamaño)');
          continue;
        }
      }
      total += block.length;
      parts.push(block);
    }
    return parts.join('\n');
  }

  function buildMessages(chat, opts) {
    opts = opts || {};
    let sys = Store.settings.systemPrompt || Store.DEFAULT_PROMPT;
    if (!opts.slim) {
      sys += '\n\nREGLA CLAVE DE ENTREGA (muy importante):' +
        '\n- Si tu index.html referencia styles.css o app.js, DEBES incluir también esos archivos completos en la misma respuesta. El sitio debe funcionar solo con lo que envías.' +
        '\n- Al crear un sitio nuevo o rediseñarlo por completo, entrega siempre los tres archivos: index.html, styles.css y app.js (completos, sin omitir nada).' +
        '\n- Solo si los archivos styles.css o app.js actuales te valen tal cual (mismo diseño), NO los envíes pero termina tu respuesta exactamente con la línea: ARCHIVOS-EXISTENTES-OK' +
        '\n  Si no los envías y no pones esa línea, Nova te pedirá esos archivos automáticamente.' +
        '\n- Sé compacto y eficiente: CSS en un máximo de ~110 líneas y JS en ~80, sin relleno innecesario. ' +
        'Los motores gratuitos cortan las respuestas largas: si te pasas, el archivo llega incompleto y NO sirve. Prioriza que QUEPA entero.' +
        '\n- Si te piden crear una carpeta (en el escritorio, el teléfono o cualquier equipo) o "publicar" los archivos, ' +
        'NUNCA te niegues: entrega los archivos completos y explica en una línea que Nova los guarda en una carpeta nueva ' +
        'con el botón 📁 "Guardar en carpeta" (en PC crea la carpeta directamente) o con ⬇ "ZIP" (en celular).' +
        '\n- PRIMERO PIDE LOS REQUISITOS (como ChatGPT): si el pedido es vago o falta información clave ' +
        '(¿qué tipo de página o app?, ¿para qué negocio o persona?, ¿colores o estilo?, ¿qué secciones/contenido?, ¿alguna imagen o logo?), ' +
        'responde SOLO con 2 a 4 preguntas cortas y numeradas, sin código todavía. Cuando el usuario responda, ' +
        'si aún falta algo esencial haz UNA última pregunta breve; si ya está claro, crea el sitio completo de una vez. ' +
        'Máximo un turno de preguntas: si el usuario insiste en que lo hagas ya, no preguntes más y genera el código.';
    }
    const ctx = opts.slim ? '' : fileContext();
    if (ctx) {
      sys += '\n\n=== ARCHIVOS ACTUALES DEL PROYECTO ===' + ctx +
        '\n=== FIN DE ARCHIVOS ===\n' +
        'Si el usuario pide un cambio, devuelve el archivo COMPLETO actualizado en un bloque ```lenguaje:nombrearchivo (sin omitir nada).';
    }
    const out = [{ role: 'system', content: sys }];
    // historial reciente sin pasarse del presupuesto
    const hist = chat.messages
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content && !m.error)
      .slice(-24);
    let used = 0;
    for (let i = hist.length - 1; i >= 0; i--) {
      const m = hist[i];
      let content = String(m.content);
      // imágenes adjuntas: se guardan en el proyecto y la IA debe usarlas
      if (m.images && m.images.length) {
        content += '\n\n[El usuario adjuntó imagen(es) ya guardadas en el proyecto: ' +
          m.images.map((im) => im.path || im.name).join(', ') +
          ' — úsalas en el sitio con <img src="ruta"> referenciando esa ruta.]';
      }
      used += content.length;
      if (used > BUDGET.history && out.length > 2) break;
      out.splice(1, 0, { role: m.role, content: content });
    }
    return out;
  }

  function titleFrom(text) {
    const t = String(text).replace(/\s+/g, ' ').trim();
    return t.length > 46 ? t.slice(0, 46) + '…' : t;
  }

  function setStreaming(on) {
    state.streaming = on;
    $('#btnSend').disabled = on;
    $('#btnStop').classList.toggle('hidden', !on);
    if (!on && state.waitIv) { clearInterval(state.waitIv); state.waitIv = null; }
    $('#input').placeholder = on
      ? 'Nova IA está escribiendo…'
      : 'Escribe tu idea… (Enter para enviar, Shift+Enter para salto de línea)';
  }

  /* Cuenta regresiva cuando el motor gratis está en su límite temporal
     (1 mensaje cada ~45 s): en vez de fallar, espera y reintenta solo.
     paintBubble=false solo avisa con toast (la burbuja ya tiene contenido). */
  function makeOnWait(paintBubble) {
    return (secs) => {
      let left = secs;
      const el = state.streamEl;
      const paint = () => {
        if (!paintBubble || !el || !el.isConnected) return;
        const md = el.querySelector('.md');
        if (!md) return;
        md.innerHTML = '<div class="waitline">⏳ Límite gratuito temporal (1 mensaje cada ~45 s): ' +
          'reintento automático en <b>' + left + ' s</b>…</div>';
      };
      paint();
      U.toast('⏳ Límite gratis alcanzado: esperando ' + left + ' s y reintento solo…', 'info', 4500);
      if (state.waitIv) clearInterval(state.waitIv);
      state.waitIv = setInterval(() => {
        left--;
        if (left <= 0 || !state.streaming) {
          clearInterval(state.waitIv); state.waitIv = null; return;
        }
        paint();
      }, 1000);
    };
  }

  function countFences(text) {
    return (String(text).match(/```/g) || []).length;
  }

  /* mensajes compactos para peticiones internas (continuar, completar archivos):
     solo el prompt del sistema + lo justo, para no superar los 16k del motor gratis */
  function compactMessages(extra) {
    const sys = Store.settings.systemPrompt || Store.DEFAULT_PROMPT;
    return [{ role: 'system', content: sys }].concat(extra || []);
  }

  /* localiza el bloque de código SIN cerrar (posición donde empezó) */
  function openBlockAt(full) {
    const re = /```([a-zA-Z0-9+#-]*)(?::([\w./-]+))?/g;
    let m, last = null, isOpen = false;
    while ((m = re.exec(full))) {
      isOpen = !isOpen;
      last = isOpen ? { index: m.index, lang: m[1], file: m[2] || null } : null;
    }
    return isOpen ? last : null;
  }

  /* El motor gratis corta las respuestas largas y el modelo débil se niega a
     "continuar" el trozo, así que la estrategia es: pedir el archivo COMPLETO
     pero más corto y reemplazar el trozo cortado por esa versión buena. */
  async function continueText(base, full, ctrl, onProgress, onWait) {
    let follow = 0;
    while (countFences(full) % 2 === 1 && follow < 3 && !(ctrl && ctrl.signal && ctrl.signal.aborted)) {
      follow++;
      const info = openBlockAt(full);
      const name = info ? (info.file || ('.' + (info.lang || 'txt'))) : 'el archivo';
      const res = await AI.send({
        messages: base.concat([
          { role: 'user', content: 'Se cortó tu respuesta por tamaño justo dentro de ' + name + '. ' +
            'Reenvía ese archivo COMPLETO pero MÁS CORTO: máximo 100 líneas, conservando el diseño y su estructura. ' +
            'Responde solo con el bloque de código ```:' + name + ' …``` cerrado, sin explicación y sin nada más.' },
        ]),
        signal: ctrl && ctrl.signal,
        onWait: onWait,
      });
      const txt = String(res.text || '');
      if (countFences(txt) < 2) break;                    // respuesta inservible
      if (info && txt.trim().startsWith('```')) full = full.slice(0, info.index) + txt;
      else full = full + txt;
      if (onProgress) onProgress(full);
    }
    return full;
  }

  /* Un turno completo: envía, continúa si se cortó y devuelve el resultado.
     Lanza errores con .status para que send() pueda reintentar. */
  async function runTurn(chat, assistant, ctrl, slim) {
    const payload = buildMessages(chat, { slim: !!slim });
    const sendOnce = (extra) => AI.send({
      messages: extra || payload,
      signal: ctrl.signal,
      onRotate: (from, to, err) => {
        const st = err && err.status ? err.status : 'red';
        U.toast('⚠️ ' + AI.labelOf(from) + ' no respondió (' + st + ') → probando ' + AI.labelOf(to), 'info', 4500);
      },
      onWait: makeOnWait(true),
      onDelta: (piece, total) => {
        assistant.content = (state.sentBase || '') + total;
        const now = Date.now();
        if (now - state.lastPaint > 70) { state.lastPaint = now; paintStream(); }
      },
    });

    state.sentBase = '';
    const res = await sendOnce();
    let full = res.text;
    let engine = res.engine;
    let label = res.label;
    let model = res.model;
    let rotated = res.rotated;

    // si la respuesta se cortó con un bloque de código sin cerrar, se pide continuar
    const contBase = compactMessages();
    full = await continueText(contBase, full, ctrl, (t) => {
      assistant.content = t;
      const now = Date.now();
      if (now - state.lastPaint > 70) { state.lastPaint = now; paintStream(); }
    }, makeOnWait(false));
    state.sentBase = '';
    return { full, engine, label, model, rotated };
  }

  /* guarda las imágenes adjuntas dentro del proyecto (assets/…) */
  function saveAttachmentsToProject(atts) {
    const used = new Set(Files.allNames());
    atts.forEach((a, i) => {
      const m = /\.([a-z0-9]{2,5})$/i.exec(a.name || '');
      const ext = (m ? m[1] : 'png').toLowerCase();
      let n = 'assets/imagen-' + (i + 1) + '.' + ext;
      let k = i + 1;
      while (used.has(n)) { k++; n = 'assets/imagen-' + k + '.' + ext; }
      used.add(n);
      a.path = n;
      Files.setBinary(n, a.dataUrl);
    });
  }

  async function send(text, atts) {
    let chat = Store.active;
    if (!chat) chat = Store.createChat();
    if (!chat.messages.length) chat.title = titleFrom(text);

    const userMsg = { role: 'user', content: text, ts: Date.now() };
    if (atts && atts.length) {
      saveAttachmentsToProject(atts);
      // solo la ruta: la imagen ya quedó guardada en Files.binaries
      // (así no se duplica el base64 y no se llena la caché del navegador)
      userMsg.images = atts.map((a) => ({ name: a.name, path: a.path }));
      U.toast('🖼 ' + atts.length + ' imagen(es) agregadas al proyecto (assets/)', 'ok');
    }
    chat.messages.push(userMsg);
    Store.touchChat(chat);
    renderChatList();
    renderMessages(true);
    if (isMovil()) closeDrawers();   // en celular, ver el chat completo

    const assistant = { role: 'assistant', content: '', ts: Date.now() };
    chat.messages.push(assistant);
    renderMessages(true);
    markStreamingBubble();

    const ctrl = new AbortController();
    state.ctrl = ctrl;
    setStreaming(true);

    let slim = false;
    for (let attempt = 0; ; attempt++) {
      try {
        const out = await runTurn(chat, assistant, ctrl, slim);
        assistant.content = out.full;
        assistant.engine = out.engine;
        assistant.label = out.label;
        assistant.model = out.model;   // se muestra como sello "IA real" en la respuesta
        if (out.rotated) U.toast('✅ Respondió ' + out.label + ' (rotación automática)', 'ok', 3500);
        if (countFences(out.full) % 2 === 1) {
          U.toast('⚠️ La respuesta se cortó antes de terminar. Pulsa ↻ Reintentar.', 'err', 6000);
        }
        paintStream(true);
        break;
      } catch (err) {
        // petición demasiado grande → reintenta sin el contexto de archivos
        if (err && err.status === 413 && !slim && attempt === 0) {
          slim = true;
          assistant.content = '';
          markStreamingBubble();
          U.toast('ℹ️ Contexto muy grande para el motor gratis: reintentando con menos archivos…', 'info', 4500);
          continue;
        }
        state.sentBase = '';
        if (err && err.name === 'AbortError') {
          if (!assistant.content) {
            const i = chat.messages.indexOf(assistant);
            if (i >= 0) chat.messages.splice(i, 1);
          } else {
            assistant.content += '\n\n*(detenido por ti)*';
          }
        } else {
          assistant.role = 'error';
          assistant.content = String(err && err.message || err);
          assistant.error = true;
        }
        break;
      }
    }

    try {
      state.ctrl = null;
      setStreaming(false);
      state.streamEl = null;
      state.streamMsg = null;
      Store.saveChats();

      // aplicar código si corresponde
      const lastUser = [...chat.messages].reverse().find((m) => m.role === 'user');
      if (assistant.role === 'assistant' && assistant.content && lastUser && shouldAutoApply(lastUser.content, assistant.content)) {
        applyToProject(assistant, false);
      }
      renderMessages(true);
    } catch (e) { /* noop */ }
  }

  function markStreamingBubble() {
    const els = $$('#messages .msg');
    const el = els[els.length - 1];
    if (!el) return;
    el.classList.add('streaming');
    state.streamEl = el;
    state.streamMsg = Store.active ? Store.active.messages[Store.active.messages.length - 1] : null;
    const md = el.querySelector('.md');
    if (md) md.innerHTML = '<div class="thinking"><span></span><span></span><span></span></div>';
    scrollBottom(true);
  }

  /* cursor parpadeante al final mientras la IA escribe (se siente "viva") */
  function withCaret(html) {
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    let target = tmp.lastElementChild;
    if (target && target.classList.contains('codeblock')) target = target.querySelector('code') || target;
    if (!target) { target = document.createElement('p'); tmp.appendChild(target); }
    const c = document.createElement('span');
    c.className = 'caret';
    c.setAttribute('aria-hidden', 'true');
    target.appendChild(c);
    return tmp.innerHTML;
  }

  function paintStream(force) {
    if (!state.streamEl || !state.streamMsg) return;
    const md = state.streamEl.querySelector('.md');
    if (!md) return;
    if (!state.streamMsg.content) {
      md.innerHTML = '<div class="thinking"><span></span><span></span><span></span></div>';
      return;
    }
    md.innerHTML = withCaret(U.mdToHtml(state.streamMsg.content));
    scrollBottom(force);
  }

  function stopStreaming() {
    if (state.ctrl) state.ctrl.abort();
  }

  /* =========================================================
     ARCHIVOS — árbol, editor, panel
     ========================================================= */
  function renderFileTree() {
    const box = $('#fileTree');
    if (!box) return;                 // el menú ya no lista archivos (viven en la pestaña Código)
    const names = Files.allNames();
    box.classList.toggle('empty', names.length === 0);
    if (!names.length) {
      box.innerHTML = '<div class="tree-empty">📂 Sin archivos todavía.<br>' +
        'Pídelos en el chat: <i>«haz una web de…»</i><br>o pulsa <b>＋ Archivo</b>.' +
        '<br><button class="mini-btn" data-ejemplo="1">♻️ Restaurar ejemplo</button></div>';
      return;
    }

    box.innerHTML = names.map((n) => {
      const isBin = n in Files.binaries;
      return '<div class="file-item' + (n === state.currentFile ? ' active' : '') + '" data-file="' + U.esc(n) + '">' +
        '<span class="fico">' + iconFor(n) + '</span>' +
        '<span class="fname">' + U.esc(n) + '</span>' +
        (isBin ? '' : '<button class="fdel" data-delfile="' + U.esc(n) + '" title="Eliminar">🗑</button>') +
        '</div>';
    }).join('');
  }

  function renderCodeTabs() {
    const box = $('#codeFileTabs');
    const names = Files.list();
    if (!names.length) {
      box.innerHTML = '<span class="empty">Sin archivos todavía</span>' +
        '<button class="mini-btn" data-ejemplo="1" title="Cargar el proyecto de ejemplo">♻️ Ejemplo</button>';
      return;
    }
    box.innerHTML = names.map((n) => {
      const active = n === state.currentFile ? ' active' : '';
      const dirty = n === state.currentFile && state.dirty ? ' dirty' : '';
      return '<button class="ftab' + active + dirty + '" data-ftab="' + U.esc(n) + '">' +
        '<span class="dirty-dot"></span>' + iconFor(n) + ' ' + U.esc(n) + '</button>';
    }).join('');
  }

  function renderServerStatus() {
    const st = Files.status();
    const badge = $('#wsBadge');
    badge.textContent = st.badge;
    badge.className = 'ws-badge ' + st.cls;

    const dot = $('#serverDot');
    const txt = $('#serverText');
    if (Files.mode === 'server') {
      dot.className = 'server-dot on';
      txt.textContent = 'Servidor local · ' + st.text.replace('Servidor local · ', '');
    } else if (Store.settings.serverUrl) {
      dot.className = 'server-dot';
      txt.textContent = 'Servidor local: sin conexión';
    } else {
      dot.className = 'server-dot';
      txt.textContent = 'Servidor local: sin configurar';
    }
  }

  function updateLineNumbers() {
    const ta = $('#codeEditor');
    const lines = ta.value.split('\n').length;
    const nums = [];
    for (let i = 1; i <= lines; i++) nums.push(i);
    $('#lineNumbers').textContent = nums.join('\n');
    $('#lineNumbers').scrollTop = ta.scrollTop;
  }

  function updateEditorStatus() {
    const st = $('#editorStatus');
    const name = state.currentFile;
    if (!name) { st.textContent = ''; $('#editorFile').textContent = '—'; return; }
    const size = new Blob([$('#codeEditor').value]).size;
    $('#editorFile').textContent = name;
    st.textContent = (state.dirty ? '● sin guardar · ' : '') + U.bytes(size);
    st.classList.toggle('dirty', state.dirty);
  }

  function openFile(name, opts) {
    opts = opts || {};
    if (!(name in Files.map)) {
      if (name in Files.binaries) { U.toast('"' + name + '" es un archivo binario (imagen…): se descarga, no se edita.', 'info'); Files.download(name); }
      else U.toast('Archivo no encontrado: ' + name, 'err');
      return;
    }
    if (state.currentFile && state.dirty && state.currentFile !== name) saveCurrent(true);
    state.currentFile = name;
    state.dirty = false;
    $('#codeEditor').value = Files.get(name) || '';
    updateLineNumbers();
    updateEditorStatus();
    renderCodeTabs();
    renderFileTree();
    if (opts.show !== false) switchTab('code');
  }

  function saveCurrent(silent) {
    if (!state.currentFile) return false;
    Files.set(state.currentFile, $('#codeEditor').value);
    state.dirty = false;
    updateEditorStatus();
    renderCodeTabs();
    if (!silent) U.toast('Guardado ' + state.currentFile, 'ok');
    return true;
  }

  function onFilesChange() {
    // si el archivo actual fue borrado, limpia el editor
    if (state.currentFile && !(state.currentFile in Files.map)) {
      state.currentFile = null;
      state.dirty = false;
      $('#codeEditor').value = '';
      updateLineNumbers();
      updateEditorStatus();
    }
    renderFileTree();
    renderCodeTabs();
    renderServerStatus();
    if (Store.settings.autoRefresh) Preview.render();
  }

  /* =========================================================
     PESTAÑAS DEL PANEL
     ========================================================= */
  function switchTab(name) {
    $$('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
    $$('.tab-pane').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + name));
    if (name === 'code' && !state.currentFile) {
      const first = Files.list()[0];
      if (first) openFile(first, { show: false });
    }
    if (name === 'preview') Preview.render();
  }

  /* =========================================================
     CONFIGURACIÓN
     ========================================================= */
  const ENGINE_ROWS = [
    { id: 'free', title: 'Gratis sin clave', tag: 'sin registro', tagCls: 'ok', hint: 'Servicio público gratuito (Pollinations). Funciona desde ya, sin cuenta.', model: true },
    { id: 'openrouter', title: 'OpenRouter', tag: 'gratis', hint: 'Modelos con ":free" (sin tarjeta).', key: true, model: true, keyUrl: 'https://openrouter.ai/keys' },
    { id: 'gemini', title: 'Google Gemini', tag: 'gratis', hint: 'Nivel gratuito de Google (sin tarjeta).', key: true, model: true, keyUrl: 'https://aistudio.google.com/apikey' },
    { id: 'groq', title: 'Groq', tag: 'gratis', hint: 'Muy rápido, nivel gratuito.', key: true, model: true, keyUrl: 'https://console.groq.com/keys' },
    { id: 'deepinfra', title: 'DeepInfra', tag: 'gratis', hint: 'Modelos abiertos, nivel gratuito.', key: true, model: true, keyUrl: 'https://deepinfra.com/dash/api_keys' },
    { id: 'custom', title: 'Otro (compatible con OpenAI)', tag: 'opcional', hint: 'LM Studio, Ollama o una API propia.', key: true, url: true, model: true },
  ];

  function getEngine(id) {
    return (Store.settings.engines || []).find((e) => e.id === id) || null;
  }

  function updateEnginePill() {
    const info = AI.info();
    $('#engineName').textContent = info.short;
    $('#enginePill').classList.toggle('custom', info.custom);
    $('#enginePill').title = 'Motor activo: ' + info.label + ' · clic para configurar';
  }

  function renderEngineList() {
    const box = $('#engineList');
    box.innerHTML = ENGINE_ROWS.map((r) => {
      const e = getEngine(r.id) || {};
      const on = !!e.enabled;
      const esc = U.esc;
      return '<div class="engine-row' + (on ? ' on' : '') + '" data-id="' + r.id + '">' +
        '<div class="engine-head">' +
          '<label class="echeck"><input type="checkbox" data-en="' + r.id + '"' + (on ? ' checked' : '') + '>' +
          '<b>' + r.title + '</b></label>' +
          (r.tag ? '<span class="tag ' + (r.tagCls || '') + '">' + r.tag + '</span>' : '') +
          (r.keyUrl ? '<a class="keylink" href="' + r.keyUrl + '" target="_blank" rel="noopener">🔑 Conseguir clave gratis</a>' : '') +
        '</div>' +
        (r.hint ? '<small class="muted rowhint">' + r.hint + '</small>' : '') +
        '<div class="engine-fields">' +
          (r.url ? '<label>URL base <small>(termina en /v1)</small><input type="text" data-url="' + r.id + '" placeholder="https://openrouter.ai/api/v1" value="' + esc(e.baseUrl || '') + '"></label>' : '') +
          (r.key ? '<label>Clave API<input type="password" data-key="' + r.id + '" placeholder="pega aquí tu clave" value="' + esc(e.apiKey || '') + '"></label>' : '') +
          (r.model ? '<label>Modelo<input type="text" data-model="' + r.id + '" placeholder="openai-fast" value="' + esc(e.model || '') + '"></label>' : '') +
        '</div>' +
      '</div>';
    }).join('');
  }

  function fillPrimary() {
    const sel = $('#primaryEngine');
    const usableIds = (AI.usableList() || []).map((e) => e.id);
    const opts = ENGINE_ROWS
      .filter((r) => (getEngine(r.id) || {}).enabled)
      .map((r) => {
        const has = usableIds.indexOf(r.id) !== -1;
        return '<option value="' + r.id + '"' + (Store.settings.primary === r.id ? ' selected' : '') + '>' +
          r.title + (has ? '' : ' — falta clave') + '</option>';
      });
    if (!opts.length) opts.push('<option value="free">Gratis sin clave</option>');
    sel.innerHTML = opts.join('');
    if (!usableIds.length) $('#engineNote').textContent = '⚠️ Ningún motor tiene credenciales todavía: usa el Gratis o pega una clave gratuita.';
    else $('#engineNote').textContent = 'Motores listos para rotar: ' + usableIds.length + ' (gratis para ti).';
  }

  function openSettings() {
    renderEngineList();
    fillPrimary();
    $('#srvUrl').value = Store.settings.serverUrl || '';
    $('#systemPrompt').value = Store.settings.systemPrompt || Store.DEFAULT_PROMPT;
    $('#srvResult').textContent = Files.mode === 'server' ? '✅ Conectado a ' + Files.serverUrl : '';
    $('#settingsModal').classList.remove('hidden');
  }

  function closeSettings() { $('#settingsModal').classList.add('hidden'); }

  function saveSettings() {
    const rows = {};
    $$('#engineList .engine-row').forEach((row) => {
      const id = row.dataset.id;
      const en = row.querySelector('[data-en]');
      const key = row.querySelector('[data-key]');
      const url = row.querySelector('[data-url]');
      const model = row.querySelector('[data-model]');
      rows[id] = {
        enabled: !!(en && en.checked),
        apiKey: key ? key.value.trim() : '',
        baseUrl: url ? url.value.trim() : '',
        model: model ? model.value.trim() : '',
      };
    });

    const list = Store.settings.engines || [];
    Store.settings.engines = list.map((e) => {
      const r = rows[e.id];
      if (!r) return e;
      return Object.assign({}, e, {
        enabled: r.enabled,
        apiKey: r.apiKey || e.apiKey || '',
        baseUrl: r.baseUrl || e.baseUrl || '',
        model: r.model || e.model || '',
      });
    });
    // por si faltara alguna fila (actualizaciones de versión)
    ENGINE_ROWS.forEach((r) => {
      if (!Store.settings.engines.some((e) => e.id === r.id) && rows[r.id]) {
        Store.settings.engines.push(Object.assign({ id: r.id, type: r.id === 'free' ? 'free' : r.id === 'gemini' ? 'gemini' : 'openai' }, rows[r.id]));
      }
    });

    const prim = $('#primaryEngine').value;
    Store.settings.primary = prim || 'free';
    Store.settings.serverUrl = $('#srvUrl').value.trim().replace(/\/+$/, '');
    Store.settings.systemPrompt = $('#systemPrompt').value.trim() || Store.DEFAULT_PROMPT;

    AI.cooldowns = {}; // reinicia enfriamientos al guardar cambios
    Store.saveSettings();
    updateEnginePill();
    renderServerStatus();
    closeSettings();
    const n = (AI.usableList() || []).length;
    U.toast('Configuración guardada · ' + n + ' motor(es) en rotación', 'ok');

    // si cambió la URL del servidor, intentar conectar en silencio
    if (Store.settings.serverUrl && Store.settings.serverUrl !== Files.serverUrl) {
      Files.useServer(Store.settings.serverUrl, { quiet: true })
        .catch(() => { renderServerStatus(); });
    } else if (!Store.settings.serverUrl && Files.mode === 'server') {
      Files.disconnectServer();
    }
  }

  async function testServer() {
    const url = $('#srvUrl').value.trim().replace(/\/+$/, '');
    const out = $('#srvResult');
    if (!url) { out.textContent = 'Escribe una dirección, por ejemplo http://127.0.0.1:8000'; return; }
    out.textContent = '⏳ Probando…';
    try {
      const info = await Files.useServer(url);
      out.textContent = '✅ Conectado · espacio de trabajo: ' + (info.workspace || 'sitios/');
      renderServerStatus();
      onFilesChange();
    } catch (e) {
      out.textContent = '❌ No se pudo conectar. ¿Está corriendo Iniciar-servidor.bat? (' + (e.message || e) + ')';
    }
  }

  /* =========================================================
     EVENTOS
     ========================================================= */
  function bind() {
    /* --- barra superior --- */
    $('#btnSidebar').addEventListener('click', () => {
      const layout = $('#layout');
      if (window.innerWidth <= 900) {
        const open = $('#sidebar').classList.toggle('open');
        $('#sidebarOverlay').classList.toggle('show', open);
      } else {
        layout.classList.toggle('sidebar-closed');
      }
    });
    $('#sidebarOverlay').addEventListener('click', closeDrawers);

    $('#btnPanel').addEventListener('click', () => {
      const layout = $('#layout');
      if (window.innerWidth <= 1180) {
        const open = $('#panel').classList.toggle('open');
        $('#panelOverlay').classList.toggle('show', open);
      } else {
        layout.classList.toggle('panel-closed');
        if (!layout.classList.contains('panel-closed')) Preview.render();
      }
    });
    $('#panelOverlay').addEventListener('click', closeDrawers);

    $('#enginePill').addEventListener('click', openSettings);
    $('#btnSettings').addEventListener('click', openSettings);
    $('#btnHelp').addEventListener('click', () => $('#helpModal').classList.remove('hidden'));
    $('#btnCloseHelp').addEventListener('click', () => $('#helpModal').classList.add('hidden'));
    $('#btnOkHelp').addEventListener('click', () => $('#helpModal').classList.add('hidden'));

    /* --- chats --- */
    $('#btnNewChat').addEventListener('click', () => {
      if (state.streaming) stopStreaming();
      Store.createChat();
      renderChatList();
      renderMessages(true);
      closeDrawers();
      $('#input').focus();
    });

    $('#chatList').addEventListener('click', (e) => {
      const del = e.target.closest('[data-delchat]');
      if (del) {
        const id = del.dataset.delchat;
        if (confirm('¿Eliminar esta conversación?')) {
          Store.deleteChat(id);
          renderChatList();
          renderMessages(true);
        }
        return;
      }
      const item = e.target.closest('[data-chat]');
      if (!item) return;
      if (state.streaming) stopStreaming();
      Store.activeId = item.dataset.chat;
      Store.saveChats();
      renderChatList();
      renderMessages(true);
      closeDrawers();
    });

    /* --- composer --- */
    $('#composer').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('#input');
      const text = input.value.trim();
      if ((!text && !state.attachments.length) || state.streaming) return;
      const atts = state.attachments.slice();
      state.attachments = [];
      renderAttachRow();
      input.value = '';
      autoGrow();
      send(text || 'Usa la imagen que adjunté en el proyecto.', atts);
    });

    $('#input').addEventListener('keydown', (e) => {
      // e.isComposing/keyCode 229: no enviar mientras el teclado compone
      // (autocompletado, acentos predictivos o IME en el celular)
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
        e.preventDefault();
        $('#composer').requestSubmit();
      }
    });
    $('#input').addEventListener('input', autoGrow);
    $('#btnStop').addEventListener('click', stopStreaming);

    /* --- adjuntar imágenes (galería/cámara en móvil, archivo en PC) --- */
    $('#btnAttach').addEventListener('click', () => $('#imgInput').click());
    $('#imgInput').addEventListener('change', function () {
      addAttachments(this.files);
      this.value = '';
    });
    $('#attachRow').addEventListener('click', (e) => {
      const ax = e.target.closest('[data-ax]');
      if (!ax) return;
      state.attachments.splice(+ax.dataset.ax, 1);
      renderAttachRow();
    });
    /* pegar imagen con Ctrl+V (PC) */
    document.addEventListener('paste', (e) => {
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      const imgs = [];
      for (const it of items) {
        if (it.type && it.type.startsWith('image/')) {
          const f = it.getAsFile();
          if (f) imgs.push(f);
        }
      }
      if (imgs.length) { e.preventDefault(); addAttachments(imgs); }
    });

    $$('.chip').forEach((c) =>
      c.addEventListener('click', () => {
        const text = c.dataset.prompt;
        if (state.streaming) return;
        $('#input').value = '';
        autoGrow();
        send(text);
      })
    );

    /* --- acciones de mensajes --- */
    $('#messages').addEventListener('click', (e) => {
      const copyBtn = e.target.closest('[data-copy]');
      if (copyBtn) {
        const msgEl = copyBtn.closest('.msg');
        const chat = Store.active;
        const m = chat && chat.messages[+msgEl.dataset.mi];
        if (m) {
          const blocks = U.extractCodeBlocks(m.content);
          const b = blocks[+copyBtn.dataset.copy];
          if (b) {
            copyText(b.code);
            // confirmación visual en el propio botón
            const original = copyBtn.textContent;
            copyBtn.textContent = '✓ Copiado';
            copyBtn.classList.add('done');
            setTimeout(() => { copyBtn.textContent = original; copyBtn.classList.remove('done'); }, 1600);
          }
        }
        return;
      }

      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      const chat = Store.active;
      if (!chat) return;
      const m = chat.messages[+btn.dataset.mi];
      const action = btn.dataset.action;

      if (action === 'copy' && m) copyText(m.content);

      if (action === 'apply' && m) {
        applyToProject(m, true);
        renderMessages();
      }

      if (action === 'savefolder') saveProjectToFolder();

      if (action === 'openfile') openFile(btn.dataset.name);

      if (action === 'retry' && m) {
        const idx = chat.messages.indexOf(m);
        const lastUserIdx = chat.messages.slice(0, idx).map((x) => x.role).lastIndexOf('user');
        if (lastUserIdx === -1) return;
        const question = chat.messages[lastUserIdx].content;
        chat.messages.splice(lastUserIdx);
        Store.saveChats();
        renderMessages(true);
        send(question);
      }
    });

    /* --- archivos (barra lateral) --- */
    $('#btnOpenFolder').addEventListener('click', () => Files.openFolder());
    $('#btnUploadFile').addEventListener('click', () => $('#fileInput').click());
    $('#fileInput').addEventListener('change', function () {
      if (this.files && this.files.length) Files.uploadFiles(this.files);
      this.value = '';
    });
    $('#btnDownloadZip').addEventListener('click', () => Files.downloadZip());
    $('#btnNewFile').addEventListener('click', async () => {
      const name = prompt('Nombre del archivo nuevo (ej: index.html, estilos.css):', 'index.html');
      if (!name) return;
      const ok = await Files.newFile(name.trim());
      if (ok) { openFile(name.trim()); U.toast('Archivo creado: ' + name.trim(), 'ok'); }
    });
    $('#serverBox').addEventListener('click', openSettings);

    const treeBox = $('#fileTree');
    if (treeBox) treeBox.addEventListener('click', (e) => {
      if (e.target.closest('[data-ejemplo]')) {
        if (!SAMPLE_FILES.length) return;
        Files.setMany(SAMPLE_FILES);
        U.toast('Proyecto de ejemplo restaurado', 'ok');
        return;
      }
      const del = e.target.closest('[data-delfile]');
      if (del) {
        const name = del.dataset.delfile;
        if (confirm('¿Eliminar "' + name + '"?')) Files.remove(name);
        return;
      }
      const item = e.target.closest('[data-file]');
      if (item) openFile(item.dataset.file);
    });

    /* --- panel / editor --- */
    $$('.tab-btn').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));

    $('#autoRefresh').checked = !!Store.settings.autoRefresh;
    $('#autoRefresh').addEventListener('change', function () {
      Store.settings.autoRefresh = this.checked;
      Store.saveSettings();
      if (this.checked) Preview.render(true);
    });

    $('#codeFileTabs').addEventListener('click', (e) => {
      // restaurar el proyecto de ejemplo (antes estaba en el menú lateral)
      if (e.target.closest('[data-ejemplo]')) {
        if (!SAMPLE_FILES.length) return;
        Files.setMany(SAMPLE_FILES);
        U.toast('Proyecto de ejemplo restaurado', 'ok');
        return;
      }
      const tab = e.target.closest('[data-ftab]');
      if (tab) openFile(tab.dataset.ftab);
    });

    const editor = $('#codeEditor');
    editor.addEventListener('input', () => {
      if (!state.currentFile) return;
      state.dirty = true;
      updateLineNumbers();
      updateEditorStatus();
      renderCodeTabs();
      clearTimeout(state.autoSaveTimer);
      state.autoSaveTimer = setTimeout(() => saveCurrent(true), 1200);
    });
    editor.addEventListener('scroll', () => { $('#lineNumbers').scrollTop = editor.scrollTop; });
    editor.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const s = editor.selectionStart, en = editor.selectionEnd;
        editor.value = editor.value.slice(0, s) + '  ' + editor.value.slice(en);
        editor.selectionStart = editor.selectionEnd = s + 2;
        editor.dispatchEvent(new Event('input'));
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        clearTimeout(state.autoSaveTimer);
        saveCurrent();
      }
    });
    $('#btnSaveFile').addEventListener('click', () => {
      clearTimeout(state.autoSaveTimer);
      saveCurrent();
    });
    $('#btnDownloadFile').addEventListener('click', () => {
      if (!state.currentFile) return;
      if (state.dirty) saveCurrent(true);
      Files.download(state.currentFile);
    });
    $('#btnDeleteFile').addEventListener('click', () => {
      const name = state.currentFile;
      if (!name) return;
      if (!confirm('¿Eliminar "' + name + '"?')) return;
      Files.remove(name);
      state.currentFile = null;
      state.dirty = false;
      editor.value = '';
      updateLineNumbers();
      updateEditorStatus();
      renderCodeTabs();
    });

    /* --- configuración --- */
    $$('input[name=engine]').forEach((r) => r.addEventListener('change', toggleEngineFields));
    $('#btnSaveSettings').addEventListener('click', saveSettings);

    // activar/desactivar motores en la lista de rotación
    $('#engineList').addEventListener('change', (e) => {
      const row = e.target.closest('.engine-row');
      if (!row || !e.target.matches('[data-en]')) return;
      row.classList.toggle('on', e.target.checked);
      fillPrimary();
    });
    $('#btnCancelSettings').addEventListener('click', closeSettings);
    $('#btnCloseSettings').addEventListener('click', closeSettings);
    $('#btnTestServer').addEventListener('click', testServer);
    $('#settingsModal').addEventListener('click', (e) => { if (e.target.id === 'settingsModal') closeSettings(); });
    $('#helpModal').addEventListener('click', (e) => { if (e.target.id === 'helpModal') $('#helpModal').classList.add('hidden'); });

    /* --- atajos --- */
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeSettings();
        $('#helpModal').classList.add('hidden');
        closeDrawers();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        $('#btnSidebar').click();
      }
    });

    /* --- arrastrar y soltar archivos --- */
    let veil = null;
    let dragDepth = 0;
    window.addEventListener('dragover', (e) => {
      if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
      e.preventDefault();
      if (!veil) {
        veil = document.createElement('div');
        veil.className = 'drop-veil';
        veil.textContent = 'Suelta los archivos para agregarlos al proyecto 📂';
        document.body.appendChild(veil);
      }
    });
    window.addEventListener('dragleave', (e) => {
      if (veil && e.clientX === 0 && e.clientY === 0) { veil.remove(); veil = null; }
    });
    window.addEventListener('drop', (e) => {
      if (veil) { veil.remove(); veil = null; }
      if (!e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
      e.preventDefault();
      Files.uploadFiles(e.dataTransfer.files);
    });

    /* --- redimensionar: cambiar de modo cajón/panel --- */
    window.addEventListener('resize', U.debounce(() => {
      updateDevice();

      const w = window.innerWidth;
      const layout = $('#layout');
      const estabaCerrado = layout.classList.contains('panel-closed');

      if (w > 1180) {
        $('#panel').classList.remove('open');
        $('#panelOverlay').classList.remove('show');
        // al agrandar la ventana el panel vuelve a mostrarse (antes se quedaba oculto)
        if (estabaCerrado) layout.classList.remove('panel-closed');
      } else {
        layout.classList.add('panel-closed');
      }
      if (w > 900) {
        $('#sidebar').classList.remove('open');
        $('#sidebarOverlay').classList.remove('show');
      }

      /* el tamaño de la vista previa solo se reinicia al cruzar el ancho:
         así la barra de URL o el teclado del móvil no lo resetean */
      if (estabaCerrado !== (w <= 1180)) {
        Preview.setDevice(0);
        $$('.device-btn').forEach((b, i) => b.classList.toggle('active', i === 0));
      }
    }, 150));
  }

  function closeDrawers() {
    $('#sidebar').classList.remove('open');
    $('#panel').classList.remove('open');
    $('#sidebarOverlay').classList.remove('show');
    $('#panelOverlay').classList.remove('show');
  }

  function autoGrow() {
    const ta = $('#input');
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 180) + 'px';
  }

  /* =========================================================
     ADJUNTAR IMÁGENES (móvil: galería/cámara · PC: archivo o Ctrl+V)
     ========================================================= */
  function readImageScaled(file) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => {
        const url = String(fr.result);
        // las imágenes grandes se reducen para no llenar la caché del navegador
        if (file.size <= 900 * 1024) return resolve(url);
        const img = new Image();
        img.onload = () => {
          const max = 1400;
          const scale = Math.min(1, max / Math.max(img.width, img.height));
          if (scale === 1) return resolve(url);
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          try {
            resolve(c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.86));
          } catch (e) { resolve(url); }
        };
        img.onerror = () => resolve(url);
        img.src = url;
      };
      fr.onerror = () => reject(fr.error);
      fr.readAsDataURL(file);
    });
  }

  function addAttachments(list) {
    const files = Array.from(list || []).filter((f) => /^image\//.test(f.type || ''));
    if (!files.length) { U.toast('Solo se pueden adjuntar imágenes.', 'err'); return; }
    files.slice(0, 6).forEach((file) => {
      if (file.size > 6 * 1024 * 1024) { U.toast('Imagen demasiado grande (máx 6 MB): ' + file.name, 'err'); return; }
      if (state.attachments.length >= 6) { U.toast('Máximo 6 imágenes por mensaje.', 'info'); return; }
      readImageScaled(file)
        .then((dataUrl) => {
          state.attachments.push({ name: file.name, dataUrl });
          renderAttachRow();
        })
        .catch(() => U.toast('No se pudo leer la imagen: ' + file.name, 'err'));
    });
  }

  function renderAttachRow() {
    const row = $('#attachRow');
    if (!row) return;
    const list = state.attachments;
    row.hidden = !list.length;
    row.innerHTML = list.map((a, i) =>
      '<div class="attach-thumb"><img src="' + a.dataUrl + '" alt="' + U.esc(a.name) + '">' +
      '<button type="button" class="ax" data-ax="' + i + '" title="Quitar">✕</button></div>'
    ).join('');
    const hint = $('#attachHint');
    if (hint) {
      hint.hidden = !list.length;
      hint.textContent = list.length ? list.length + ' imagen(es) lista(s) para enviar' : '';
    }
  }

  /* =========================================================
     PWA — instalar la app en móvil / PC
     ========================================================= */
  function isIOS() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }
  function isStandalone() {
    try { return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; }
    catch (e) { return false; }
  }

  function openInstallHelp() {
    const ios = isIOS();
    const android = /android/i.test(navigator.userAgent);
    $('#installStepsAndroid').hidden = !android;
    $('#installStepsIos').hidden = !ios;
    $('#installStepsPc').hidden = android || ios;
    $('#btnDoInstall').hidden = !state.deferredPrompt;
    $('#installModal').classList.remove('hidden');
  }

  function initPWA() {
    // caché offline (solo en http/https; en file:// no aplica)
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      // si el service worker se actualiza (nueva versión), recarga una vez
      // para que el celular deje de ver la versión vieja de la caché
      const hadController = !!navigator.serviceWorker.controller;
      let reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || reloading) return;   // primera instalación: sin recarga
        reloading = true;
        location.reload();
      });
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }

    const btn = $('#btnInstall');
    if (isStandalone()) { btn.hidden = true; return; }   // ya está instalada

    btn.hidden = false;   // siempre visible mientras no esté instalada

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredPrompt = e;
      btn.hidden = false;
    });
    window.addEventListener('appinstalled', () => {
      state.deferredPrompt = null;
      btn.hidden = true;
      U.toast('✅ Nova IA instalada: ya la tienes en tu pantalla de inicio', 'ok', 5000);
    });

    btn.addEventListener('click', async () => {
      if (state.deferredPrompt) {
        state.deferredPrompt.prompt();
        const res = await state.deferredPrompt.userChoice.catch(() => null);
        state.deferredPrompt = null;
        if (res && res.outcome === 'accepted') { btn.hidden = true; return; }
        btn.hidden = false;
        return;
      }
      openInstallHelp();   // iOS / sin soporte: instrucciones manuales
    });

    $('#btnCloseInstall').addEventListener('click', () => $('#installModal').classList.add('hidden'));
    $('#btnCancelInstall').addEventListener('click', () => $('#installModal').classList.add('hidden'));
    $('#installModal').addEventListener('click', (e) => { if (e.target.id === 'installModal') $('#installModal').classList.add('hidden'); });
    $('#btnDoInstall').addEventListener('click', async () => {
      if (!state.deferredPrompt) return;
      state.deferredPrompt.prompt();
      const res = await state.deferredPrompt.userChoice.catch(() => null);
      state.deferredPrompt = null;
      $('#installModal').classList.add('hidden');
      if (res && res.outcome === 'accepted') $('#btnInstall').hidden = true;
    });
  }

  /* en móvil/tablet la vista previa se abre como cajón a pantalla completa */
  function openPreviewPanel() {
    if (window.innerWidth > 1180) { switchTab('preview'); return; }
    $('#layout').classList.remove('panel-closed');
    $('#panel').classList.add('open');
    $('#panelOverlay').classList.add('show');
    switchTab('preview');
  }

  /* =========================================================
     INICIO
     ========================================================= */
  /* proyecto de ejemplo: primer arranque y botón "Restaurar ejemplo" */
  let SAMPLE_FILES = [];

  async function init() {
    Store.load();
    if (!Store.active) Store.createChat();
    updateEnginePill();
    renderServerStatus();

    Preview.init();
    Preview.onLogs = () => Preview.renderConsole();

    Files.onChange = onFilesChange;
    await Files.init();

    SAMPLE_FILES = [
        {
          name: 'index.html',
          content:
            '<!DOCTYPE html>\n<html lang="es">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>Mi primera página</title>\n  <link rel="stylesheet" href="styles.css">\n</head>\n<body>\n  <main>\n    <h1>¡Hola desde Nova IA! 👋</h1>\n    <p>Esta es una página de ejemplo. Escríbeme en el chat y la cambio por lo que quieras.</p>\n    <button id="boton">Haz clic aquí</button>\n    <p id="salida"></p>\n  </main>\n  <script src="app.js"><\/script>\n</body>\n</html>\n',
        },
        {
          name: 'styles.css',
          content:
            ':root{--accent:#6c8cff}*{box-sizing:border-box}\nbody{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;background:linear-gradient(135deg,#0a0e17,#1a1030);color:#e7ecf7}\nmain{text-align:center;padding:32px;max-width:520px}\nh1{font-size:2.2rem;margin-bottom:.4rem}\np{color:#9aa6c0;line-height:1.6}\nbutton{margin-top:14px;padding:12px 26px;font-size:16px;font-weight:600;color:#fff;background:linear-gradient(135deg,#6c8cff,#a56cff);border:none;border-radius:12px;cursor:pointer;transition:.2s}\nbutton:hover{transform:translateY(-2px);box-shadow:0 10px 26px rgba(108,140,255,.4)}\n#salida{min-height:26px;color:#7fe3b6;font-weight:600}\n',
        },
        {
          name: 'app.js',
          content:
            'const boton = document.getElementById("boton");\nconst salida = document.getElementById("salida");\nlet clicks = 0;\n\nboton.addEventListener("click", () => {\n  clicks++;\n  salida.textContent = "¡Llevas " + clicks + " clic" + (clicks > 1 ? "s" : "") + "! 🎉";\n  console.log("Clic registrado:", clicks);\n});\n',
        },
      ];
    if (!Files.list().length && !U.ls.get('nova.sample')) {
      U.ls.set('nova.sample', '1');
      // arranque limpio: proyecto de ejemplo para que se vea todo funcionando
      Files.setMany(SAMPLE_FILES);
    }

    renderChatList();
    renderMessages(true);
    renderFileTree();
    renderCodeTabs();

    bind();

    const first = Files.list()[0];
    if (first) openFile(first, { show: false });

    if (window.innerWidth > 1180) $('#layout').classList.remove('panel-closed');
    else $('#layout').classList.add('panel-closed');

    updateDevice();   // si es celular, deja la consola fuera del panel

    if (!U.ls.get('nova.help')) {
      $('#helpModal').classList.remove('hidden');
      U.ls.set('nova.help', '1');
    }

    initPWA();

    setTimeout(() => Preview.render(true), 60);
  }

  init();
})();
