/* ============================================================
   NovaCut · editor de videos con IA para celular
   Todo el procesamiento ocurre en el navegador (sin servidores).
   ============================================================ */
(() => {
'use strict';

/* ---------------- utilidades ---------------- */
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fmt = t => {
  if (!isFinite(t) || t < 0) t = 0;
  const m = Math.floor(t / 60), s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
};
function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  $('toasts').appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .4s'; }, 2600);
  setTimeout(() => el.remove(), 3100);
}

/* ---------------- elementos ---------------- */
const video = $('video'), scanVideo = $('scanVideo'), canvas = $('canvas');
const editImage = $('editImage');
const ctx = canvas.getContext('2d', { alpha: false });
try { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; } catch (e) {}

/* ¿el navegador soporta filtros SVG en canvas? (nitidez real) */
let svgSharpOK = false;
try {
  ctx.filter = 'url(#nc-sharpen)';
  svgSharpOK = /url\(/.test(ctx.filter);
  ctx.filter = 'none';
} catch (e) {}
const kernEl = document.getElementById('ncKern');
const compEl = kernEl ? kernEl.nextElementSibling : null;

/* ---------------- estado ---------------- */
const state = {
  mode: 'video',                       // 'video' | 'image' | 'ai'
  file: null, url: null, duration: 0,
  img: null, imgUrl: null,             // imagen en edición
  frames: [], frameDur: 3, t: 0, playing: false,   // video creado con IA
  inP: 0, outP: 0,
  aspect: 'original', speed: 1, rot: 0, flipX: false, flipY: false,
  filter: { b: 100, c: 100, s: 100, h: 0, bl: 0, sh: 0, g: 0, se: 0 },
  preset: 'normal',
  texts: [], textSel: null, textShadow: true, textEditing: null, textColor: '#ffffff', textSize: 7,
  scenes: [],
  videoVol: 1, music: { url: null, name: '', vol: 0.6 },
  quality: 1080, imgScale: 1,
  exporting: false, exportPending: false, exportCancel: false, exportMime: ''
};
let audioBufCache = null;
const hasContent = () =>
  state.mode === 'video' ? !!state.file :
  state.mode === 'image' ? !!state.img :
  state.frames.length > 0;

/* tiempo unificado: el video real usa el <video>; el resto usa un reloj virtual */
function curT() { return state.mode === 'video' ? video.currentTime : state.t; }
function setT(t) {
  t = clamp(t, 0, state.duration);
  if (state.mode === 'video') { try { video.currentTime = t; } catch (e) {} }
  else state.t = t;
}
function isPlaying() { return state.mode === 'video' ? !video.paused : state.playing; }
const sleep = ms => new Promise(r => setTimeout(r, ms));
/* un <img> y un ImageBitmap se leen distinto */
const imgW = im => im.naturalWidth || im.width || 1;
const imgH = im => im.naturalHeight || im.height || 1;

/* ---------------- audio ---------------- */
let actx = null, vGain = null, mGain = null, streamDest = null, musicEl = null;
function initAudio() {
  if (actx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  actx = new AC();
  try {
    const vs = actx.createMediaElementSource(video);
    vGain = actx.createGain(); vGain.gain.value = state.videoVol;
    vs.connect(vGain);
    vGain.connect(actx.destination);
    streamDest = actx.createMediaStreamDestination();
    vGain.connect(streamDest);
  } catch (e) { /* si falla, seguimos sin grabar audio */ }
  if (musicEl) connectMusic();
}
function connectMusic() {
  if (!actx || !musicEl || musicEl._connected) return;
  try {
    const ms = actx.createMediaElementSource(musicEl);
    mGain = actx.createGain(); mGain.gain.value = state.music.vol;
    ms.connect(mGain);
    mGain.connect(actx.destination);
    if (streamDest) mGain.connect(streamDest);
    musicEl._connected = true;
  } catch (e) {}
}
function resumeAudio() { if (actx && actx.state === 'suspended') actx.resume().catch(() => {}); }

/* ---------------- carga de video ---------------- */
function loadeddata(v) {
  return new Promise((res, rej) => {
    if (v.readyState >= 2) return res();
    const ok = () => { cleanup(); res(); };
    const bad = () => { cleanup(); rej(new Error('No se pudo leer el video')); };
    const cleanup = () => { v.removeEventListener('loadeddata', ok); v.removeEventListener('error', bad); clearTimeout(t); };
    const t = setTimeout(bad, 15000);
    v.addEventListener('loadeddata', ok); v.addEventListener('error', bad);
  });
}
function seekTo(v, t) {
  return new Promise(res => {
    let done = false;
    const ok = () => { if (done) return; done = true; v.removeEventListener('seeked', ok); res(); };
    v.addEventListener('seeked', ok);
    setTimeout(ok, 3000);
    try { v.currentTime = t; } catch (e) { ok(); }
  });
}

async function loadFile(file) {
  if (!file) return;
  if (!file.type.startsWith('video/')) { toast('Ese archivo no es un video 🤔', 'err'); return; }
  if (state.url) URL.revokeObjectURL(state.url);
  state.file = file;
  state.url = URL.createObjectURL(file);
  video.src = state.url; scanVideo.src = state.url;
  showScan('Abriendo video…', 0.3);
  try {
    await loadeddata(video);
  } catch (e) {
    hideScan(); toast('No se pudo abrir el video 😕', 'err'); return;
  }
  await seekTo(video, 0.01);
  /* algunos WebM no traen duración: forzamos el cálculo y usamos respaldos */
  if (!isFinite(video.duration) || video.duration <= 0) await seekTo(video, 1e6);
  let dur = video.duration;
  if (!isFinite(dur) || dur <= 0) {
    try {
      dur = video.seekable.length ? video.seekable.end(0)
          : (video.buffered.length ? video.buffered.end(0) : 0);
    } catch (e) { dur = 0; }
  }
  state.duration = isFinite(dur) && dur > 0 ? dur : 0;
  state.inP = 0; state.outP = state.duration;
  state.texts = []; state.textSel = null; state.textEditing = null;
  state.scenes = []; audioBufCache = null;
  state.rot = 0; state.flipX = false; state.flipY = false;
  state.mode = 'video'; state.t = 0; state.playing = false; state.imgScale = 1;

  applyModeUI();
  sizeCanvas();
  updateBadge();
  updateTimeUI();
  renderTextList();
  hideScan();
  toast('Video listo ✅', 'ok');
  withScan(generateThumbs);
}

/* ---------------- dimensiones del lienzo ---------------- */
function srcSize() {
  if (state.mode === 'video') return [video.videoWidth || 1280, video.videoHeight || 720];
  if (state.mode === 'image') return [editImage.naturalWidth || 1080, editImage.naturalHeight || 1080];
  const f = state.frames[0];
  return f ? [imgW(f.img) || 1080, imgH(f.img) || 1920] : [1080, 1920];
}
function aspectWH() {
  const rot = state.rot % 180 !== 0;
  const [sw, sh] = srcSize();
  const vw = rot ? sh : sw;
  const vh = rot ? sw : sh;
  const map = { '9:16': [9, 16], '1:1': [1, 1], '4:5': [4, 5], '16:9': [16, 9] };
  if (state.aspect === 'original') return [vw || 9, vh || 16];
  return map[state.aspect];
}
function dimsFromAspect(aw, ah, longEdge) {
  let w, h;
  if (aw >= ah) { w = longEdge; h = Math.round(longEdge * ah / aw); }
  else { h = longEdge; w = Math.round(longEdge * aw / ah); }
  w = Math.max(2, w - (w % 2));   // h264 necesita medidas pares
  h = Math.max(2, h - (h % 2));
  return [w, h];
}
function sizeCanvas(longEdge) {
  const [aw, ah] = aspectWH();
  if (!longEdge) {
    const [sw, sh] = srcSize();
    const nat = Math.max(sw || 1280, sh || 1280);
    longEdge = Math.min(1280, Math.max(480, nat));
  }
  const [w, h] = dimsFromAspect(aw, ah, longEdge);
  canvas.width = w; canvas.height = h;
  try { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; } catch (e) {}
}
function updateBadge() {
  const [aw, ah] = aspectWH();
  const g = (a, b) => b ? g(b, a % b) : a;
  const d = g(aw, ah) || 1;
  $('stageBadge').textContent = `${aw / d}:${ah / d}`;
}

/* ---------------- dibujo ---------------- */
function updateSharpen(v) {
  if (!compEl) return;
  const k2 = (0.25 + (clamp(v, 0, 100) / 100) * 0.7).toFixed(3);
  compEl.setAttribute('k2', k2);
  compEl.setAttribute('k3', (1 - k2).toFixed(3));
}
function filterCSS() {
  const f = state.filter;
  const blurPx = (f.bl * canvas.height / 1000).toFixed(2);
  const base = `brightness(${f.b}%) contrast(${f.c}%) saturate(${f.s}%) hue-rotate(${f.h}deg) grayscale(${f.g}%) sepia(${f.se}%) blur(${blurPx}px)`;
  if (f.sh > 0 && svgSharpOK) {
    updateSharpen(f.sh);
    return `url(#nc-sharpen) ${base}`;
  }
  return base;
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
function textMetrics(g, t, fs) {
  g.font = `800 ${fs}px system-ui, -apple-system, sans-serif`;
  const w = g.measureText(t.text).width;
  return { w, h: fs * 1.25 };
}
function drawTexts(g, cw, ch) {
  if (!state.texts.length) return;
  g.save();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  state.texts.forEach(t => {
    const x = t.x * cw, y = t.y * ch, fs = t.size * ch;
    const m = textMetrics(g, t, fs);
    if (t.shadow) {
      g.shadowColor = 'rgba(0,0,0,.65)'; g.shadowBlur = fs * 0.28; g.shadowOffsetY = fs * 0.06;
    }
    if (t.bg) {
      g.fillStyle = 'rgba(0,0,0,.42)';
      roundRect(g, x - m.w / 2 - fs * 0.35, y - m.h / 2 - fs * 0.14, m.w + fs * 0.7, m.h + fs * 0.28, fs * 0.24);
      g.fill();
    }
    g.fillStyle = t.color;
    g.fillText(t.text, x, y);
    g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetY = 0;
    if (state.textSel === t.id && !state.exporting) {
      g.strokeStyle = '#4dd9a8'; g.lineWidth = Math.max(2, fs * 0.05);
      g.setLineDash([fs * 0.3, fs * 0.22]);
      roundRect(g, x - m.w / 2 - fs * 0.45, y - m.h / 2 - fs * 0.2, m.w + fs * 0.9, m.h + fs * 0.4, fs * 0.28);
      g.stroke(); g.setLineDash([]);
    }
  });
  g.restore();
}
/* dibuja una fuente (video/imagen/frame) con formato, rotación y filtros */
function drawCover(g, src, sw, sh, cw, ch, zoom, panX, panY) {
  g.translate(cw / 2 + (panX || 0), ch / 2 + (panY || 0));
  g.rotate(state.rot * Math.PI / 180);
  g.scale(state.flipX ? -1 : 1, state.flipY ? -1 : 1);
  const rot = state.rot % 180 !== 0;
  const effW = rot ? sh : sw, effH = rot ? sw : sh;
  const scale = Math.max(cw / effW, ch / effH) * (zoom || 1);
  g.drawImage(src, -sw * scale / 2, -sh * scale / 2, sw * scale, sh * scale);
}
/* cuadro de una escena del video creado con IA (Ken Burns) */
function frameAt(t) {
  const i = clamp(Math.floor(t / state.frameDur), 0, state.frames.length - 1);
  return { i, local: clamp(t - i * state.frameDur, 0, state.frameDur) };
}
function drawScene(g, cw, ch) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#000';
  g.fillRect(0, 0, cw, ch);

  if (state.mode === 'video') {
    if (!state.file || video.readyState < 2) return;
    g.save();
    try { g.filter = filterCSS(); } catch (e) {}
    drawCover(g, video, video.videoWidth, video.videoHeight, cw, ch);
    g.restore();
  } else if (state.mode === 'image') {
    if (!state.img || !editImage.naturalWidth) return;
    g.save();
    try { g.filter = filterCSS(); } catch (e) {}
    drawCover(g, editImage, editImage.naturalWidth, editImage.naturalHeight, cw, ch);
    g.restore();
  } else if (state.mode === 'ai') {
    if (!state.frames.length) return;
    const { i, local } = frameAt(state.t);
    const f = state.frames[i];
    if (!f || !f.img) return;
    const p = clamp(local / state.frameDur, 0, 1);
    const dir = i % 2 ? -1 : 1;                 // alterna el sentido del movimiento
    const zoom = 1.05 + 0.10 * (dir > 0 ? p : 1 - p);
    const panX = dir * (p - 0.5) * cw * 0.05;
    const panY = (i % 3 - 1) * (p - 0.5) * ch * 0.03;
    g.save();
    try { g.filter = filterCSS(); } catch (e) {}
    drawCover(g, f.img, imgW(f.img), imgH(f.img), cw, ch, zoom, panX, panY);
    g.restore();
  }
  drawTexts(g, cw, ch);
}
function drawFrame() {
  drawScene(ctx, canvas.width, canvas.height);
}

/* ---------------- línea de tiempo ---------------- */
const timeline = $('timeline');
function pctOf(t) { return state.duration ? clamp(t / state.duration, 0, 1) : 0; }
function updateTimeUI() {
  $('tCur').textContent = fmt(curT() || 0);
  $('tDur').textContent = fmt(state.duration);
  $('selInfo').textContent = `selección ${fmt(Math.max(0, state.outP - state.inP))}`;
  $('playhead').style.left = (pctOf(curT()) * 100) + '%';
  $('dimL').style.width = (pctOf(state.inP) * 100) + '%';
  $('dimR').style.width = ((1 - pctOf(state.outP)) * 100) + '%';
  $('hIn').style.left = `calc(${pctOf(state.inP) * 100}% - 13px)`;
  $('hOut').style.left = `calc(${pctOf(state.outP) * 100}% - 13px)`;
  $('hIn').style.right = 'auto';
  $('hOut').style.right = 'auto';
}
function clampToSel(t) {
  if (state.outP - state.inP < 0.05) return t;
  return clamp(t, state.inP, state.outP);
}
function seekPct(p) {
  if (!state.duration) return;
  setT(clampToSel(p * state.duration));
}
let scrubbing = false;
function pointerPct(e) {
  const r = timeline.getBoundingClientRect();
  return clamp((e.clientX - r.left) / r.width, 0, 1);
}
timeline.addEventListener('pointerdown', e => {
  if (e.target.closest('.handle') || e.target.closest('.mk')) return;
  scrubbing = true;
  try { timeline.setPointerCapture(e.pointerId); } catch (err) {}
  seekPct(pointerPct(e));
});
timeline.addEventListener('pointermove', e => { if (scrubbing) seekPct(pointerPct(e)); });
timeline.addEventListener('pointerup', () => scrubbing = false);
timeline.addEventListener('pointercancel', () => scrubbing = false);

function dragHandle(el, which) {
  let dragging = false;
  el.addEventListener('pointerdown', e => {
    e.stopPropagation(); e.preventDefault();
    dragging = true;
    try { el.setPointerCapture(e.pointerId); } catch (err) {}
  });
  el.addEventListener('pointermove', e => {
    if (!dragging) return;
    e.stopPropagation();
    const t = pointerPct(e) * state.duration;
    if (which === 'in') state.inP = clamp(t, 0, state.outP - 0.2);
    else state.outP = clamp(t, state.inP + 0.2, state.duration);
    setT(which === 'in' ? state.inP : state.outP);
    updateTimeUI();
  });
  const end = () => dragging = false;
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}
dragHandle($('hIn'), 'in');
dragHandle($('hOut'), 'out');

$('markers').addEventListener('click', e => {
  const mk = e.target.closest('.mk');
  if (!mk) return;
  setT(clampToSel(parseFloat(mk.dataset.t)));
});
function renderMarkers() {
  const box = $('markers');
  box.innerHTML = '';
  state.scenes.forEach(t => {
    const d = document.createElement('div');
    d.className = 'mk';
    d.dataset.t = t;
    d.style.left = (pctOf(t) * 100) + '%';
    d.title = 'Escena en ' + fmt(t);
    box.appendChild(d);
  });
}

/* ---------------- miniaturas ---------------- */
let scanLock = Promise.resolve();
function withScan(fn) {
  const p = scanLock.then(fn, fn);
  scanLock = p.catch(() => {});
  return p;
}
function showScan(text, pct) {
  $('scanOverlay').hidden = false;
  $('scanText').textContent = text;
  if (pct != null) $('scanBarFill').style.width = Math.round(pct * 100) + '%';
}
function hideScan() { $('scanOverlay').hidden = true; }

async function generateThumbs() {
  if (!state.duration) return;
  const box = $('thumbs');
  box.innerHTML = '';

  /* video creado con IA: las miniaturas son las propias escenas */
  if (state.mode === 'ai') {
    const els = [];
    state.frames.forEach(f => {
      const d = document.createElement('div');
      d.className = 'th';
      box.appendChild(d); els.push(d);
    });
    const c = document.createElement('canvas');
    c.width = 128; c.height = 96;
    const cx = c.getContext('2d');
    els.forEach((el, i) => {
      const f = state.frames[i];
      if (!f || !f.img) return;
      cx.fillStyle = '#000'; cx.fillRect(0, 0, c.width, c.height);
      const vw = imgW(f.img), vh = imgH(f.img);
      const sc = Math.max(c.width / vw, c.height / vh);
      cx.drawImage(f.img, (c.width - vw * sc) / 2, (c.height - vh * sc) / 2, vw * sc, vh * sc);
      el.style.backgroundImage = `url(${c.toDataURL('image/jpeg', 0.55)})`;
    });
    return;
  }

  const N = clamp(Math.round(state.duration / 2), 8, 16);
  const els = [];
  for (let i = 0; i < N; i++) {
    const d = document.createElement('div');
    d.className = 'th';
    box.appendChild(d); els.push(d);
  }
  const c = document.createElement('canvas');
  const ratio = canvas.height / canvas.width;
  c.width = 128; c.height = Math.max(40, Math.round(128 * ratio));
  const cx = c.getContext('2d');
  showScan('Generando miniaturas…', 0);
  for (let i = 0; i < N; i++) {
    const t = (state.duration * (i + 0.5)) / N;
    try {
      await seekTo(scanVideo, clamp(t, 0, Math.max(0, state.duration - 0.05)));
      cx.fillStyle = '#000'; cx.fillRect(0, 0, c.width, c.height);
      const vw = scanVideo.videoWidth, vh = scanVideo.videoHeight;
      const sc = Math.max(c.width / vw, c.height / vh);
      cx.drawImage(scanVideo, (c.width - vw * sc) / 2, (c.height - vh * sc) / 2, vw * sc, vh * sc);
      els[i].style.backgroundImage = `url(${c.toDataURL('image/jpeg', 0.55)})`;
    } catch (e) {}
    showScan('Generando miniaturas…', (i + 1) / N);
  }
  hideScan();
  seekTo(scanVideo, 0);
}

/* ---------------- reproducción ---------------- */
function syncPlayUI() {
  const playing = isPlaying();
  $('btnPlay').textContent = playing ? '⏸' : '▶';
  $('btnPlayBig').hidden = playing || state.mode === 'image' || !hasContent() || state.exporting;
}
function play() {
  if (!hasContent()) return;
  initAudio(); resumeAudio();
  if (state.mode === 'video') {
    if (video.currentTime < state.inP - 0.05 || video.currentTime >= state.outP - 0.03)
      video.currentTime = state.inP;
    video.playbackRate = state.speed;
    video.play().catch(() => toast('No se pudo reproducir 😕', 'err'));
    return;
  }
  if (state.mode === 'ai') {
    if (state.t < state.inP - 0.05 || state.t >= state.outP - 0.03) state.t = state.inP;
    state.playing = true;
  }
  syncPlayUI();
}
function pause() {
  if (state.mode === 'video') video.pause();
  else { state.playing = false; syncPlayUI(); }
}
function togglePlay() { isPlaying() ? pause() : play(); }

video.addEventListener('play', syncPlayUI);
video.addEventListener('pause', syncPlayUI);
video.addEventListener('ended', () => {
  if (state.exporting) { finishExport(false); return; }
  video.currentTime = state.inP;
  syncPlayUI();
});

$('btnPlay').onclick = togglePlay;
$('btnPlayBig').onclick = togglePlay;
$('btnBack5').onclick = () => setT(clampToSel(curT() - 5));
$('btnFwd5').onclick = () => setT(clampToSel(curT() + 5));
$('btnResetTrim').onclick = () => { state.inP = 0; state.outP = state.duration; updateTimeUI(); toast('Recorte restablecido ↺'); };
$('btnSetIn').onclick = () => {
  state.inP = Math.min(curT(), state.outP - 0.2);
  updateTimeUI(); toast('Inicio marcado ▸|', 'ok');
};
$('btnSetOut').onclick = () => {
  state.outP = Math.max(curT(), state.inP + 0.2);
  updateTimeUI(); toast('Fin marcado |◂', 'ok');
};

/* ---------------- bucle principal ---------------- */
let lastTs = 0;
function loop(ts) {
  requestAnimationFrame(loop);
  const dt = lastTs ? Math.min(1, (ts - lastTs) / 1000) : 0;
  lastTs = ts;
  if (!hasContent()) return;

  if (state.mode === 'ai') {
    /* reloj virtual: avanza solo al reproducir o exportar */
    if (state.exporting) {
      /* durante la exportación usa tiempo real (no depende de los fps del navegador) */
      state.t = state.inP + ((performance.now() - state.expStart) / 1000) * state.speed;
      const span = state.outP - state.inP;
      setProgress(clamp((state.t - state.inP) / (span || 1), 0, 1));
      if (state.t >= state.outP - 0.001) { state.t = state.outP; finishExport(false); }
    } else if (state.playing) {
      state.t += dt * state.speed;
      if (state.t >= state.outP - 0.03) state.t = state.inP;
      else if (state.t < state.inP - 0.5) state.t = state.inP;
    }
  } else if (state.mode === 'video') {
    if (state.exporting) {
      const span = state.outP - state.inP;
      const p = clamp((video.currentTime - state.inP) / (span || 1), 0, 1);
      setProgress(p);
      if (video.currentTime >= state.outP - 0.04 || video.ended) finishExport(false);
    } else if (!video.paused) {
      if (video.currentTime >= state.outP - 0.03) video.currentTime = state.inP;
      else if (video.currentTime < state.inP - 0.5) video.currentTime = state.inP;
    }
  }

  drawFrame();
  updateTimeUI();
}
requestAnimationFrame(loop);

/* ---------------- filtros ---------------- */
const PRESETS = {
  normal:   { b: 100, c: 100, s: 100, h: 0,   bl: 0, sh: 0,  g: 0,  se: 0 },
  cine:     { b: 104, c: 120, s: 88,  h: -6,  bl: 0, sh: 18, g: 0,  se: 12 },
  vintage:  { b: 108, c: 92,  s: 82,  h: 8,   bl: 0, sh: 8,  g: 0,  se: 45 },
  noir:     { b: 104, c: 128, s: 0,   h: 0,   bl: 0, sh: 25, g: 100, se: 0 },
  frio:     { b: 102, c: 106, s: 100, h: 14,  bl: 0, sh: 12, g: 0,  se: 0 },
  calido:   { b: 106, c: 104, s: 118, h: -14, bl: 0, sh: 12, g: 0,  se: 22 },
  vibrante: { b: 102, c: 114, s: 165, h: 0,   bl: 0, sh: 20, g: 0,  se: 0 },
  suave:    { b: 106, c: 94,  s: 96,  h: 4,   bl: 1.4, sh: 0, g: 0, se: 6 }
};
const F_KEYS = [['b', 's-b', 'o-b'], ['c', 's-c', 'o-c'], ['s', 's-s', 'o-s'], ['h', 's-h', 'o-h'], ['bl', 's-bl', 'o-bl'], ['sh', 's-sh', 'o-sh'], ['g', 's-g', 'o-g'], ['se', 's-se', 'o-se']];
function syncFilterUI() {
  F_KEYS.forEach(([k, si, oi]) => {
    $(si).value = state.filter[k];
    $(oi).textContent = state.filter[k];
  });
}
F_KEYS.forEach(([k, si]) => {
  $(si).addEventListener('input', () => {
    state.filter[k] = parseFloat($(si).value);
    $(F_KEYS.find(f => f[0] === k)[2]).textContent = state.filter[k];
    state.preset = 'custom';
    document.querySelectorAll('.preset').forEach(p => p.classList.remove('active'));
  });
});
$('presets').addEventListener('click', e => {
  const b = e.target.closest('.preset');
  if (!b) return;
  const p = PRESETS[b.dataset.preset];
  state.filter = { ...p };
  state.preset = b.dataset.preset;
  document.querySelectorAll('.preset').forEach(x => x.classList.toggle('active', x === b));
  syncFilterUI();
});
$('btnResetFilter').onclick = () => {
  state.filter = { ...PRESETS.normal };
  state.preset = 'normal';
  document.querySelectorAll('.preset').forEach(x => x.classList.toggle('active', x.dataset.preset === 'normal'));
  syncFilterUI();
  toast('Filtros restablecidos ↺');
};

/* ---------------- textos ---------------- */
let textId = 1;
function renderTextList() {
  const box = $('textList');
  if (!state.texts.length) {
    box.innerHTML = '<div class="empty-mini">Sin textos todavía.</div>';
    return;
  }
  box.innerHTML = '';
  state.texts.forEach(t => {
    const row = document.createElement('div');
    row.className = 'text-item';
    row.innerHTML = `<span class="tx" style="color:${t.color}">"${t.text}"</span>
      <button class="mini-btn" data-edit="${t.id}">✏️</button>
      <button class="del" data-del="${t.id}" aria-label="Borrar">🗑</button>`;
    box.appendChild(row);
  });
}
$('textList').addEventListener('click', e => {
  const del = e.target.closest('[data-del]');
  if (del) {
    const id = +del.dataset.del;
    state.texts = state.texts.filter(t => t.id !== id);
    if (state.textSel === id) state.textSel = null;
    renderTextList(); return;
  }
  const ed = e.target.closest('[data-edit]');
  if (ed) {
    const t = state.texts.find(x => x.id === +ed.dataset.edit);
    if (!t) return;
    state.textEditing = t.id;
    $('txtInput').value = t.text;
    $('btnAddText').textContent = '✔ Guardar';
    state.textColor = t.color;
    state.textSize = Math.round(t.size * 100);
    $('s-ts').value = clamp(state.textSize, 2, 16);
    $('o-ts').textContent = $('s-ts').value;
    document.querySelectorAll('.color').forEach(c => c.classList.toggle('active', c.dataset.color === t.color));
    state.textSel = t.id;
    $('txtInput').focus();
  }
});
$('btnAddText').onclick = () => {
  const txt = $('txtInput').value.trim();
  if (!txt) { toast('Escribe un texto primero ✍️', 'err'); return; }
  if (state.textEditing) {
    const t = state.texts.find(x => x.id === state.textEditing);
    if (t) { t.text = txt; t.color = state.textColor; t.size = state.textSize / 100; }
    state.textEditing = null;
    $('btnAddText').textContent = '＋ Agregar texto';
    toast('Texto actualizado ✏️', 'ok');
  } else {
    const n = state.texts.length;
    state.texts.push({
      id: textId++, text: txt,
      x: 0.5, y: clamp(0.32 + (n % 3) * 0.17, 0.1, 0.9),
      size: state.textSize / 100, color: state.textColor, shadow: state.textShadow
    });
    state.textSel = textId - 1;
    toast('Texto agregado · arrástralo con el dedo 👆', 'ok');
  }
  $('txtInput').value = '';
  renderTextList();
};
$('txtInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('btnAddText').click(); });
$('txtColors').addEventListener('click', e => {
  const c = e.target.closest('.color');
  if (!c) return;
  state.textColor = c.dataset.color;
  document.querySelectorAll('.color').forEach(x => x.classList.toggle('active', x === c));
  if (state.textSel) {
    const t = state.texts.find(x => x.id === state.textSel);
    if (t) { t.color = state.textColor; renderTextList(); }
  }
});
$('s-ts').addEventListener('input', () => {
  state.textSize = +$('s-ts').value;
  $('o-ts').textContent = state.textSize;
  if (state.textSel) {
    const t = state.texts.find(x => x.id === state.textSel);
    if (t) t.size = state.textSize / 100;
  }
});
$('btnTextShadow').onclick = () => {
  state.textShadow = !state.textShadow;
  $('btnTextShadow').classList.toggle('active', state.textShadow);
  if (state.textSel) {
    const t = state.texts.find(x => x.id === state.textSel);
    if (t) t.shadow = state.textShadow;
  }
};

/* arrastrar textos con el dedo / mouse */
let dragText = null;
canvas.addEventListener('pointerdown', e => {
  if (!state.texts.length || state.exporting) return;
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  const cw = canvas.width, ch = canvas.height;
  for (let i = state.texts.length - 1; i >= 0; i--) {
    const t = state.texts[i];
    const fs = t.size * ch;
    const m = textMetrics(ctx, t, fs);
    const tx = t.x * cw, ty = t.y * ch;
    if (x * cw > tx - m.w / 2 - fs * 0.5 && x * cw < tx + m.w / 2 + fs * 0.5 &&
        y * ch > ty - m.h / 2 - fs * 0.4 && y * ch < ty + m.h / 2 + fs * 0.4) {
      dragText = t;
      state.textSel = t.id;
      canvas.setPointerCapture(e.pointerId);
      e.preventDefault();
      return;
    }
  }
  state.textSel = null;
});
canvas.addEventListener('pointermove', e => {
  if (!dragText) return;
  const r = canvas.getBoundingClientRect();
  dragText.x = clamp((e.clientX - r.left) / r.width, 0.04, 0.96);
  dragText.y = clamp((e.clientY - r.top) / r.height, 0.04, 0.96);
  e.preventDefault();
});
const endDragText = () => dragText = null;
canvas.addEventListener('pointerup', endDragText);
canvas.addEventListener('pointercancel', endDragText);

/* ---------------- ajustes ---------------- */
function syncAspectUI() {
  document.querySelectorAll('#aspectChips .chip').forEach(x =>
    x.classList.toggle('active', x.dataset.asp === state.aspect));
}
$('aspectChips').addEventListener('click', e => {
  const c = e.target.closest('.chip');
  if (!c) return;
  state.aspect = c.dataset.asp;
  syncAspectUI();
  if (hasContent()) { sizeCanvas(); updateBadge(); }
  toast('Formato: ' + c.textContent.trim());
});
$('speedChips').addEventListener('click', e => {
  const c = e.target.closest('.chip');
  if (!c) return;
  state.speed = parseFloat(c.dataset.speed);
  document.querySelectorAll('#speedChips .chip').forEach(x => x.classList.toggle('active', x === c));
  video.playbackRate = state.speed;
  toast('Velocidad ' + c.textContent);
});
$('qualityChips').addEventListener('click', e => {
  const c = e.target.closest('.chip');
  if (!c) return;
  state.quality = +c.dataset.q;
  document.querySelectorAll('#qualityChips .chip').forEach(x => x.classList.toggle('active', x === c));
});
$('btnRotate').onclick = () => {
  state.rot = (state.rot + 90) % 360;
  if (hasContent()) { sizeCanvas(); updateBadge(); }
};
$('btnFlipX').onclick = () => { state.flipX = !state.flipX; };
$('btnFlipY').onclick = () => { state.flipY = !state.flipY; };

/* ---------------- audio ---------------- */
$('s-vv').addEventListener('input', () => {
  state.videoVol = +$('s-vv').value / 100;
  $('o-vv').textContent = $('s-vv').value;
  if (vGain) vGain.gain.value = state.videoVol;
});
$('btnPickMusic').onclick = () => $('musicInput').click();
$('musicInput').addEventListener('change', e => {
  const f = e.target.files[0];
  if (!f) return;
  initAudio();
  if (state.music.url) URL.revokeObjectURL(state.music.url);
  state.music.url = URL.createObjectURL(f);
  state.music.name = f.name;
  if (!musicEl) {
    musicEl = new Audio();
    musicEl.loop = true;
    musicEl.preload = 'auto';
  }
  musicEl.src = state.music.url;
  connectMusic();
  $('musicName').hidden = false;
  $('musicName').textContent = '🎵 ' + f.name;
  $('musicVolWrap').hidden = false;
  $('btnClearMusic').hidden = false;
  resumeAudio();
  toast('Música agregada 🎵', 'ok');
});
$('s-mv').addEventListener('input', () => {
  state.music.vol = +$('s-mv').value / 100;
  $('o-mv').textContent = $('s-mv').value;
  if (mGain) mGain.gain.value = state.music.vol;
});
$('btnClearMusic').onclick = () => {
  if (musicEl) { musicEl.pause(); musicEl.removeAttribute('src'); musicEl.load(); }
  if (state.music.url) URL.revokeObjectURL(state.music.url);
  state.music = { url: null, name: '', vol: state.music.vol };
  $('musicName').hidden = true;
  $('musicVolWrap').hidden = true;
  $('btnClearMusic').hidden = true;
  $('musicInput').value = '';
  toast('Música quitada 🗑');
};

/* ---------------- pestañas de herramientas ---------------- */
document.querySelector('.tool-tabs').addEventListener('click', e => {
  const b = e.target.closest('.tool-tab');
  if (!b) return;
  document.querySelectorAll('.tool-tab').forEach(x => x.classList.toggle('active', x === b));
  document.querySelectorAll('.pane').forEach(p => p.classList.toggle('active', p.id === 'pane-' + b.dataset.pane));
});

/* ============================================================
   FUNCIONES DE IA (análisis en el dispositivo)
   ============================================================ */

/* ✨ Auto-mejora: analiza luminancia y contraste de varios fotogramas */
async function aiEnhance() {
  if (!state.file) return;
  const c = document.createElement('canvas');
  c.width = 96; c.height = 96;
  const cx = c.getContext('2d', { willReadFrequently: true });
  const from = state.inP, to = state.outP;
  let sum = 0, sum2 = 0, n = 0;
  const N = 6;
  for (let i = 0; i < N; i++) {
    const t = from + ((to - from) * (i + 0.5)) / N;
    await seekTo(scanVideo, clamp(t, 0, Math.max(0, state.duration - 0.05)));
    cx.drawImage(scanVideo, 0, 0, 96, 96);
    const d = cx.getImageData(0, 0, 96, 96).data;
    for (let j = 0; j < d.length; j += 16) {
      const l = (0.2126 * d[j] + 0.7152 * d[j + 1] + 0.0722 * d[j + 2]) / 255;
      sum += l; sum2 += l * l; n++;
    }
  }
  const mean = sum / n;
  const std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
  const b = Math.round(clamp(100 + (0.55 - mean) * 110, 70, 155));
  const ct = Math.round(clamp(100 + (0.24 - std) * 230, 88, 165));
  const s = Math.round(clamp(state.filter.s + 12, 100, 140));
  state.filter.b = b; state.filter.c = ct; state.filter.s = s;
  state.preset = 'custom';
  document.querySelectorAll('.preset').forEach(p => p.classList.remove('active'));
  syncFilterUI();
  seekTo(scanVideo, 0);
  toast(`✨ Brillo ${b > 100 ? '+' : ''}${b - 100}% · contraste ${ct > 100 ? '+' : ''}${ct - 100}%`, 'ok');
}

/* ✂️ Quitar silencios: recorta el inicio y el fin sin sonido */
async function aiSilence() {
  if (!state.file) return;
  if (!audioBufCache) {
    showScan('Leyendo el audio…', 0.35);
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      const tmp = new AC();
      audioBufCache = await tmp.decodeAudioData(await state.file.arrayBuffer());
      tmp.close();
    } catch (e) {
      hideScan();
      toast('No se pudo analizar el audio de este video 😕', 'err');
      return;
    }
    hideScan();
  }
  const buf = audioBufCache;
  const ch = buf.getChannelData(0);
  const sr = buf.sampleRate;
  const win = Math.floor(sr * 0.05);
  const rms = [];
  let peak = 0;
  for (let i = 0; i < ch.length; i += win) {
    let s = 0, n = 0;
    for (let j = i; j < Math.min(i + win, ch.length); j += 4) { s += ch[j] * ch[j]; n++; }
    const r = Math.sqrt(s / Math.max(1, n));
    rms.push(r); if (r > peak) peak = r;
  }
  const th = Math.max(0.012, peak * 0.07);
  let a = rms.findIndex(r => r > th);
  let b = rms.length - 1;
  while (b > 0 && rms[b] <= th) b--;
  if (a < 0) a = 0;
  const newIn = clamp(a * 0.05, 0, state.duration);
  const newOut = clamp((b + 1) * 0.05, 0, state.duration);
  if (newOut - newIn < 0.5 || (newIn === 0 && Math.abs(newOut - state.duration) < 0.2)) {
    toast('No hay silencios al inicio ni al fin 👌');
    return;
  }
  state.inP = newIn; state.outP = newOut;
  video.currentTime = newIn;
  updateTimeUI();
  toast(`✂️ Recortado: ${fmt(newIn)} → ${fmt(newOut)} (fuera ${fmt(state.duration - (newOut - newIn))} de silencio)`, 'ok');
}

/* 🎬 Detectar escenas: compara fotogramas y marca los cambios bruscos */
async function aiScenes() {
  if (!state.duration) return;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const cx = c.getContext('2d', { willReadFrequently: true });
  const step = Math.max(0.3, state.duration / 60);
  const times = [];
  for (let t = 0; t < state.duration; t += step) times.push(t);
  let prev = null;
  const marks = [];
  for (let i = 0; i < times.length; i++) {
    await seekTo(scanVideo, clamp(times[i], 0, Math.max(0, state.duration - 0.05)));
    cx.drawImage(scanVideo, 0, 0, 64, 64);
    const d = cx.getImageData(0, 0, 64, 64).data;
    const g = new Float32Array(64 * 64);
    for (let p = 0, k = 0; p < d.length; p += 4, k++)
      g[k] = (0.2126 * d[p] + 0.7152 * d[p + 1] + 0.0722 * d[p + 2]) / 255;
    if (prev) {
      let diff = 0;
      for (let k = 0; k < g.length; k++) diff += Math.abs(g[k] - prev[k]);
      diff /= g.length;
      const t = times[i];
      if (diff > 0.13 && (!marks.length || t - marks[marks.length - 1] > 1)) marks.push(t);
    }
    prev = g;
    showScan(`Detectando escenas… ${i + 1}/${times.length}`, (i + 1) / times.length);
  }
  state.scenes = marks.slice(0, 40);
  renderMarkers();
  hideScan();
  seekTo(scanVideo, 0);
  if (state.scenes.length) toast(`🎬 ${state.scenes.length} cambios de escena detectados`, 'ok');
  else toast('No se detectaron cambios bruscos 🤷');
}

/* 💎 Calidad: sube nitidez, contraste y la resolución de exportación un nivel */
function setQuality(q) {
  state.quality = q;
  document.querySelectorAll('#qualityChips .chip').forEach(x =>
    x.classList.toggle('active', +x.dataset.q === q));
}
async function aiQualityCore(cap = 2160) {
  const f = state.filter;
  f.sh = clamp(f.sh + 45, 0, 90);          // nitidez real (filtro SVG)
  f.c = clamp(f.c + 5, 88, 165);           // un poco más de definición
  f.s = clamp(f.s + 6, 100, 160);
  state.preset = 'custom';
  document.querySelectorAll('.preset').forEach(p => p.classList.remove('active'));
  syncFilterUI();
  try { ctx.imageSmoothingQuality = 'high'; } catch (e) {}
  const src = Math.max(video.videoWidth || 0, video.videoHeight || 0);
  const auto = src <= 960 ? 1080 : src <= 1440 ? 1440 : 2160;
  const q = state.quality > cap ? state.quality : Math.min(cap, Math.max(auto, state.quality));
  setQuality(q);
  return q;
}
async function aiQuality() {
  if (!state.file) return;
  await aiEnhance();
  const q = await aiQualityCore(2160);
  toast(`💎 Nitidez +45 · contraste+ · exporta en ${q === 2160 ? '4K' : q + 'p'}`, 'ok');
}

/* 🪄 Modo mágico: mejora + calidad + escenas + recorte de silencios */
async function aiMagic() {
  await aiEnhance();
  await aiQualityCore(1440);
  await aiScenes();
  await aiSilence();
  toast('🪄 Listo: tu video está optimizado en calidad máxima', 'ok');
}

/* ---------------- IA para IMÁGENES ---------------- */
function analyzeBitmap(src, sw, sh) {
  const c = document.createElement('canvas');
  c.width = 96; c.height = 96;
  const cx = c.getContext('2d', { willReadFrequently: true });
  const k = Math.max(96 / sw, 96 / sh);
  cx.drawImage(src, (96 - sw * k) / 2, (96 - sh * k) / 2, sw * k, sh * k);
  const d = cx.getImageData(0, 0, 96, 96).data;
  let sum = 0, sum2 = 0, n = 0;
  for (let j = 0; j < d.length; j += 16) {
    const l = (0.2126 * d[j] + 0.7152 * d[j + 1] + 0.0722 * d[j + 2]) / 255;
    sum += l; sum2 += l * l; n++;
  }
  const mean = sum / n;
  return { mean, std: Math.sqrt(Math.max(0, sum2 / n - mean * mean)) };
}
function imgEnhance() {
  if (!state.img) return;
  const { mean, std } = analyzeBitmap(editImage, editImage.naturalWidth, editImage.naturalHeight);
  const b = Math.round(clamp(100 + (0.55 - mean) * 110, 70, 155));
  const ct = Math.round(clamp(100 + (0.24 - std) * 230, 88, 165));
  const s = Math.round(clamp(state.filter.s + 12, 100, 150));
  state.filter.b = b; state.filter.c = ct; state.filter.s = s;
  state.preset = 'custom';
  document.querySelectorAll('.preset').forEach(p => p.classList.remove('active'));
  syncFilterUI();
  toast(`✨ Brillo ${b > 100 ? '+' : ''}${b - 100}% · contraste ${ct > 100 ? '+' : ''}${ct - 100}%`, 'ok');
}
function imgQuality() {
  if (!state.img) return;
  state.filter.sh = clamp(state.filter.sh + 50, 0, 90);
  state.imgScale = Math.min(4, state.imgScale * 2);
  state.preset = 'custom';
  document.querySelectorAll('.preset').forEach(p => p.classList.remove('active'));
  syncFilterUI();
  toast(`💎 Nitidez +50 · se guardará al ${state.imgScale}× de tamaño`, 'ok');
}

const AI = { enhance: aiEnhance, quality: aiQuality, scenes: aiScenes, silence: aiSilence, magic: aiMagic };
$('aiRow').addEventListener('click', async e => {
  const b = e.target.closest('.ai-btn');
  if (!b || b.classList.contains('busy')) return;
  const fn = AI[b.dataset.ai];
  if (!fn) return;
  b.classList.add('busy');
  showScan('Analizando tu video…', 0);
  try {
    await withScan(fn);
    b.classList.add('done');
    setTimeout(() => b.classList.remove('done'), 1600);
  } catch (err) {
    console.error(err);
    toast('El análisis falló 😕', 'err');
  } finally {
    b.classList.remove('busy');
    hideScan();
  }
});

/* fila de acciones de IMAGEN */
$('imgRow').addEventListener('click', async e => {
  const b = e.target.closest('.ai-btn');
  if (!b || b.classList.contains('busy')) return;
  const act = b.dataset.img;
  if (act === 'save') { openExport(); return; }
  b.classList.add('busy');
  showScan('Analizando tu imagen…', 0.4);
  try {
    await withScan(async () => { act === 'quality' ? imgQuality() : imgEnhance(); });
    b.classList.add('done');
    setTimeout(() => b.classList.remove('done'), 1600);
  } catch (err) {
    console.error(err);
    toast('El análisis falló 😕', 'err');
  } finally {
    b.classList.remove('busy');
    hideScan();
  }
});

/* fila de acciones del video creado con IA */
$('aiCreateRow').addEventListener('click', async e => {
  const b = e.target.closest('.ai-btn');
  if (!b || b.classList.contains('busy')) return;
  const act = b.dataset.aic;
  if (act === 'dur') {
    const opts = [2, 3, 4, 6];
    state.frameDur = opts[(opts.indexOf(state.frameDur) + 1) % opts.length] || 3;
    state.duration = state.frames.length * state.frameDur;
    state.inP = 0; state.outP = state.duration;
    state.t = clamp(state.t, 0, state.duration);
    $('aicDurLabel').textContent = state.frameDur + 's por escena';
    updateTimeUI();
    toast('⏱ ' + state.frameDur + ' segundos por escena');
    return;
  }
  if (act === 'new') { resetToHome(); return; }
  b.classList.add('busy');
  try {
    if (act === 'add') await aiAddScenes();
    else if (act === 'remix') await aiRemixScenes();
    b.classList.add('done');
    setTimeout(() => b.classList.remove('done'), 1600);
  } catch (err) {
    console.error(err);
    toast('La IA no respondió 😕', 'err');
  } finally {
    b.classList.remove('busy');
  }
});

/* ============================================================
   EXPORTACIÓN (canvas + MediaRecorder en tiempo real)
   ============================================================ */
function pickMime() {
  if (!window.MediaRecorder) return null;
  const list = ['video/mp4;codecs=h264,aac', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
  return list.find(m => { try { return MediaRecorder.isTypeSupported(m); } catch (e) { return false; } });
}
function setExpState(s) {
  $('expSetup').hidden = s !== 'setup';
  $('expRunning').hidden = s !== 'running';
  $('expDone').hidden = s !== 'done';
  $('expError').hidden = s !== 'error';
  $('btnExpStart').hidden = s !== 'setup';
  $('btnExpCancel').hidden = s === 'done' || s === 'error';
  $('btnExpDownload').hidden = s !== 'done';
  $('btnExpShare').hidden = s !== 'done';
  $('btnExpAgain').hidden = s !== 'done';
  $('btnCloseExport').disabled = s === 'running';
  const isImg = state.mode === 'image';
  $('expTitle').textContent =
    s === 'done' ? (isImg ? '🎉 Imagen guardada' : '🎉 Video exportado')
    : s === 'running' ? (isImg ? '🖼 Generando imagen…' : '🎬 Exportando…')
    : isImg ? '⬇ Guardar imagen' : '⬇ Exportar video';
}
function setProgress(p) {
  const pct = Math.round(p * 100);
  $('expPct').textContent = pct + '%';
  $('expBar').style.width = pct + '%';
  document.querySelector('.progress-ring').style.setProperty('--p', pct);
}
let rec = null, chunks = [], exportBlobUrl = null, finishing = false;
function openExport() {
  if (!hasContent()) return;
  const tips = $('expTips');
  if (state.mode === 'image') {
    const [aw, ah] = aspectWH();
    const [sw, sh] = srcSize();
    const long = clamp(Math.round(Math.max(sw, sh) * state.imgScale), 640, 4096);
    const [w, h] = dimsFromAspect(aw, ah, long);
    $('expSummary').innerHTML = `
      <div class="s"><b>${w}×${h}</b><span>resolución</span></div>
      <div class="s"><b>${state.imgScale}×</b><span>tamaño</span></div>
      <div class="s"><b>${state.aspect === 'original' ? 'Original' : state.aspect}</b><span>formato</span></div>
      <div class="s"><b>PNG</b><span>archivo</span></div>
      <div class="s"><b>${state.filter.sh || 0}</b><span>nitidez</span></div>
      <div class="s"><b>${state.texts.length}</b><span>textos</span></div>`;
    tips.innerHTML = `<li>Filtros, nitidez y textos aplicados</li>
      <li>Formato y rotación elegidos</li>
      <li>Se guarda en alta calidad (PNG sin pérdida)</li>`;
  } else {
    const span = state.outP - state.inP;
    if (span < 0.3) { toast('La selección es muy corta ⏱', 'err'); return; }
    const ext = (pickMime() || '').includes('mp4') ? 'MP4' : 'WebM';
    $('expSummary').innerHTML = `
      <div class="s"><b>${fmt(span)}</b><span>duración</span></div>
      <div class="s"><b>${state.quality === 2160 ? '4K' : state.quality + 'p'}</b><span>calidad</span></div>
      <div class="s"><b>${state.aspect === 'original' ? 'Original' : state.aspect}</b><span>formato</span></div>
      <div class="s"><b>${state.speed}×</b><span>velocidad</span></div>
      <div class="s"><b>${ext}</b><span>archivo</span></div>
      <div class="s"><b>${state.texts.length}</b><span>textos</span></div>`;
    tips.innerHTML = `<li>El tramo seleccionado de la línea de tiempo</li>
      <li>Filtros, nitidez, textos, formato, velocidad y orientación</li>
      <li>Sonido original + música de fondo (si agregaste)</li>`;
  }
  setExpState('setup');
  $('exportModal').classList.remove('hidden');
}
$('btnExport').onclick = openExport;

async function startExport() {
  if (state.mode === 'image') return startExportImage();
  const mime = pickMime();
  if (!mime || !canvas.captureStream) {
    $('expErrorMsg').textContent = 'Tu navegador no permite exportar video. Usa Chrome o Edge (Android/PC).';
    setExpState('error'); return;
  }
  initAudio(); resumeAudio();
  pause();
  finishing = false;
  state.exportCancel = false;
  state.exportPending = true;
  $('expResult').hidden = false;
  $('expResultImg').hidden = true;

  sizeCanvas(state.quality);
  const cs = canvas.captureStream(30);
  const tracks = [cs.getVideoTracks()[0]];
  if (streamDest) tracks.push(...streamDest.stream.getAudioTracks());

  chunks = [];
  try {
    rec = new MediaRecorder(new MediaStream(tracks), {
      mimeType: mime,
      videoBitsPerSecond: { 720: 5000000, 1080: 9000000, 1440: 16000000, 2160: 32000000 }[state.quality] || 9000000
    });
  } catch (e) {
    state.exportPending = false;
    sizeCanvas();
    $('expErrorMsg').textContent = 'No se pudo iniciar la grabación en este navegador.';
    setExpState('error'); return;
  }
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const blobPromise = new Promise(res => { rec._resolve = res; });

  setExpState('running');
  setProgress(0);
  $('expStatus').textContent = state.mode === 'ai'
    ? 'Grabando tu video con IA… no cierres esta ventana ⏳'
    : 'Grabando… no cierres esta ventana ⏳';

  if (state.mode === 'video') {
    video.playbackRate = state.speed;
    await seekTo(video, state.inP);
  } else {
    state.t = state.inP;
    state.expStart = performance.now();   /* reloj en tiempo real para la exportación */
  }
  if (state.exportCancel) {
    state.exportPending = false;
    sizeCanvas();
    setExpState('setup');
    return;
  }
  if (musicEl && state.music.url) {
    try { musicEl.currentTime = 0; await musicEl.play(); } catch (e) {}
  }

  state.exporting = true;
  rec.start(250);
  drawFrame();
  if (state.mode === 'video') {
    try { await video.play(); } catch (e) {}
  } else {
    state.playing = true;      /* el reloj virtual avanza en el bucle */
  }

  const blob = await blobPromise;
  state.exportPending = false;
  if (state.exportCancel || !blob || !blob.size) return; // el modal ya volvió a 'setup'

  const url = URL.createObjectURL(blob);
  if (exportBlobUrl) URL.revokeObjectURL(exportBlobUrl);
  exportBlobUrl = url;
  state.exportMime = blob.type || mime;
  $('expResult').src = url;
  const mb = (blob.size / 1048576).toFixed(1);
  const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
  $('expMeta').textContent = `${mb} MB · ${fmt((state.outP - state.inP) / state.speed)} · ${ext.toUpperCase()} · ${state.quality === 2160 ? '4K' : state.quality + 'p'}`;
  $('btnExpDownload').dataset.ext = ext;
  setExpState('done');
  toast('🎉 Video exportado', 'ok');
}

/* ---- guardar IMAGEN a máxima calidad ---- */
async function startExportImage() {
  finishing = false;
  state.exportPending = true;
  state.exportCancel = false;
  setExpState('running');
  setProgress(0.3);
  await new Promise(r => setTimeout(r, 80));
  try {
    const [aw, ah] = aspectWH();
    const [sw, sh] = srcSize();
    const long = clamp(Math.round(Math.max(sw, sh) * state.imgScale), 640, 4096);
    const [w, h] = dimsFromAspect(aw, ah, long);
    const off = document.createElement('canvas');
    off.width = w; off.height = h;
    const og = off.getContext('2d');
    try { og.imageSmoothingEnabled = true; og.imageSmoothingQuality = 'high'; } catch (e) {}
    drawScene(og, w, h);
    setProgress(0.85);
    const blob = await new Promise(res => off.toBlob(res, 'image/png'));
    state.exportPending = false;
    if (state.exportCancel) { setExpState('setup'); return; }
    if (!blob) throw new Error('no se pudo crear el blob');
    if (exportBlobUrl) URL.revokeObjectURL(exportBlobUrl);
    exportBlobUrl = URL.createObjectURL(blob);
    state.exportMime = 'image/png';
    $('expResult').hidden = true;
    $('expResultImg').hidden = false;
    $('expResultImg').src = exportBlobUrl;
    const mb = (blob.size / 1048576).toFixed(1);
    $('expMeta').textContent = `${w}×${h} px · ${mb} MB · PNG sin pérdida`;
    $('btnExpDownload').dataset.ext = 'png';
    setProgress(1);
    setExpState('done');
    toast('🎉 Imagen guardada', 'ok');
  } catch (e) {
    console.error(e);
    $('expErrorMsg').textContent = 'No se pudo generar la imagen 😕';
    setExpState('error');
  }
}

async function finishExport(cancel) {
  if (finishing) return;
  finishing = true;
  if (cancel) state.exportCancel = true;
  state.exporting = false;
  if (state.mode === 'video') video.pause();
  else state.playing = false;
  if (musicEl) musicEl.pause();
  try { if (rec && rec.state !== 'inactive') rec.stop(); } catch (e) {}
  if (rec && rec._resolve) {
    const blob = new Blob(chunks, { type: (rec.mimeType || 'video/webm').split(';')[0] });
    rec._resolve(blob);
  }
  if (!cancel) setProgress(1);
  sizeCanvas();
  syncPlayUI();
}

$('btnExpStart').onclick = startExport;
$('btnExpCancel').onclick = () => {
  if (state.exporting) {
    finishExport(true);
    toast('Exportación cancelada ✋');
    setTimeout(() => setExpState('setup'), 300);
  } else if (state.exportPending) {
    state.exportCancel = true;
    toast('Cancelando… ✋');
  } else {
    $('exportModal').classList.add('hidden');
  }
};
$('btnCloseExport').onclick = () => {
  if (state.exporting) return;
  $('exportModal').classList.add('hidden');
};
$('btnExpAgain').onclick = () => $('exportModal').classList.add('hidden');
$('btnExpDownload').onclick = () => {
  if (!exportBlobUrl) return;
  const a = document.createElement('a');
  a.href = exportBlobUrl;
  a.download = `novacut-${new Date().toISOString().slice(0, 10)}.${$('btnExpDownload').dataset.ext || 'webm'}`;
  document.body.appendChild(a); a.click(); a.remove();
  toast('⬇ Guardando video…', 'ok');
};
$('btnExpShare').onclick = async () => {
  if (!exportBlobUrl) return;
  const ext = $('btnExpDownload').dataset.ext || 'webm';
  const mime = state.exportMime || `video/${ext}`;
  try {
    const file = new File([await (await fetch(exportBlobUrl)).blob()], `novacut.${ext}`, { type: mime });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Hecho con NovaCut' });
    } else {
      toast('Tu navegador no comparte archivos; usa ⬇ Descargar', 'err');
    }
  } catch (e) {}
};

/* ============================================================
   MODOS · vídeo / imagen / creado con IA
   ============================================================ */
function applyModeUI() {
  const m = state.mode;
  const has = hasContent();
  const isVideo = m === 'video', isImage = m === 'image', isAi = m === 'ai';

  $('stageEmpty').hidden = has;
  canvas.hidden = !has;
  $('stageBadge').hidden = !has;
  $('btnChange').hidden = !has;
  $('btnExport').hidden = !has;
  $('btnExport').textContent = isImage ? '⬇ Guardar' : '⬇ Exportar';
  $('tools').hidden = !has;

  $('timelineCard').hidden = !has || isImage;
  $('timeline').classList.toggle('notrim', !isVideo);
  $('transport').hidden = !isVideo;
  $('aiRow').hidden = !has || !isVideo;
  $('imgRow').hidden = !has || !isImage;
  $('aiCreateRow').hidden = !has || !isAi;

  /* pestañas y grupos según el modo */
  $('tabAudio').hidden = isImage;
  $('videoVolGroup').hidden = isAi;
  $('lblSpeed').hidden = isImage; $('speedChips').hidden = isImage;
  $('lblQuality').hidden = isImage; $('qualityChips').hidden = isImage; $('tipQuality').hidden = isImage;

  const activeTab = document.querySelector('.tool-tab.active');
  if (activeTab && activeTab.hidden) {
    document.querySelectorAll('.tool-tab').forEach(x => x.classList.toggle('active', x.dataset.pane === 'filters'));
    document.querySelectorAll('.pane').forEach(p => p.classList.toggle('active', p.id === 'pane-filters'));
  }
  syncPlayUI();
}

function resetToHome() {
  pause();
  try { video.pause(); } catch (e) {}
  if (state.url) { URL.revokeObjectURL(state.url); state.url = null; }
  if (state.imgUrl) { URL.revokeObjectURL(state.imgUrl); state.imgUrl = null; }
  state.file = null; state.img = null; state.frames = [];
  state.duration = 0; state.t = 0; state.playing = false;
  state.inP = 0; state.outP = 0;
  state.texts = []; state.textSel = null; state.textEditing = null;
  state.scenes = []; state.rot = 0; state.flipX = false; state.flipY = false;
  state.aspect = 'original'; syncAspectUI();
  state.imgScale = 1;
  state.mode = 'video';
  audioBufCache = null;
  try { editImage.removeAttribute('src'); } catch (e) {}
  $('thumbs').innerHTML = '';
  renderTextList();
  applyModeUI();
  updateTimeUI();
  toast('Empezamos de nuevo 🏠');
}

async function loadImage(file) {
  if (!file) return;
  if (!file.type.startsWith('image/')) { toast('Ese archivo no es una imagen 🤔', 'err'); return; }
  pause();
  if (state.url) { URL.revokeObjectURL(state.url); state.url = null; }
  if (state.imgUrl) URL.revokeObjectURL(state.imgUrl);
  state.file = null; state.frames = [];
  state.img = file;
  state.imgUrl = URL.createObjectURL(file);
  showScan('Abriendo imagen…', 0.4);
  const ok = await new Promise(res => {
    let settled = false;
    const done = v => { if (settled) return; settled = true; res(v); };
    editImage.onload = () => done(true);
    editImage.onerror = () => done(false);
    editImage.src = state.imgUrl;
    if (editImage.complete && editImage.naturalWidth) done(true);
    setTimeout(() => done(editImage.complete && editImage.naturalWidth > 0), 9000);
  });
  hideScan();
  if (!ok) { toast('No se pudo abrir la imagen 😕', 'err'); return; }

  state.mode = 'image';
  state.duration = 0; state.inP = 0; state.outP = 0; state.t = 0;
  state.texts = []; state.textSel = null; state.textEditing = null;
  state.scenes = []; state.rot = 0; state.flipX = false; state.flipY = false;
  state.imgScale = 1;
  applyModeUI();
  sizeCanvas();
  updateBadge();
  updateTimeUI();
  renderTextList();
  toast('Imagen lista ✅ · usa 💎 para mejorar su calidad', 'ok');
}

/* ============================================================
   CREAR VIDEO CON IA · texto → escenas → video animado
   ============================================================ */
const aiState = { style: '', aspect: '9:16', count: 6, imgs: [], busy: false };

function aiDims() {
  const m = { '9:16': [768, 1344], '16:9': [1344, 768], '1:1': [1024, 1024] };
  return m[aiState.aspect] || m['9:16'];
}
function buildAiPrompt() {
  let p = ($('aiPrompt').value || '').trim();
  if (!p) p = 'un paisaje fantástico con luz dorada y nubes';
  if (aiState.style) p += ', ' + aiState.style;
  return p;
}
async function fetchBitmap(url, timeoutMs = 60000) {
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) {
      let body = '';
      try { body = await r.text(); } catch (e) {}
      const m = /retry after (\d+)/i.exec(body);
      const err = new Error(
        (r.status === 402 ? 'límite gratuito alcanzado' : 'HTTP ' + r.status) +
        (m ? ` (espera ${m[1]}s)` : ''));
      err.status = r.status;
      err.retryAfter = parseInt(r.headers.get('retry-after') || '0', 10) || (m ? +m[1] : 0);
      throw err;
    }
    const blob = await r.blob();
    if (!blob.size) throw new Error('respuesta vacía');
    return blobToBitmap(blob);
  } finally { clearTimeout(to); }
}
async function blobToBitmap(blob) {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(blob); } catch (e) { /* seguimos con <img> */ }
  }
  const u = URL.createObjectURL(blob);
  try {
    return await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('imagen inválida'));
      i.src = u;
    });
  } finally { URL.revokeObjectURL(u); }
}
function b64ToBlob(b64) {
  const m = /^data:([^;,]+)?;base64,(.*)$/.exec(b64) || [null, 'image/webp', b64];
  const bin = atob(m[2]);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: m[1] || 'image/webp' });
}
/* dos espejos del mismo servicio gratuito (si uno está saturado sirve el otro) */
const POLL_HOSTS = ['https://image.pollinations.ai/prompt/', 'https://gen.pollinations.ai/image/'];
function pollinationsUrl(prompt, w, h, model, host) {
  const seed = Math.floor(Math.random() * 1e6);
  /* el segundo espejo usa sus propios modelos: no acepta parámetro model */
  const mm = (model && !host) ? `&model=${model}` : '';
  return (host || POLL_HOSTS[0]) + encodeURIComponent(prompt) +
         `?width=${w}&height=${h}&seed=${seed}&nologo=true${mm}`;
}
/* respaldo: Stable Horde (gratuito, sin clave, cola pública) */
async function hordeScene(prompt, w, h, onWait) {
  /* sin cuenta, la cola anónima acepta hasta 576px */
  const rnd = v => clamp(Math.round(v / 64) * 64, 256, 576);
  const body = {
    prompt,
    params: { width: rnd(w), height: rnd(h), steps: 20, sampler_name: 'k_euler', n: 1 },
    nsfw: false,
    models: ['Any']
  };
  const r = await fetch('https://stablehorde.net/api/v2/generate/async', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'apikey': '0000000000', 'Client-Agent': 'NovaCut:1.0' },
    body: JSON.stringify(body)
  });
  if (!r.ok) throw new Error('Horde HTTP ' + r.status);
  const sub = await r.json();
  /* si no hay ningún trabajador disponible, la petición nunca terminará */
  const warn = (sub.warnings || []).some(w => w.code === 'NoAvailableWorker');
  if (warn || /No available workers/i.test(sub.message || '')) {
    throw new Error('sin trabajadores disponibles en la cola');
  }
  const { id } = sub;
  const t0 = Date.now();
  while (Date.now() - t0 < 90000) {
    await sleep(4000);
    const secs = Math.round((Date.now() - t0) / 1000);
    if (onWait) onWait(secs);
    const c = await (await fetch('https://stablehorde.net/api/v2/generate/check/' + id)).json();
    if (c.done) {
      const sj = await (await fetch('https://stablehorde.net/api/v2/generate/status/' + id)).json();
      const g = sj.generations && sj.generations[0];
      if (!g) throw new Error('sin resultado en la cola');
      if (g.img) return await blobToBitmap(b64ToBlob(g.img));
      if (g.url) return await fetchBitmap(g.url, 45000);
      throw new Error('resultado vacío');
    }
  }
  throw new Error('la cola tardó demasiado');
}
/* una escena: el plan gratuito permite ~1 imagen cada 45 s, así que
   esperamos el tiempo que pide el servicio e intentamos varios modelos */
