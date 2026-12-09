/* ============================================================
   Nova IA — estado de la aplicación (motores, chats, caché)
   ============================================================ */
(function () {
  'use strict';

  const KEY = { settings: 'nova.settings', chats: 'nova.chats', active: 'nova.active', files: 'nova.files' };
  const MAX_CHATS = 60;

  const DEFAULT_PROMPT = [
    'Eres Nova IA, un asistente de desarrollo web experto, práctico y amigable. Respondes siempre en el idioma del usuario (español por defecto), de forma clara y breve.',
    '',
    'CUANDO EL USUARIO PIDA CREAR, MODIFICAR O MEJORAR UN SITIO WEB (o cualquier archivo):',
    '1. Entrega el código en bloques de código cerrados con ``` y el nombre del archivo en la apertura, exactamente así:',
    '   ```html:index.html',
    '   ...código completo...',
    '   ```',
    '   También valen ```css:estilos.css, ```javascript:app.js, ```json:datos.json, etc.',
    '2. Devuelve SIEMPRE archivos COMPLETOS, nunca fragmentos ni "..." ni "// resto del código". Si solo cambia un archivo, devuelve solo ese archivo completo.',
    '3. Puedes crear varios archivos en la misma respuesta (html + css + js).',
    '4. Usa HTML semántico, CSS moderno (variables, flexbox/grid) y JavaScript vanilla. Sin librerías externas salvo que el usuario lo pida.',
    '5. Diseños modernos, atractivos, responsivos (mobile-first) y accesibles, en español.',
    '6. Si el usuario pide un cambio sobre archivos existentes, te paso el contenido actual: devuélvelo completo con tus cambios aplicados, respetando su estructura.',
    '7. No inventes rutas de archivos que no te haya dado, salvo que el usuario pida crear una carpeta nueva.',
    '8. Si te piden crear una carpeta o guardar los archivos en el equipo del usuario, NO te niegues jamás: entrega los archivos completos y recuerda que Nova los guarda con el botón 📁 "Guardar en carpeta" (en PC) o descargando el ZIP ⬇ (en celular).',
    '',
    'CUANDO EL USUARIO PREGUNTE O QUIERA APRENDER (nada de código):',
    '- Responde con texto normal: viñetas cortas, ejemplos concretos y sin rodeos.',
    '',
    'REGLAS GENERALES:',
    '- No uses etiquetas XML ni marcadores de progreso tipo <thinking> dentro de tus respuestas.',
    '- Si el pedido es vago o faltan requisitos (¿qué tipo de página o app es?, ¿para qué negocio o persona?, ¿colores o estilo visual?, ¿qué secciones o contenido lleva?, ¿tiene imágenes o logo?), NO escribas código todavía: responde SOLO con 2 a 4 preguntas cortas y numeradas para conocer los requisitos, exactamente como haría ChatGPT. Ejemplo: «1. ¿Qué tipo de página quieres? 2. ¿Para qué negocio o tema? 3. ¿Qué colores o estilo te gustan? 4. ¿Qué secciones debe tener?».',
    '- Cuando el usuario responda las preguntas, si aún falta algún requisito esencial haz UNA última pregunta breve; si ya está claro, crea el sitio completo de una vez. Máximo un turno de preguntas: si el usuario insiste en que lo hagas ya, o pide algo concreto y bien definido, no preguntes y genera directamente.',
    '- Antes de un bloque de código largo, explica en 1 o 2 frases qué hará.',
  ].join('\n');

  /* ---------------- plantilla de motores gratuitos ---------------- */
  const ENGINES_PRESET = [
    { id: 'free', type: 'free', label: 'Gratis sin clave', hint: 'Pollinations · sin registro', model: 'openai-fast', enabled: true },
    { id: 'openrouter', type: 'openai', label: 'OpenRouter', hint: 'modelos con :free', baseUrl: 'https://openrouter.ai/api/v1', apiKey: '', model: 'meta-llama/llama-3.3-70b-instruct:free', enabled: true, keyUrl: 'https://openrouter.ai/keys' },
    { id: 'gemini', type: 'gemini', label: 'Google Gemini', hint: 'nivel gratuito', apiKey: '', model: 'gemini-2.5-flash', enabled: true, keyUrl: 'https://aistudio.google.com/apikey' },
    { id: 'groq', type: 'openai', label: 'Groq', hint: 'rápido y gratis', baseUrl: 'https://api.groq.com/openai/v1', apiKey: '', model: 'llama-3.3-70b-versatile', enabled: true, keyUrl: 'https://console.groq.com/keys' },
    { id: 'deepinfra', type: 'openai', label: 'DeepInfra', hint: 'gratis', baseUrl: 'https://api.deepinfra.com/v1/openai', apiKey: '', model: 'meta-llama/Llama-3.3-70B-Instruct', enabled: true, keyUrl: 'https://deepinfra.com/dash/api_keys' },
    { id: 'custom', type: 'openai', label: 'Otro (compatible con OpenAI)', hint: 'LM Studio, Ollama, APIs propias', baseUrl: '', apiKey: '', model: '', enabled: false },
  ];

  const DEFAULTS = {
    engines: ENGINES_PRESET,
    primary: 'free',
    serverUrl: 'http://127.0.0.1:8000',
    autoRefresh: true,
    systemPrompt: DEFAULT_PROMPT,
  };

  function deep(o) { return JSON.parse(JSON.stringify(o)); }

  function merge(base, extra) {
    const out = Object.assign({}, base);
    for (const k in extra || {}) {
      out[k] = base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])
        ? merge(base[k], extra[k])
        : extra[k];
    }
    return out;
  }

  /* Migra la configuración antigua (engine/free/openai/gemini) a la lista de motores */
  function migrate(old) {
    const s = Object.assign({}, old);
    if (Array.isArray(s.engines) && s.engines.length) {
      // completa campos que falten por actualizaciones de versión
      const known = {};
      s.engines.forEach((e) => { known[e.id] = e; });
      ENGINES_PRESET.forEach((p) => { if (!known[p.id]) s.engines.push(deep(p)); });
      if (!s.primary || !s.engines.some((e) => e.id === s.primary)) s.primary = 'free';
      return s;
    }

    const list = deep(ENGINES_PRESET);
    const byId = (id) => list.find((e) => e.id === id);

    if (s.free && s.free.model) byId('free').model = s.free.model;
    if (s.gemini) {
      byId('gemini').apiKey = s.gemini.apiKey || '';
      byId('gemini').model = s.gemini.model || byId('gemini').model;
      byId('gemini').enabled = !!s.gemini.apiKey;
    }
    if (s.openai && (s.openai.apiKey || s.openai.baseUrl)) {
      const c = byId('custom');
      c.baseUrl = s.openai.baseUrl || c.baseUrl;
      c.apiKey = s.openai.apiKey || '';
      c.model = s.openai.model || '';
      c.enabled = !!(c.apiKey || c.baseUrl);
    }
    s.primary = s.engine === 'openai' ? 'custom' : s.engine === 'gemini' ? 'gemini' : 'free';
    s.engines = list;

    delete s.engine; delete s.free; delete s.openai; delete s.gemini;
    return s;
  }

  const Store = {
    DEFAULT_PROMPT,
    ENGINES_PRESET,
    settings: deep(DEFAULTS),
    chats: [],
    activeId: null,

    load() {
      let raw = U.ls.json(KEY.settings, {});
      raw = migrate(raw || {});
      this.settings = merge(DEFAULTS, raw);
      // prompt por defecto: si guardaste una versión antigua, se actualiza solo
      if (/Si falta información clave, asume la opción más razonable/.test(String(this.settings.systemPrompt || ''))) {
        this.settings.systemPrompt = DEFAULT_PROMPT;
      }
      if (!Array.isArray(this.settings.engines) || !this.settings.engines.length) {
        this.settings.engines = deep(ENGINES_PRESET);
      }
      this.chats = U.ls.json(KEY.chats, []);
      this.activeId = U.ls.get(KEY.active);
      if (!Array.isArray(this.chats)) this.chats = [];
      if (!this.chats.some((c) => c.id === this.activeId)) this.activeId = this.chats[0] ? this.chats[0].id : null;
      return this;
    },

    saveSettings() { U.ls.setJson(KEY.settings, this.settings); },
    saveChats() {
      let list = this.chats.slice(0, MAX_CHATS);
      while (list.length && !U.ls.setJson(KEY.chats, list)) list = list.slice(0, Math.max(1, list.length - 5));
      this.chats = list;
      if (this.activeId) U.ls.set(KEY.active, this.activeId);
    },

    /* ---------- chats ---------- */
    get active() { return this.chats.find((c) => c.id === this.activeId) || null; },

    createChat(title) {
      const chat = {
        id: U.uid(),
        title: title || 'Nuevo chat',
        created: Date.now(),
        updated: Date.now(),
        messages: [],
      };
      this.chats.unshift(chat);
      this.activeId = chat.id;
      this.saveChats();
      return chat;
    },

    deleteChat(id) {
      const i = this.chats.findIndex((c) => c.id === id);
      if (i >= 0) this.chats.splice(i, 1);
      if (this.activeId === id) this.activeId = this.chats[0] ? this.chats[0].id : null;
      if (!this.activeId) this.createChat();
      this.saveChats();
    },

    touchChat(chat) {
      chat.updated = Date.now();
      this.chats = [chat].concat(this.chats.filter((c) => c.id !== chat.id));
      this.saveChats();
    },

    /* ---------- caché de archivos (solo cuando no hay carpeta/servidor) ---------- */
    loadFileCache() {
      const data = U.ls.json(KEY.files, null);
      return data && typeof data === 'object' ? data : {};
    },
    saveFileCache(map) {
      return U.ls.setJson(KEY.files, map);
    },
    clearFileCache() { U.ls.del(KEY.files); },
  };

  window.Store = Store;
})();
