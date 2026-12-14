/* ============================================================
   Nova IA — módulo de IA con ROTACIÓN AUTOMÁTICA de motores
   ------------------------------------------------------------
   Si el motor principal se queda sin cupo (429/402), falla o
   está mal configurado, Nova pasa SOLO al siguiente motor
   disponible (gratis o con tu clave) sin gastar nada.
   ============================================================ */
(function () {
  'use strict';

  const AI = { lastUsed: null, cooldowns: {} };

  /* ---------------- error de motor ---------------- */
  function EngineError(message, status, retryAfter, engineId) {
    const e = new Error(message);
    e.name = 'EngineError';
    e.status = status || 0;
    e.retryAfter = retryAfter || 0;
    e.engineId = engineId || null;
    return e;
  }

  /* ---------------- errores amigables ---------------- */
  function friendly(status, detail) {
    const d = detail ? ' ' + String(detail).slice(0, 200) : '';
    if (status === 401 || status === 403) return 'Clave API inválida o sin permiso. Revísala en ⚙️ Configuración.' + d;
    if (status === 402) return 'Límite gratuito temporal alcanzado (1 mensaje cada ~45 s). La app reintenta sola en unos segundos.' + d;
    if (status === 429) return 'Límite de uso alcanzado (429). La app reintenta sola en unos segundos.' + d;
    if (status === 404) return 'Modelo no encontrado (404).' + d;
    if (status === 400) return 'Solicitud rechazada (400).' + d;
    if (status === 413) return 'La petición es demasiado grande para ese motor (413).' + d;
    if (status >= 500) return 'El servicio de IA está con problemas (' + status + ').' + d;
    if (status === 0) return 'No se pudo conectar con el servicio de IA (red o CORS).' + d;
    return 'Error del servicio (' + status + ').' + d;
  }

  function retryAfterOf(res) {
    const h = res.headers && res.headers.get('Retry-After');
    if (!h) return 0;
    const n = Number(h);
    if (!isNaN(n) && n > 0) return Math.min(n, 3600);
    const t = Date.parse(h);
    if (!isNaN(t)) return Math.max(0, Math.min(3600, Math.round((t - Date.now()) / 1000)));
    return 0;
  }

  async function readError(res, eng) {
    let detail = '';
    try {
      const txt = await res.text();
      try {
        const j = JSON.parse(txt);
        detail = (j.error && (j.error.message || j.error)) || j.message || txt;
      } catch (e) { detail = txt; }
    } catch (e) { /* noop */ }
    let retry = retryAfterOf(res);
    // pollinations avisa el tiempo en el cuerpo del error: "Retry after 45s"
    if (!retry) {
      const m = /retry after (\d+)\s*s/i.exec(detail);
      if (m) retry = Math.min(3600, parseInt(m[1], 10) || 0);
    }
    return EngineError(friendly(res.status, detail), res.status, retry, eng && eng.id);
  }

  /* ---------------- parser SSE ---------------- */
  async function* sseEvents(res) {
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, idx).replace(/\r$/, '');
        buf = buf.slice(idx + 1);
        if (line.startsWith('data:')) yield line.slice(5).trim();
      }
    }
    const tail = buf.replace(/\r$/, '').trim();
    if (tail.startsWith('data:')) yield tail.slice(5).trim();
  }

  function isAbort(err) {
    return !!err && (err.name === 'AbortError' || err.code === 20);
  }

  /* ---------------- genérico compatible con OpenAI ---------------- */
  async function sendOpenAI(url, model, messages, apiKey, onDelta, signal, eng) {
    const headers = { 'Content-Type': 'application/json', Accept: 'text/event-stream' };
    if (apiKey) headers.Authorization = 'Bearer ' + apiKey;

    const body = { model, messages, stream: true, temperature: 0.75 };
    if (url.indexOf('pollinations.ai') !== -1) body.referrer = 'nova-ia';

    let res;
    try {
      res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal });
    } catch (err) {
      if (isAbort(err)) throw err;
      throw EngineError(friendly(0, err && err.message), 0, 0, eng && eng.id);
    }
    if (!res.ok) throw await readError(res, eng);

    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    let text = '';

    if (ctype.indexOf('event-stream') !== -1) {
      for await (const ev of sseEvents(res)) {
        if (!ev || ev === '[DONE]') continue;
        let j;
        try { j = JSON.parse(ev); } catch (e) { continue; }
        const d = j.choices && j.choices[0] && j.choices[0].delta;
        const piece = d && d.content;
        if (piece) { text += piece; if (onDelta) onDelta(piece, text); }
      }
    } else {
      const txt = await res.text();
      if (txt.trim().startsWith('{')) {
        try {
          const j = JSON.parse(txt);
          text = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || txt;
        } catch (e) { text = txt; }
      } else {
        text = txt; // endpoint de texto plano
      }
      if (onDelta && text) onDelta(text, text);
    }

    if (!text) throw EngineError('El motor no devolvió texto.', 0, 0, eng && eng.id);
    return text;
  }

  /* ---------------- Google Gemini ---------------- */
  async function sendGemini(model, apiKey, messages, onDelta, signal, eng) {
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
      encodeURIComponent(model) + ':streamGenerateContent?alt=sse&key=' + encodeURIComponent(apiKey);

    const contents = [];
    let system = '';
    for (const m of messages) {
      if (m.role === 'system') { system += (system ? '\n\n' : '') + m.content; continue; }
      contents.push({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.content) }] });
    }
    const body = { contents };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    body.generationConfig = { temperature: 0.75 };

    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify(body),
        signal,
      });
    } catch (err) {
      if (isAbort(err)) throw err;
      throw EngineError(friendly(0, err && err.message), 0, 0, eng && eng.id);
    }
    if (!res.ok) throw await readError(res, eng);

    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    let text = '';

    if (ctype.indexOf('event-stream') !== -1) {
      for await (const ev of sseEvents(res)) {
        if (!ev) continue;
        let j;
        try { j = JSON.parse(ev); } catch (e) { continue; }
        const cand = j.candidates && j.candidates[0];
        const parts = cand && cand.content && cand.content.parts;
        if (Array.isArray(parts)) {
          for (const p of parts) if (p && p.text) { text += p.text; if (onDelta) onDelta(p.text, text); }
        }
        if (j.promptFeedback && j.promptFeedback.blockReason) {
          throw EngineError('Gemini bloqueó la respuesta (' + j.promptFeedback.blockReason + ').', 400, 0, eng && eng.id);
        }
      }
    } else {
      const txt = await res.text();
      try {
        const j = JSON.parse(txt);
        const arr = Array.isArray(j) ? j : [j];
        for (const item of arr) {
          const cand = item.candidates && item.candidates[0];
          const parts = cand && cand.content && cand.content.parts;
          if (Array.isArray(parts)) for (const p of parts) if (p && p.text) text += p.text;
        }
        if (!text) text = txt;
      } catch (e) { text = txt; }
      if (onDelta && text) onDelta(text, text);
    }

    if (!text) throw EngineError('Gemini no devolvió texto.', 0, 0, eng && eng.id);
    return text;
  }

  /* ================= ROTACIÓN ================= */

  const FREE_URL = 'https://text.pollinations.ai/openai';

  /* ¿tiene credenciales/está habilitado? */
  function usable(e) {
    if (!e || !e.enabled) return false;
    if (e.type === 'free') return true;
    if (e.type === 'gemini') return !!String(e.apiKey || '').trim();
    if (e.type === 'openai') {
      const base = String(e.baseUrl || '').trim();
      if (!base) return false;
      if (String(e.apiKey || '').trim()) return true;
      // servicios locales (Ollama, LM Studio) no necesitan clave
      return /localhost|127\.0\.0\.1|0\.0\.0\.0|ollama|lmstudio|lm studio/i.test(base);
    }
    return false;
  }

  function labelOf(e) {
    if (!e) return 'IA';
    if (e.type === 'free') return 'Gratis';
    if (e.id === 'gemini') return 'Gemini';
    if (e.id === 'openrouter') return 'OpenRouter';
    if (e.id === 'groq') return 'Groq';
    if (e.id === 'deepinfra') return 'DeepInfra';
    if (e.id === 'custom') return e.model || 'Clave propia';
    return e.label || e.id;
  }

  function shortOf(e) {
    if (!e) return 'IA';
    if (e.type === 'free') return 'Gratis';
    if (e.id === 'gemini') return 'Gemini';
    if (e.id === 'openrouter') return 'OpenRouter';
    if (e.id === 'groq') return 'Groq';
    if (e.id === 'deepinfra') return 'DeepInfra';
    return 'Clave propia';
  }

  /* Orden: primero el motor principal, luego el resto.
     Los que están "enfriados" (límite recién alcanzado) se saltan
     solo si hay alternativas. */
  function orderedEngines() {
    const list = (Store.settings.engines || []).slice();
    const primary = Store.settings.primary;
    const usableList = list.filter(usable);
    const pref = usableList.filter((e) => e.id === primary);
    const rest = usableList.filter((e) => e.id !== primary);
    const all = pref.concat(rest);
    const now = Date.now();
    const fresh = all.filter((e) => (AI.cooldowns[e.id] || 0) <= now);
    return fresh.length ? fresh : all;
  }

  /* El motor gratis prueba varios modelos si uno falla (mismo proveedor). */
  async function runFree(e, messages, onDelta, signal) {
    const first = String(e.model || 'openai-fast').trim() || 'openai-fast';
    const chain = [first, 'openai', 'openai-fast'].filter((m, i, a) => a.indexOf(m) === i);
    let lastErr = null;
    for (const m of chain) {
      try {
        return await sendOpenAI(FREE_URL, m, messages, null, onDelta, signal, e);
      } catch (err) {
        if (isAbort(err)) throw err;
        lastErr = err;
        const st = err && err.status;
        // solo reintenta con otro modelo si el fallo es del modelo/servicio,
        // no si es límite de uso (429/402), clave (401/403) o tamaño (413)
        if (st === 429 || st === 402 || st === 401 || st === 403 || st === 400 || st === 413) throw err;
      }
    }
    throw lastErr || EngineError('El motor gratis no respondió.', 0, 0, e.id);
  }

  function runEngine(e, messages, onDelta, signal) {
    if (e.type === 'free') return runFree(e, messages, onDelta, signal);
    if (e.type === 'gemini') {
      return sendGemini(String(e.model || 'gemini-2.5-flash').trim(), String(e.apiKey).trim(), messages, onDelta, signal, e);
    }
    const base = String(e.baseUrl || '').trim().replace(/\/+$/, '');
    if (!base) throw EngineError('Falta la URL base compatible con OpenAI (⚙️ Configuración).', 400, 0, e.id);
    return sendOpenAI(base + '/chat/completions', String(e.model || '').trim(), messages,
      String(e.apiKey || '').trim(), onDelta, signal, e);
  }

  function cooldownFor(err) {
    const st = err && err.status;
    if (st === 429) return (err.retryAfter || 90) * 1000;
    if (st === 402) return (err.retryAfter || 120) * 1000;
    if (st >= 500) return (err.retryAfter || 30) * 1000;
    if (st === 0) return 20 * 1000;
    if (st === 401 || st === 403) return 10 * 60 * 1000; // clave mala: no insista
    if (st === 404) return 5 * 60 * 1000;
    if (st === 400) return 3 * 60 * 1000; // petición rechazada: suele repetirse
    return 0;
  }

  /* ---------------- espera por límite de uso ----------------
     El motor gratis permite ~1 mensaje cada 45 s por IP: en vez de
     fallar, la app espera ese tiempo (con cuenta regresiva visible)
     y reintenta sola. El usuario puede cancelar con ⏹. */
  function rateWait(err) {
    if (!err || (err.status !== 402 && err.status !== 429)) return 0;
    let s = err.retryAfter || 0;
    if (!s) {
      const m = /(\d+)\s*s/i.exec(String(err.message || ''));
      if (m) s = parseInt(m[1], 10);
    }
    if (!s) s = 45;
    return Math.min(Math.max(s, 5), 180);
  }

  /* duerme hasta ms o hasta que se aborta; resuelve false si se abortó */
  function sleepAbort(ms, signal) {
    return new Promise((resolve) => {
      if (signal && signal.aborted) { resolve(false); return; }
      let done = false;
      let t = null;
      const finish = (ok) => {
        if (done) return;
        done = true;
        if (t) clearTimeout(t);
        if (signal) signal.removeEventListener('abort', onAbort);
        resolve(ok);
      };
      const onAbort = () => finish(false);
      t = setTimeout(() => finish(!(signal && signal.aborted)), ms);
      if (signal) signal.addEventListener('abort', onAbort);
    });
  }

  /* ---------------- envío principal con rotación ---------------- */
  AI.send = async function (opts) {
    const messages = opts.messages || [];
    const onDelta = opts.onDelta;
    const signal = opts.signal;

    const cands = orderedEngines();
    if (!cands.length) {
      throw new Error('Ningún motor disponible. Activa "Gratis sin clave" o agrega una clave gratuita en ⚙️ Configuración.');
    }

    let emitted = 0;
    const wrap = onDelta ? function (p, t) { emitted++; onDelta(p, t); } : null;
    let lastErr = null;
    let waits = 0;

    for (let i = 0; i < cands.length; i++) {
      const e = cands[i];
      if (signal && signal.aborted) {
        const a = new Error('abortado'); a.name = 'AbortError'; throw a;
      }
      try {
        const text = await runEngine(e, messages, wrap, signal);
        AI.lastUsed = e.id;
        delete AI.cooldowns[e.id]; // funcionó: se recupera
        if (opts.onEngine) opts.onEngine(e, i);
        return { text, engine: e.id, label: labelOf(e), model: String(e.model || '').trim(), rotated: i > 0 };
      } catch (err) {
        if (isAbort(err)) throw err;
        lastErr = err;
        const cool = cooldownFor(err);
        if (cool) AI.cooldowns[e.id] = Date.now() + cool;
        // si ya salió texto parcial, no se puede reiniciar limpio
        if (emitted > 0) throw lastErr;
        // límite de uso temporal (402/429) → espera y reintenta solo
        const wait = rateWait(err);
        if (wait && waits < 4 && !(signal && signal.aborted)) {
          waits++;
          if (opts.onWait) { try { opts.onWait(wait, waits); } catch (e2) { /* noop */ } }
          const ok = await sleepAbort(wait * 1000, signal);
          if (!ok) { const a = new Error('abortado'); a.name = 'AbortError'; throw a; }
          i--; // mismo motor, misma petición
          continue;
        }
        if (opts.onRotate && i < cands.length - 1) opts.onRotate(e, cands[i + 1], err);
        // si quedan candidatos, sigue con el siguiente
      }
    }

    throw lastErr || new Error('No se pudo contactar con ningún motor de IA. Inténtalo de nuevo en unos segundos.');
  };

  /* ---------------- info para la píldora superior ---------------- */
  AI.info = function () {
    const list = Store.settings.engines || [];
    const primary = list.find((e) => e.id === Store.settings.primary) || list.find(usable) || list[0];
    const n = list.filter(usable).length;
    const short = shortOf(primary);
    return {
      key: primary ? primary.id : 'free',
      label: labelOf(primary) + (n > 1 ? ' · rotación con ' + (n - 1) + ' más' : ''),
      short: n > 1 ? short + ' · auto' : short,
      custom: !!primary && primary.type !== 'free',
      engines: n,
    };
  };

  /* motores "usables" para el selector de la configuración */
  AI.usableList = function () {
    return (Store.settings.engines || []).filter(usable);
  };

  AI.labelOf = labelOf;
  AI.cooldownInfo = function () { return Object.assign({}, AI.cooldowns); };

  window.AI = AI;
})();