const POLL_MODELS = ['flux', 'turbo', 'flux', 'turbo'];
let lastPollAt = 0;
async function genScene(prompt, w, h, onWait) {
  let lastErr = null;
  /* 6 intentos = 2 espejos × 2 modelos × espera legal entre llamadas */
  for (let attempt = 0; attempt < 6; attempt++) {
    /* respeta el límite: 1 imagen cada 45 s por red */
    let wait = 0;
    if (attempt === 0) wait = (lastPollAt ? lastPollAt + 46000 - Date.now() : 0);
    else wait = lastErr && lastErr.retryAfter ? clamp(lastErr.retryAfter * 1000 + 2000, 10000, 70000) : 46000;
    if (wait > 1200) {
      if (onWait) onWait(Math.ceil(wait / 1000));
      await sleep(wait);
    }
    try {
      const bmp = await fetchBitmap(
        pollinationsUrl(prompt, w, h,
          POLL_MODELS[attempt % POLL_MODELS.length],
          POLL_HOSTS[attempt % POLL_HOSTS.length]), 45000);
      lastPollAt = Date.now();
      return bmp;
    } catch (e) {
      lastErr = e;
      if (e.status && ![402, 429, 500, 502, 503, 504].includes(e.status)) break;
    }
  }
  /* último recurso: la cola gratuita de Stable Horde */
  try {
    return await hordeScene(prompt, w, h, onWait);
  } catch (e2) {
    throw lastErr || e2;
  }
}
function filmThumb(img) {
  const S = 74;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const k = Math.max(S / iw, S / ih);
  g.drawImage(img, (S - iw * k) / 2, (S - ih * k) / 2, iw * k, ih * k);
  return c;
}
function updateAiFilm(loadingCount) {
  const box = $('aiFilm');
  box.innerHTML = '';
  const total = Math.max(aiState.imgs.length, loadingCount || 0, 1);
  for (let i = 0; i < total; i++) {
    const d = document.createElement('div');
    const img = aiState.imgs[i];
    if (img) {
      d.className = 'film-frame ok';
      d.appendChild(filmThumb(img));
    } else {
      d.className = 'film-frame loading';
    }
    box.appendChild(d);
  }
}
async function runGenerate({ append = false, modal = false } = {}) {
  if (aiState.busy) return;
  aiState.busy = true;
  $('btnAiGenerate').disabled = true;
  if (modal) {
    $('aiForm').hidden = true;
    $('aiProgress').hidden = false;
    $('btnAiUse').hidden = true;
    updateAiFilm(append ? aiState.imgs.length + aiState.count : aiState.count);
  } else {
    showScan('✨ La IA está dibujando tus escenas…', 0);
  }
  try {
    /* completa solo las que faltan (no pierde las escenas que ya salieron) */
    const already = append ? aiState.imgs.length
      : (aiState.imgs.length && aiState.imgs.length < aiState.count ? aiState.imgs.length : 0);
    if (!already) aiState.imgs = [];
    const need = append ? aiState.count : aiState.count - already;
    const totalN = already + need;
    const [w, h] = aiDims();
    const prompt = buildAiPrompt();
    let failed = 0, lastErr = null;
    for (let i = 0; i < need; i++) {
      const n = already + i + 1;
      const label = `Generando escena ${n}/${totalN}… (puede tardar un poco)`;
      if (modal) { $('aiProgressText').textContent = label; $('aiBar').style.width = Math.round((i / totalN) * 100) + '%'; updateAiFilm(totalN); }
      else showScan(label, i / totalN);
      const onWait = secs => {
        const l2 = `Escena ${n}/${totalN} esperando en la cola de la IA… ${secs}s`;
        if (modal) $('aiProgressText').textContent = l2;
        else showScan(l2, i / totalN);
      };
      let img = null;
      try {
        img = await genScene(prompt, w, h, onWait);
      } catch (e) {
        console.error('NovaCut · escena ' + n + ' falló:', e);
        lastErr = e; failed++;
      }
      if (img) aiState.imgs.push(img);
      if (modal) { $('aiBar').style.width = Math.round(((i + 1) / totalN) * 100) + '%'; updateAiFilm(totalN); }
      else showScan(label, (i + 1) / totalN);
    }
    if (!aiState.imgs.length) throw lastErr || new Error('no se pudieron generar escenas');
    if (failed) {
      toast(`⚠️ ${failed} escena(s) no salieron · pulsa «Generar escenas» para reintentar`, 'err');
    }
    if (modal) {
      $('aiBar').style.width = '100%';
      $('aiProgressText').textContent = failed
        ? `⚠️ ${aiState.imgs.length} de ${totalN} escenas listas`
        : `✅ ${aiState.imgs.length} escenas listas`;
      updateAiFilm();
      $('btnAiUse').hidden = false;
    } else {
      hideScan();
      if (state.mode === 'ai') refreshAiFrames();
      if (!failed) toast(`✨ ${aiState.count} escenas listas`, 'ok');
    }
  } catch (e) {
    console.error('NovaCut · generación falló:', e);
    hideScan();
    const msg = (e && e.message) ? e.message : 'error desconocido';
    toast(`No se pudo generar: ${msg}. Revisa tu internet e inténtalo otra vez 🌐`, 'err');
    if (modal) { $('aiForm').hidden = false; $('aiProgress').hidden = true; }
  } finally {
    aiState.busy = false;
    $('btnAiGenerate').disabled = false;
  }
}
function refreshAiFrames() {
  state.frames = aiState.imgs.map(img => ({ img }));
  state.duration = state.frames.length * state.frameDur;
  state.inP = 0; state.outP = state.duration;
  state.t = clamp(state.t, 0, state.duration);
  sizeCanvas(); updateBadge(); updateTimeUI();
  generateThumbs();
}
function useAiFrames() {
  if (!aiState.imgs.length) { toast('Primero genera las escenas ✨', 'err'); return; }
  state.mode = 'ai';
  state.frames = aiState.imgs.map(img => ({ img }));
  state.duration = state.frames.length * state.frameDur;
  state.inP = 0; state.outP = state.duration; state.t = 0; state.playing = false;
  state.texts = []; state.textSel = null; state.textEditing = null;
  state.scenes = []; state.rot = 0; state.flipX = false; state.flipY = false;
  state.aspect = 'original'; syncAspectUI();
  state.imgScale = 1;
  $('aicDurLabel').textContent = state.frameDur + 's por escena';
  $('aiModal').classList.add('hidden');
  applyModeUI();
  sizeCanvas();
  updateBadge();
  updateTimeUI();
  renderTextList();
  generateThumbs();
  toast('🎬 Tu video con IA está listo: agrégale textos y exporta', 'ok');
}
async function aiAddScenes() { await runGenerate({ append: true }); }
async function aiRemixScenes() {
  pause();
  await runGenerate({ append: false });
}
function openAiModal() {
  $('aiModal').classList.remove('hidden');
  $('aiForm').hidden = false;
  const has = aiState.imgs.length > 0;
  $('aiProgress').hidden = !has;
  $('btnAiUse').hidden = !has;
  if (has) { $('aiProgressText').textContent = `✅ ${aiState.imgs.length} escenas listas`; $('aiBar').style.width = '100%'; updateAiFilm(); }
}

