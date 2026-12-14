/* ============================================================
   Nova IA — utilidades generales
   ============================================================ */
(function () {
  'use strict';

  const U = {};

  /* ---------- selectores ---------- */
  U.$ = (sel, root) => (root || document).querySelector(sel);
  U.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  /* ---------- escapado ---------- */
  U.esc = (s) =>
    String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  U.uid = () => 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  U.bytes = (n) => {
    if (n == null) return '0 B';
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1048576).toFixed(2) + ' MB';
  };

  U.timeAgo = (ts) => {
    const d = Date.now() - ts;
    const m = Math.floor(d / 60000);
    if (m < 1) return 'ahora';
    if (m < 60) return m + ' min';
    const h = Math.floor(m / 60);
    if (h < 24) return h + ' h';
    const days = Math.floor(h / 24);
    if (days < 7) return days + ' d';
    return new Date(ts).toLocaleDateString('es', { day: '2-digit', month: 'short' });
  };

  U.debounce = (fn, ms) => {
    let t;
    return function (...a) {
      clearTimeout(t);
      t = setTimeout(() => fn.apply(this, a), ms);
    };
  };

  /* ---------- almacenamiento seguro (funciona incluso en file://) ---------- */
  const mem = {};
  U.ls = {
    ok: true,
    get(k) {
      try { return localStorage.getItem(k); } catch (e) { U.ls.ok = false; return k in mem ? mem[k] : null; }
    },
    set(k, v) {
      try { localStorage.setItem(k, v); return true; }
      catch (e) { U.ls.ok = false; mem[k] = v; return false; }
    },
    del(k) {
      try { localStorage.removeItem(k); } catch (e) { /* noop */ }
      delete mem[k];
    },
    json(k, fallback) {
      const raw = U.ls.get(k);
      if (raw == null) return fallback;
      try { return JSON.parse(raw); } catch (e) { return fallback; }
    },
    setJson(k, v) {
      let data;
      try { data = JSON.stringify(v); } catch (e) { return false; }
      if (U.ls.set(k, data)) return true;
      // sin espacio: aviso una sola vez
      if (!U.ls._warned) { U.ls._warned = true; U.toast('Aviso: el navegador sin espacio para guardar más datos en este navegador.', 'err'); }
      return false;
    },
  };

  /* ---------- toasts ---------- */
  /* U.toast(mensaje, tipo, duraciónEnMs) — la duración es opcional */
  U.toast = (msg, type, ms) => {
    const box = document.getElementById('toasts');
    if (!box) return;
    const t = document.createElement('div');
    t.className = 'toast ' + (type || 'info');
    const ico = type === 'ok' ? '✅' : type === 'err' ? '⚠️' : 'ℹ️';
    t.innerHTML = '<span>' + ico + '</span><span></span>';
    t.lastChild.textContent = String(msg);
    box.appendChild(t);
    const dur = typeof ms === 'number' && ms > 0 ? ms : (type === 'err' ? 5200 : 3200);
    setTimeout(() => {
      t.style.transition = 'opacity .3s, transform .3s';
      t.style.opacity = '0';
      t.style.transform = 'translateY(10px)';
      setTimeout(() => t.remove(), 320);
    }, dur);
  };

  /* ---------- descargas ---------- */
  const MIMES = {
    html: 'text/html;charset=utf-8', htm: 'text/html;charset=utf-8',
    css: 'text/css;charset=utf-8', js: 'text/javascript;charset=utf-8',
    mjs: 'text/javascript;charset=utf-8', json: 'application/json;charset=utf-8',
    md: 'text/markdown;charset=utf-8', txt: 'text/plain;charset=utf-8',
    svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
    gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon', xml: 'application/xml',
    csv: 'text/csv;charset=utf-8', wasm: 'application/wasm', webmanifest: 'application/manifest+json',
  };
  U.mime = (name) => MIMES[String(name).split('.').pop().toLowerCase()] || 'application/octet-stream';

  U.download = (name, data) => {
    const blob = data instanceof Blob ? data : new Blob([data], { type: U.mime(name) });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = String(name).split('/').pop();
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  /* ---------- fetch con tiempo de espera ---------- */
  U.fetchTimeout = (url, opts, ms) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms || 20000);
    const o = Object.assign({}, opts, { signal: ctrl.signal });
    return fetch(url, o).finally(() => clearTimeout(timer));
  };

  /* ============================================================
     MARKDOWN → HTML (ligero, enfoque en chat)
     ============================================================ */
  function parseInfo(raw) {
    const out = { lang: '', file: '' };
    let s = String(raw || '').replace(/["'`]/g, '').trim();
    if (!s) return out;
    s = s.replace(/^(archivo|file|fichero)\s*=\s*/i, '');
    const tokens = s.split(/[\s:,=]+/).filter(Boolean);
    for (const t of tokens) {
      if (!out.file && /\.\w{1,14}$/.test(t)) out.file = t;
      else if (!out.lang && /^[A-Za-z0-9+#_.-]+$/.test(t)) out.lang = t.toLowerCase();
    }
    return out;
  }

  function renderCodeBlock(b, i) {
    const lang = U.esc(b.lang || 'código');
    const file = b.file ? U.esc(b.file) : '';
    return (
      '<div class="codeblock" data-idx="' + i + '">' +
        '<div class="code-head">' +
          '<span class="code-lang">' + lang + '</span>' +
          (file ? '<span class="code-file">📄 ' + file + '</span>' : '<span class="code-file"></span>') +
          '<button type="button" class="code-copy" data-copy="' + i + '">Copiar</button>' +
        '</div>' +
        '<pre><code>' + U.esc(b.code) + '</code></pre>' +
      '</div>'
    );
  }

  function inline(str) {
    // código en línea primero (se protege del resto)
    const codes = [];
    let s = str.replace(/`([^`\n]+)`/g, (m, c) => {
      codes.push(c);
      return '@@IC' + (codes.length - 1) + '@@';
    });
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
    s = s.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|#[^)\s]*)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    s = s.replace(/~~([^~\n]+)~~/g, '<del>$1</del>');
    s = s.replace(/@@IC(\d+)@@/g, (m, i) => '<code class="inline">' + U.esc(codes[+i]) + '</code>');
    return s;
  }

  U.mdToHtml = function (src) {
    if (src == null) return '';
    let text = String(src).replace(/\r\n/g, '\n');
    const blocks = [];

    // 1) bloques de código cercados
    text = text.replace(/```([^\n`]*)\n([\s\S]*?)```/g, (m, info, code) => {
      const meta = parseInfo(info);
      blocks.push({ lang: meta.lang, file: meta.file, code: code.replace(/\n+$/, '') });
      return '\n@@CB' + (blocks.length - 1) + '@@\n';
    });

    // 2) bloque sin cerrar (durante el streaming)
    const open = text.indexOf('```');
    if (open !== -1) {
      const rest = text.slice(open + 3);
      const nl = rest.indexOf('\n');
      const meta = parseInfo(nl >= 0 ? rest.slice(0, nl) : rest);
      blocks.push({ lang: meta.lang, file: meta.file, code: (nl >= 0 ? rest.slice(nl + 1) : '').replace(/\n+$/, '') });
      text = text.slice(0, open) + '\n@@CB' + (blocks.length - 1) + '@@\n';
    }

    // 3) escapar todo lo demás
    let out = U.esc(text);

    const lines = out.split('\n');
    const html = [];
    let i = 0;

    const isTableSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(l);
    const isBlockStart = (l) =>
      /^@@CB\d+@@$/.test(l.trim()) || /^#{1,6}\s/.test(l) || /^(-{3,}|\*{3,})\s*$/.test(l) ||
      /^\s*[-*+]\s+/.test(l) || /^\s*\d+[.)]\s+/.test(l) || /^\s*&gt;\s?/.test(l) ||
      /^\s*\|.*\|\s*$/.test(l);

    while (i < lines.length) {
      const line = lines[i];
      const t = line.trim();

      // marcador de código
      const cm = t.match(/^@@CB(\d+)@@$/);
      if (cm) { html.push(renderCodeBlock(blocks[+cm[1]], +cm[1])); i++; continue; }

      if (!t) { i++; continue; }

      // título
      const h = t.match(/^(#{1,6})\s+(.*)$/);
      if (h) { const lvl = Math.min(h[1].length, 4); html.push('<h' + lvl + '>' + inline(h[2]) + '</h' + lvl + '>'); i++; continue; }

      // separador
      if (/^(-{3,}|\*{3,})$/.test(t)) { html.push('<hr>'); i++; continue; }

      // tabla
      if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim()));
        const head = cells(line); i += 2;
        const rows = [];
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { rows.push(cells(lines[i])); i++; }
        html.push('<table><thead><tr>' + head.map((c) => '<th>' + c + '</th>').join('') + '</tr></thead><tbody>' +
          rows.map((r) => '<tr>' + r.map((c) => '<td>' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table>');
        continue;
      }

      // cita
      if (/^\s*&gt;\s?/.test(line)) {
        const buf = [];
        while (i < lines.length && /^\s*&gt;\s?/.test(lines[i])) { buf.push(lines[i].replace(/^\s*&gt;\s?/, '')); i++; }
        html.push('<blockquote>' + inline(buf.join(' ')) + '</blockquote>');
        continue;
      }

      // listas
      if (/^\s*[-*+]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
        const ordered = /^\s*\d+[.)]\s+/.test(line);
        const items = [];
        while (i < lines.length && (ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/).test(lines[i])) {
          items.push(lines[i].replace(ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/, ''));
          i++;
        }
        const tag = ordered ? 'ol' : 'ul';
        html.push('<' + tag + '>' + items.map((x) => '<li>' + inline(x) + '</li>').join('') + '</' + tag + '>');
        continue;
      }

      // párrafo
      const buf = [];
      while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) { buf.push(lines[i].trim()); i++; }
      if (buf.length) html.push('<p>' + inline(buf.join(' ')) + '</p>');
      else i++;
    }

    return html.join('\n');
  };

  /* ---------- extraer bloques de código de una respuesta ---------- */
  U.extractCodeBlocks = function (src) {
    const out = [];
    if (!src) return out;
    const text = String(src).replace(/\r\n/g, '\n');
    const re = /```([^\n`]*)\n([\s\S]*?)```/g;
    let m;
    while ((m = re.exec(text)) !== null) {
      const meta = parseInfo(m[1]);
      out.push({ lang: meta.lang, file: meta.file, code: m[2].replace(/\n+$/, '') });
    }
    return out;
  };

  /* ---------- nombre de archivo por defecto según el lenguaje ---------- */
  U.defaultFileName = function (lang, existing) {
    const l = String(lang || '').toLowerCase();
    const has = (n) => (existing || []).some((x) => x.toLowerCase() === n);
    if (l.startsWith('html')) return has('index.html') ? '' : 'index.html';
    if (l.startsWith('css')) return has('styles.css') ? '' : 'styles.css';
    if (l.startsWith('javascript') || l === 'js') return has('app.js') ? '' : 'app.js';
    if (l.startsWith('json')) return 'datos.json';
    if (l.startsWith('markdown')) return 'notas.md';
    if (l.startsWith('python')) return 'script.py';
    return '';
  };

  /* ---------- lenguaje a partir del nombre de archivo ---------- */
  U.langOf = function (name) {
    const ext = String(name).split('.').pop().toLowerCase();
    const map = { html: 'html', htm: 'html', css: 'css', js: 'javascript', mjs: 'javascript', json: 'json', md: 'markdown', py: 'python', txt: 'texto' };
    return map[ext] || ext;
  };

  window.U = U;
})();
