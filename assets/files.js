/* ============================================================
   Nova IA — gestión de archivos del proyecto
   Modos: navegador (carpeta / caché)  ·  servidor local (Python)
   Los binarios (imágenes…) se guardan como dataURL para la vista previa.
   ============================================================ */
(function () {
  'use strict';

  const TEXT_EXT = new Set([
    'html', 'htm', 'css', 'js', 'mjs', 'cjs', 'json', 'md', 'txt', 'svg', 'xml', 'csv',
    'webmanifest', 'map', 'ts', 'tsx', 'jsx', 'vue', 'svelte', 'astro', 'scss', 'sass', 'less',
    'php', 'py', 'rb', 'sh', 'bat', 'yml', 'yaml', 'toml', 'ini', 'env', 'gitignore', 'rc',
    'htaccess', 'txt1',
  ]);
  const SKIP_DIRS = new Set(['node_modules', '.git', '__pycache__', '.venv', 'venv']);

  const Files = {
    map: {},          // nombre → contenido de texto
    binaries: {},     // nombre → dataURL (imágenes, fuentes…)
    mode: 'none',     // 'none' | 'browser' | 'server'
    dirHandle: null,
    dirName: '',
    serverUrl: '',
    serverInfo: null,
    onChange: null,

    /* ---------------- lectura básica ---------------- */
    list() { return Object.keys(this.map).sort((a, b) => a.localeCompare(b, 'es')); },
    allNames() { return Array.from(new Set([...this.list(), ...Object.keys(this.binaries)])).sort((a, b) => a.localeCompare(b, 'es')); },
    get(name) { return Object.prototype.hasOwnProperty.call(this.map, name) ? this.map[name] : null; },
    isText(name) {
      const ext = String(name).split('.').pop().toLowerCase();
      if (!name.includes('.')) return true;
      return TEXT_EXT.has(ext);
    },

    emit() {
      if (typeof this.onChange === 'function') this.onChange();
    },

    /* ---------------- escritura ---------------- */
    set(name, content, opts) {
      opts = opts || {};
      name = String(name).replace(/^\.?\//, '').trim();
      if (!name) return false;
      this.map[name] = String(content);
      delete this.binaries[name];
      this.saveOne(name);
      if (!opts.silent) this.emit();
      return true;
    },

    setMany(list) {
      const names = [];
      for (const item of list) {
        const name = String(item.name).replace(/^\.?\//, '').trim();
        if (!name) continue;
        this.map[name] = String(item.content);
        delete this.binaries[name];
        names.push(name);
      }
      this.saveMany(names);
      this.emit();
    },

    setBinary(name, dataUrl) {
      this.binaries[name] = dataUrl;
      if (this.mode === 'none') this.saveCache();
      this.emit();
    },

    /* guarda un archivo en el origen activo */
    saveOne(name) {
      if (this.mode === 'none') { this.saveCache(); return; }
      if (this.mode === 'server') { this.saveNow(name); return; }
      if (this.mode === 'browser' && this.dirHandle) {
        this.writeToFolder(name, this.map[name]).catch((e) =>
          U.toast('No se pudo escribir "' + name + '" en la carpeta: ' + e.message, 'err'));
      }
    },

    saveMany(names) {
      if (this.mode === 'none') { this.saveCache(); return; }
      names.forEach((n) => this.saveOne(n));
    },

    saveCache: U.debounce(function () {
      Store.saveFileCache(Object.assign({}, Files.map, Files.binaries));
    }, 300),

    async remove(name) {
      delete this.map[name];
      delete this.binaries[name];
      try {
        if (this.mode === 'server' && this.serverUrl) {
          await U.fetchTimeout(this.serverUrl + '/api/file?path=' + encodeURIComponent(name), { method: 'DELETE' }, 8000);
        } else if (this.mode === 'browser' && this.dirHandle) {
          const parts = name.split('/').filter(Boolean);
          let dir = this.dirHandle;
          for (let i = 0; i < parts.length - 1; i++) dir = await dir.getDirectoryHandle(parts[i]);
          await dir.removeEntry(parts[parts.length - 1]);
        } else {
          Store.saveFileCache(Object.assign({}, this.map, this.binaries));
        }
      } catch (e) { /* el archivo puede no existir en origen */ }
      this.emit();
    },

    /* guardado inmediato en el origen activo */
    async saveNow(name) {
      if (!(name in this.map)) return;
      try {
        if (this.mode === 'server' && this.serverUrl) {
          await U.fetchTimeout(this.serverUrl + '/api/file', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: name, content: this.map[name] }),
          }, 15000);
        } else if (this.mode === 'browser' && this.dirHandle) {
          await this.writeToFolder(name, this.map[name]);
        }
      } catch (e) {
        U.toast('No se pudo guardar "' + name + '" en el origen: ' + e.message, 'err');
      }
    },

    /* ---------------- carpeta del navegador (File System Access) ---------------- */
    supportsFolder() { return typeof window.showDirectoryPicker === 'function'; },

    async writeToFolder(name, content) {
      if (!this.dirHandle) return false;
      const parts = String(name).split('/').filter(Boolean);
      let dir = this.dirHandle;
      for (let i = 0; i < parts.length - 1; i++) dir = await dir.getDirectoryHandle(parts[i], { create: true });
      const fh = await dir.getFileHandle(parts[parts.length - 1], { create: true });
      const w = await fh.createWritable();
      await w.write(content);
      await w.close();
      return true;
    },

    async openFolder() {
      if (!this.supportsFolder()) {
        U.toast('Tu navegador no permite abrir carpetas desde un archivo local. Usa el servidor local (Iniciar-servidor.bat) o descarga los archivos.', 'err', 6500);
        return false;
      }
      let handle;
      try {
        handle = await window.showDirectoryPicker({ mode: 'readwrite' });
      } catch (e) {
        if (e && e.name === 'AbortError') return false;
        U.toast('No se pudo abrir la carpeta: ' + e.message, 'err');
        return false;
      }
      const perm = await handle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        const g = await handle.requestPermission({ mode: 'readwrite' });
        if (g !== 'granted') { U.toast('Sin permiso de escritura en esa carpeta.', 'err'); return false; }
      }

      this.dirHandle = handle;
      this.dirName = handle.name;
      this.mode = 'browser';
      this.serverInfo = null;

      const loaded = await this.loadFromFolder();
      // lo que había en memoria y no está en la carpeta → se copia allí
      const missing = Object.keys(this.map).filter((n) => !(n in loaded));
      for (const n of missing) { try { await this.writeToFolder(n, this.map[n]); } catch (e) { /* noop */ } }

      this.map = Object.assign({}, this.map, loaded.map);
      this.binaries = Object.assign({}, this.binaries, loaded.binaries);

      U.toast(missing.length
        ? 'Carpeta "' + this.dirName + '" abierta · ' + missing.length + ' archivo(s) copiados allí'
        : 'Carpeta "' + this.dirName + '" abierta', 'ok');
      Store.saveFileCache({});
      this.emit();
      return true;
    },

    async loadFromFolder() {
      const map = {}, binaries = {};
      let total = 0;
      const walk = async (dir, prefix, depth) => {
        if (depth > 6) return;
        for await (const entry of dir.values()) {
          if (total > 30 * 1024 * 1024) return;
          if (entry.kind === 'directory') {
            if (SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
            await walk(entry, prefix + entry.name + '/', depth + 1);
            continue;
          }
          if (entry.name.startsWith('.')) continue;
          try {
            const file = await entry.getFile();
            if (file.size > 4 * 1024 * 1024) continue;
            total += file.size;
            const path = prefix + entry.name;
            if (this.isText(entry.name)) map[path] = await file.text();
            else binaries[path] = await readAsDataURL(file);
          } catch (e) { /* archivo bloqueado */ }
        }
      };
      await walk(this.dirHandle, '', 0);
      return { map, binaries };
    },

    /* ---------------- servidor local ---------------- */
    async ping(url) {
      const base = String(url || this.serverUrl || '').trim().replace(/\/+$/, '');
      const res = await U.fetchTimeout(base + '/api/ping', {}, 4000);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const j = await res.json();
      if (!j.ok) throw new Error('respuesta inválida');
      return j;
    },

    async useServer(url, opts) {
      opts = opts || {};
      const base = String(url).trim().replace(/\/+$/, '');
      const info = await this.ping(base);
      this.serverUrl = base;
      this.serverInfo = info;
      this.mode = 'server';
      this.dirHandle = null;
      this.dirName = info.workspace || 'sitios';

      const remote = await this.loadFromServer();
      const localKeys = Object.keys(this.map);

      if (!Object.keys(remote.map).length && !Object.keys(remote.binaries).length && localKeys.length) {
        // servidor vacío → subir lo que ya tenemos
        for (const n of localKeys) await this.saveNow(n);
        U.toast('Conectado al servidor local · ' + localKeys.length + ' archivo(s) subidos', 'ok');
      } else {
        this.map = remote.map;
        this.binaries = remote.binaries;
        if (!opts.quiet) U.toast('Conectado al servidor local · ' + this.list().length + ' archivo(s)', 'ok');
      }
      this.persist && this.persist.cancel && this.persist.cancel();
      Store.saveSettings();
      this.emit();
      return info;
    },

    async loadFromServer() {
      const tree = await (await U.fetchTimeout(this.serverUrl + '/api/tree', {}, 8000)).json();
      const map = {}, binaries = {};
      const files = (tree && tree.files) || [];
      for (const f of files) {
        if (f.size > 4 * 1024 * 1024) continue;
        try {
          const res = await U.fetchTimeout(this.serverUrl + '/api/file?path=' + encodeURIComponent(f.path), {}, 10000);
          if (!res.ok) continue;
          const j = await res.json();
          if (j.encoding === 'base64') binaries[f.path] = 'data:' + (j.mime || 'application/octet-stream') + ';base64,' + j.content;
          else map[f.path] = j.content;
        } catch (e) { /* noop */ }
      }
      return { map, binaries };
    },

    async disconnectServer() {
      if (this.mode !== 'server') return;
      Store.saveFileCache(Object.assign({}, this.map, this.binaries));
      this.mode = 'none';
      this.serverUrl = '';
      this.serverInfo = null;
      U.toast('Servidor desconectado. Los archivos siguen en este navegador.', 'info');
      this.emit();
    },

    /* ---------------- nuevas entradas ---------------- */
    async newFile(name) {
      name = String(name || '').trim().replace(/^\.?\//, '');
      if (!name) return false;
      if (name in this.map) { U.toast('Ese archivo ya existe.', 'err'); return false; }
      const ext = name.split('.').pop().toLowerCase();
      const initial = ext === 'html' ? '<!DOCTYPE html>\n<html lang="es">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>' + name.replace(/\.[^.]+$/, '') + '</title>\n</head>\n<body>\n  \n</body>\n</html>\n'
        : ext === 'css' ? '/* ' + name + ' */\n'
        : (ext === 'js' || ext === 'mjs') ? '// ' + name + '\n'
        : ext === 'json' ? '{}\n' : '';
      this.set(name, initial);
      await this.saveNow(name);
      return true;
    },

    async uploadFiles(fileList) {
      const files = Array.from(fileList || []);
      if (!files.length) return 0;
      let count = 0;
      for (const file of files) {
        const rel = file.webkitRelativePath || file.name;
        try {
          if (this.isText(file.name)) {
            this.set(rel, await file.text());
          } else {
            if (file.size > 4 * 1024 * 1024) continue;
            this.binaries[rel] = await readAsDataURL(file);
          }
          await this.saveNow(rel);
          count++;
        } catch (e) { /* noop */ }
      }
      this.emit();
      U.toast(count + ' archivo(s) agregados al proyecto', 'ok');
      return count;
    },

    /* ---------------- descargas ---------------- */
    async downloadZip() {
      const entries = [];
      for (const name of this.list()) entries.push({ name, content: this.map[name] });
      for (const name of Object.keys(this.binaries)) {
        try { entries.push({ name, content: dataUrlToBytes(this.binaries[name]) }); } catch (e) { /* noop */ }
      }
      if (!entries.length) { U.toast('No hay archivos para descargar todavía.', 'info'); return; }
      const blob = await Zip.build(entries);
      const base = this.mode === 'server' ? (this.dirName || 'proyecto') : this.dirName || 'proyecto-nova-ia';
      U.download(base + '.zip', blob);
      U.toast('ZIP generado con ' + entries.length + ' archivo(s)', 'ok');
    },

    /* ---------------- crear carpeta nueva con todo el proyecto ----------------
       En PC (Chrome/Edge) crea la carpeta donde el usuario elija (p. ej. el
       Escritorio) y escribe todos los archivos dentro. En celular o navegadores
       sin File System Access, descarga un ZIP con ese mismo nombre. */
    async saveToNewFolder(folderName) {
      const names = this.allNames();
      if (!names.length) { U.toast('Aún no hay archivos que guardar.', 'info'); return false; }
      const base = String(folderName || '').trim().replace(/[\\/:*?"<>|]/g, '').slice(0, 60);
      if (!base) return false;

      if (!this.supportsFolder()) {
        // celular / navegador sin carpetas → ZIP con el nombre pedido
        const prev = this.dirName;
        this.dirName = base;
        try { await this.downloadZip(); } finally { this.dirName = prev; }
        return true;
      }

      let parent;
      try {
        parent = await window.showDirectoryPicker({ mode: 'readwrite' });
      } catch (e) {
        if (e && e.name === 'AbortError') return false;
        U.toast('No se pudo abrir el selector de carpetas: ' + e.message, 'err');
        return false;
      }
      try {
        const perm = await parent.queryPermission({ mode: 'readwrite' });
        if (perm !== 'granted') {
          const g = await parent.requestPermission({ mode: 'readwrite' });
          if (g !== 'granted') { U.toast('Sin permiso de escritura en esa carpeta.', 'err'); return false; }
        }
        const dir = await parent.getDirectoryHandle(base, { create: true });
        let count = 0;
        for (const n of names) {
          const content = (n in this.map) ? this.map[n] : this.binaries[n];
          const parts = n.split('/').filter(Boolean);
          let d = dir;
          for (let i = 0; i < parts.length - 1; i++) d = await d.getDirectoryHandle(parts[i], { create: true });
          const fh = await d.getFileHandle(parts[parts.length - 1], { create: true });
          const w = await fh.createWritable();
          await w.write(content);
          await w.close();
          count++;
        }
        U.toast('📁 Carpeta "' + base + '" creada en "' + parent.name + '" con ' + count + ' archivo(s)', 'ok', 6500);
        return true;
      } catch (e) {
        U.toast('No se pudo crear la carpeta: ' + e.message, 'err');
        return false;
      }
    },

    download(name) {
      if (name in this.map) { U.download(name, this.map[name]); return; }
      if (name in this.binaries) {
        const a = document.createElement('a');
        a.href = this.binaries[name];
        a.download = name.split('/').pop();
        document.body.appendChild(a); a.click(); a.remove();
        return;
      }
      U.toast('Archivo no encontrado: ' + name, 'err');
    },

    /* ---------------- estado ---------------- */
    status() {
      const clean = String(this.dirName || '').replace(/\/+$/, '');
      if (this.mode === 'server') return { badge: 'servidor', text: 'Servidor local · ' + (clean || 'sitios') + '/', cls: 'server' };
      if (this.mode === 'browser') return { badge: 'carpeta', text: 'Carpeta "' + clean + '"', cls: 'folder' };
      return { badge: 'navegador', text: 'Navegador (se descarga)', cls: '' };
    },

    async init() {
      const cache = Store.loadFileCache();
      this.map = {};
      this.binaries = {};
      for (const k in cache) {
        if (typeof cache[k] !== 'string') continue;
        if (cache[k].startsWith('data:')) this.binaries[k] = cache[k];
        else this.map[k] = cache[k];
      }

      const url = Store.settings.serverUrl;
      // en https (GitHub Pages) no tiene sentido ni se permite llamar a http://127.0.0.1
      const mixto = /^http:\/\//i.test(String(url || '')) && location.protocol === 'https:';
      if (url && !mixto) {
        try {
          await this.useServer(url, { quiet: true });
        } catch (e) {
          this.mode = 'none';
          this.serverUrl = '';
        }
      }
      this.emit();
    },
  };

  /* ---------------- helpers ---------------- */
  function readAsDataURL(file) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result);
      fr.onerror = () => rej(fr.error);
      fr.readAsDataURL(file);
    });
  }

  function dataUrlToBytes(u) {
    const b64 = String(u).split(',')[1] || '';
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  window.Files = Files;
})();