/* ---------------- abrir archivos ---------------- */
$('btnPick').onclick = () => $('videoInput').click();
$('btnPickImage').onclick = () => $('imageInput').click();
$('btnCreateAI').onclick = () => openAiModal();
$('btnChange').onclick = () => {
  if (state.mode === 'image') $('imageInput').click();
  else if (state.mode === 'ai') openAiModal();
  else $('videoInput').click();
};
$('videoInput').addEventListener('change', e => {
  const f = e.target.files[0];
  if (f) loadFile(f);
  e.target.value = '';
});
$('imageInput').addEventListener('change', e => {
  const f = e.target.files[0];
  if (f) loadImage(f);
  e.target.value = '';
});

/* ---------------- modal IA: botones y chips ---------------- */
$('btnCloseAi').onclick = () => $('aiModal').classList.add('hidden');
$('btnAiCancel').onclick = () => $('aiModal').classList.add('hidden');
$('btnAiGenerate').onclick = () => runGenerate({ modal: true });
$('btnAiUse').onclick = () => useAiFrames();
$('aiStyles').addEventListener('click', e => {
  const c = e.target.closest('.chip'); if (!c) return;
  aiState.style = c.dataset.style;
  document.querySelectorAll('#aiStyles .chip').forEach(x => x.classList.toggle('active', x === c));
});
$('aiAspect').addEventListener('click', e => {
  const c = e.target.closest('.chip'); if (!c) return;
  aiState.aspect = c.dataset.aiasp;
  document.querySelectorAll('#aiAspect .chip').forEach(x => x.classList.toggle('active', x === c));
});
$('aiCount').addEventListener('click', e => {
  const c = e.target.closest('.chip'); if (!c) return;
  aiState.count = +c.dataset.count;
  document.querySelectorAll('#aiCount .chip').forEach(x => x.classList.toggle('active', x === c));
});

