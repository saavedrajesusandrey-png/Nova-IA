/* ============================================================
   Nova IA — vista previa en vivo + consola del navegador
   ============================================================ */
(function () {
  'use strict';

  const HOOK = `
<script>
(function(){
  function fmt(a){
    try{
      if(typeof a==='string') return a;
      if(a instanceof Error) return a.stack||a.message;
      if(a===undefined) return 'undefined';
      if(a===null) return 'null';
      if(typeof a==='object'){
        var seen=[];
        return JSON.stringify(a,function(k,v){
          if(typeof v==='object'&&v!==null){ if(seen.indexOf(v)>-1) return '[circular]'; seen.push(v); }
          if(typeof v==='function') return '[función]';
          return v;
        },0)||String(a);
      }
      return String(a);
    }catch(e){ return String(a); }
  }
  function post(level,text){
    try{ parent.postMessage({__nova:1,level:level,text:String(text).slice(0,3000),t:Date.now()},' *'.trim()); }catch(e){}
  }
  ['log','info','warn','error','debug'].forEach(function(k){
    var orig=console[k]?console[k].bind(console):null;
    console[k]=function(){
      try{ post(k==='debug'?'log':k, Array.prototype.map.call(arguments,fmt).join(' ')); }catch(e){}
      if(orig) try{ orig.apply(null,arguments); }catch(e){}
    };
  });
  window.addEventListener('error',function(e){
    if(e.target&&e.target!==window&&(e.target.src||e.target.href)){
      post('error','No se pudo cargar: '+(e.target.src||e.target.href));
      return;
    }
    post('error',(e.message||'Error')+(e.lineno?' (línea '+e.lineno+')':''));
  },true);
  window.addEventListener('unhandledrejection',function(e){
    post('error','Promesa rechazada: '+fmt(e.reason));
  });
  window.addEventListener('load',function(){ post('load','Página cargada correctamente'); });
})();
<\/script>`;

  const Preview = {
    logs: [],
    onLogs: null,
    currentDoc: null,
    frame: null,
    empty: null,

    init() {
      this.frame = document.getElementById('previewFrame');
      this.empty = document.getElementById('previewEmpty');

      window.addEventListener('message', (e) => {
        const d = e.data;
        if (!d || d.__nova !== 1) return;
        if (this.frame && e.source !== this.frame.contentWindow) return;
        if (d.level === 'load') return; // solo informativo
        this.logs.push({ level: d.level || 'log', text: d.text, t: d.t || Date.now() });
        if (this.logs.length > 400) this.logs.shift();
        if (this.onLogs) this.onLogs();
      });

      U.$$('#btnClearConsole').forEach((b) => b.addEventListener('click', () => this.clearLogs()));
      U.$$('.device-btn').forEach((b) =>
        b.addEventListener('click', () => {
          U.$$('.device-btn').forEach((x) => x.classList.remove('active'));
          b.classList.add('active');
          this.setDevice(parseInt(b.dataset.w, 10) || 0);
        })
      );
      document.getElementById('btnRefresh').addEventListener('click', () => this.render(true));
      document.getElementById('btnOpenTab').addEventListener('click', () => this.openInTab());

      this.renderConsole();
    },

    /* ---------- construcción del documento ---------- */
    resolveName(ref, fromName) {
      let r = String(ref).split('#')[0].split('?')[0];
      try { r = decodeURIComponent(r); } catch (e) { /* noop */ }
      const base = r.split('/').pop().toLowerCase();
      if (!base) return null;
      const list = Files.list();
      const dir = fromName && fromName.includes('/') ? fromName.slice(0, fromName.lastIndexOf('/') + 1) : '';
      const cand = (dir + r).replace(/^\.\//, '');
      const exact = list.find((n) => n.toLowerCase() === cand.toLowerCase());
      if (exact) return exact;
      return list.find((n) => n.split('/').pop().toLowerCase() === base) || null;
    },

    inlineAssets(html, fromName) {
      // <link rel="stylesheet" href="x.css">  →  <style>…</style>
      html = html.replace(/<link\b[^>]*>/gi, (tag) => {
        if (!/rel\s*=\s*["']?stylesheet/i.test(tag)) return tag;
        const m = tag.match(/href\s*=\s*["']([^"']+)["']/i);
        if (!m || /^(https?:)?\/\//i.test(m[1]) || m[1].indexOf('data:') === 0) return tag;
        const name = this.resolveName(m[1], fromName);
        if (!name) return tag;
        const css = Files.get(name);
        if (css == null) return tag;
        return '<style data-inlined="' + U.esc(name) + '">\n' + css + '\n</style>';
      });

      // <script src="x.js"></script>  →  <script>…</script>
      html = html.replace(/(<script\b[^>]*\bsrc\s*=\s*["'])([^"']+)(["'][^>]*>\s*<\/script>)/gi, (m, a, src, c) => {
        if (/^(https?:)?\/\//i.test(src) || src.indexOf('data:') === 0 || src.indexOf('blob:') === 0) return m;
        const name = this.resolveName(src, fromName);
        if (!name) return m;
        const js = Files.get(name);
        if (js == null) return m;
        return '<script data-inlined="' + U.esc(name) + '">' + String(js).replace(/<\/script>/gi, '<\\/script>') + '<\/script>';
      });

      return html;
    },

    injectHead(html, snippet) {
      if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => m + snippet);
      if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (m) => m + snippet);
      return snippet + html;
    },

    buildDoc() {
      const list = Files.list();
      const htmlName =
        list.find((n) => n.toLowerCase().endsWith('index.html')) ||
        list.find((n) => n.toLowerCase().endsWith('.html'));
      if (!htmlName) return null;

      let html = Files.get(htmlName);
      if (html == null) return null;

      html = this.inlineAssets(String(html), htmlName);
      html = this.injectHead(html, HOOK + '\n<base target="_blank">');
      return { name: htmlName, doc: html };
    },

    render(force) {
      if (!this.frame) return;
      const built = this.buildDoc();

      if (!built) {
        this.frame.hidden = true;
        this.empty.classList.remove('hidden');
        this.currentDoc = null;
        return;
      }

      const changed = built.doc !== this.currentDoc;
      if (!changed && !force) return;

      this.currentDoc = built.doc;
      this.empty.classList.add('hidden');
      this.frame.hidden = false;
      if (force) this.logs = [];
      this.frame.srcdoc = built.doc;
      this.renderConsole();
    },

    setDevice(width) {
      if (!this.frame) return;
      if (!width) {
        this.frame.classList.remove('device');
        this.frame.style.width = '';
      } else {
        this.frame.classList.add('device');
        this.frame.style.width = Math.min(width, window.innerWidth - 40) + 'px';
      }
    },

    openInTab() {
      const built = this.buildDoc();
      if (!built) { U.toast('Todavía no hay una página para abrir.', 'info'); return; }
      const url = URL.createObjectURL(new Blob([built.doc], { type: 'text/html;charset=utf-8' }));
      window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    },

    /* ---------- consola ---------- */
    clearLogs() {
      this.logs = [];
      this.renderConsole();
    },

    renderConsole() {
      const box = document.getElementById('consoleList');
      const badge = document.getElementById('consoleCount');
      if (!box) return;

      const count = this.logs.filter((l) => l.level === 'error').length;
      badge.textContent = count;
      badge.hidden = count === 0;
      badge.classList.toggle('zero', count === 0);

      if (!this.logs.length) {
        box.innerHTML = '<div class="console-empty">La consola está vacía. <code>console.log("hola")</code> aparecerá aquí.</div>';
        return;
      }

      box.innerHTML = this.logs
        .map((l) => {
          const ico = l.level === 'error' ? '❌' : l.level === 'warn' ? '⚠️' : l.level === 'info' ? 'ℹ️' : '›';
          const time = new Date(l.t).toLocaleTimeString('es', { hour12: false });
          return (
            '<div class="console-row lvl-' + l.level + '">' +
            '<span class="ct">' + time + '</span>' +
            '<span class="cm">' + U.esc(ico + ' ' + l.text) + '</span>' +
            '</div>'
          );
        })
        .join('');
      box.scrollTop = box.scrollHeight;
    },
  };

  window.Preview = Preview;
})();