/* arrastrar y soltar (vídeo o imagen) */
['dragover', 'drop'].forEach(ev => window.addEventListener(ev, e => {
  e.preventDefault();
  if (ev === 'drop') {
    const files = [...(e.dataTransfer?.files || [])];
    const v = files.find(f => f.type.startsWith('video/'));
    const i = files.find(f => f.type.startsWith('image/'));
    if (v) loadFile(v);
    else if (i) loadImage(i);
  }
}));
/* pegar (Ctrl+V) un archivo de vídeo o imagen */
window.addEventListener('paste', e => {
  const items = [...(e.clipboardData?.items || [])];
  const iv = items.find(i => i.type.startsWith('video/'));
  const ii = items.find(i => i.type.startsWith('image/'));
  if (iv) { const f = iv.getAsFile(); if (f) loadFile(f); }
  else if (ii) { const f = ii.getAsFile(); if (f) loadImage(f); }
});

/* ---------------- teclado (PC) ---------------- */
window.addEventListener('keydown', e => {
  if (e.target.matches('input, textarea')) return;
  if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
  if (e.code === 'ArrowLeft') $('btnBack5').click();
  if (e.code === 'ArrowRight') $('btnFwd5').click();
});

/* ---------------- PWA ---------------- */
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

/* ---------------- arranque ---------------- */
syncFilterUI();
applyModeUI();
updateTimeUI();
console.log('NovaCut listo 🎬 · vídeo · imagen · IA');
})();
