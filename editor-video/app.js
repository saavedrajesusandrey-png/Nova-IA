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
const ctx = canvas.getContext('2d', { alpha: false });

/* ---------------- estado ---------------- */
const state = {
  file: null, url: null, duration: 0,
  inP: 0, outP: 0,
  aspect: 'original', speed: 1, rot: 0, flipX: false, flipY: false,
  filter: { b: 100, c: 100, s: 100, h: 0, bl: 0, g: 0, se: 0 },
  preset: 'normal',
  texts: [], textSel: null, textShadow: true, textEditing: null, textColor: '#ffffff', textSize: 7,
  scenes: [],
  videoVol: 1, music: { url: null, name: '', vol: 0.6 },
  quality: 1080,
  exporting: false, exportPending: false, exportCancel: false
};
let audioBufCache = null;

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
  state.duration = isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
  state.inP = 0; state.outP = state.duration;
  state.texts = []; state.textSel = null; state.textEditing = null;
  state.scenes = []; audioBufCache = null;
  state.rot = 0; state.flipX = false; state.flipY = false;

  $('stageEmpty').hidden = true;
  canvas.hidden = false;
  $('btnPlayBig').hidden = false;
  $('stageBadge').hidden = false;
  $('timelineCard').hidden = false;
  $('aiRow').hidden = false;
  $('tools').hidden = false;
  $('btnExport').hidden = false;
  $('btnChange').hidden = false;

  sizeCanvas();
  updateBadge();
  updateTimeUI();
  renderTextList();
  hideScan();
  toast('Video listo ✅', 'ok');
  withScan(generateThumbs);
}

/* ---------------- dimensiones del lienzo ---------------- */
function aspectWH() {
  const rot = state.rot % 180 !== 0;
  const vw = rot ? video.videoHeight : video.videoWidth;
  const vh = rot ? video.videoWidth : video.videoHeight;
  const map = { '9:16': [9, 16], '1:1': [1, 1], '4:5': [4, 5], '16:9': [16, 9] };
  if (state.aspect === 'original') return [vw || 9, vh || 16];
  return map[state.aspect];
}
function sizeCanvas(longEdge) {
  const [aw, ah] = aspectWH();
  if (!longEdge) {
    const nat = Math.max(video.videoWidth || 1280, video.videoHeight || 1280);
    longEdge = Math.min(1280, Math.max(480, nat));
  }
  let w, h;
  if (aw >= ah) { w = longEdge; h = Math.round(longEdge * ah / aw); }
  else { h = longEdge; w = Math.round(longEdge * aw / ah); }
  canvas.width = w; canvas.height = h;
}
function updateBadge() {
  const [aw, ah] = aspectWH();
  const g = (a, b) => b ? g(b, a % b) : a;
  const d = g(aw, ah) || 1;
  $('stageBadge').textContent = `${aw / d}:${ah / d}`;
}

/* ---------------- dibujo ---------------- */
function filterCSS() {
  const f = state.filter;
  const blurPx = (f.bl * canvas.height / 1000).toFixed(2);
  return `brightness(${f.b}%) contrast(${f.c}%) saturate(${f.s}%) hue-rotate(${f.h}deg) grayscale(${f.g}%) sepia(${f.se}%) blur(${blurPx}px)`;
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function textMetrics(t, fs) {
  ctx.font = `800 ${fs}px system-ui, -apple-system, sans-serif`;
  const w = ctx.measureText(t.text).width;
  return { w, h: fs * 1.25 };
}
function drawTexts(cw, ch) {
  if (!state.texts.length) return;
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  state.texts.forEach(t => {
    const x = t.x * cw, y = t.y * ch, fs = t.size * ch;
    const m = textMetrics(t, fs);
    if (t.shadow) {
      ctx.shadowColor = 'rgba(0,0,0,.65)'; ctx.shadowBlur = fs * 0.28; ctx.shadowOffsetY = fs * 0.06;
    }
    if (t.bg) {
      ctx.fillStyle = 'rgba(0,0,0,.42)';
      roundRect(x - m.w / 2 - fs * 0.35, y - m.h / 2 - fs * 0.14, m.w + fs * 0.7, m.h + fs * 0.28, fs * 0.24);
      ctx.fill();
    }
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, x, y);
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    if (state.textSel === t.id && !state.exporting) {
      ctx.strokeStyle = '#4dd9a8'; ctx.lineWidth = Math.max(2, fs * 0.05);
      ctx.setLineDash([fs * 0.3, fs * 0.22]);
      roundRect(x - m.w / 2 - fs * 0.45, y - m.h / 2 - fs * 0.2, m.w + fs * 0.9, m.h + fs * 0.4, fs * 0.28);
      ctx.stroke(); ctx.setLineDash([]);
    }
  });
  ctx.restore();
}
function drawFrame() {
  const cw = canvas.width, ch = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, cw, ch);
  if (!state.file || video.readyState < 2) return;
  ctx.save();
  try { ctx.filter = filterCSS(); } catch (e) {}
  ctx.translate(cw / 2, ch / 2);
  ctx.rotate(state.rot * Math.PI / 180);
  ctx.scale(state.flipX ? -1 : 1, state.flipY ? -1 : 1);
  const vw = video.videoWidth, vh = video.videoHeight;
  const rot = state.rot % 180 !== 0;
  const effW = rot ? vh : vw, effH = rot ? vw : vh;
  const scale = Math.max(cw / effW, ch / effH);
  ctx.drawImage(video, -vw * scale / 2, -vh * scale / 2, vw * scale, vh * scale);
  ctx.restore();
  drawTexts(cw, ch);
}

/* ---------------- línea de tiempo ---------------- */
const timeline = $('timeline');
function pctOf(t) { return state.duration ? clamp(t / state.duration, 0, 1) : 0; }
function updateTimeUI() {
  $('tCur').textContent = fmt(video.currentTime || 0);
  $('tDur').textContent = fmt(state.duration);
  $('selInfo').textContent = `selección ${fmt(Math.max(0, state.outP - state.inP))}`;
  $('playhead').style.left = (pctOf(video.currentTime) * 100) + '%';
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
  video.currentTime = clampToSel(p * state.duration);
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
    video.currentTime = which === 'in' ? state.inP : state.outP;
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
  video.currentTime = clampToSel(parseFloat(mk.dataset.t));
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
  const N = clamp(Math.round(state.duration / 2), 8, 16);
  const box = $('thumbs');
  box.innerHTML = '';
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
function play() {
  if (!state.file) return;
  initAudio(); resumeAudio();
  if (video.currentTime < state.inP - 0.05 || video.currentTime >= state.outP - 0.03)
    video.currentTime = state.inP;
  video.playbackRate = state.speed;
  video.play().catch(() => toast('No se pudo reproducir 😕', 'err'));
}
function pause() { video.pause(); }
function togglePlay() { video.paused ? play() : pause(); }

video.addEventListener('play', () => { $('btnPlay').textContent = '⏸'; $('btnPlayBig').hidden = true; });
video.addEventListener('pause', () => { $('btnPlay').textContent = '▶'; $('btnPlayBig').hidden = state.exporting || !state.file; });
video.addEventListener('ended', () => {
  if (state.exporting) { finishExport(false); return; }
  video.currentTime = state.inP;
  $('btnPlay').textContent = '▶';
  $('btnPlayBig').hidden = false;
});

$('btnPlay').onclick = togglePlay;
$('btnPlayBig').onclick = togglePlay;
$('btnBack5').onclick = () => video.currentTime = clampToSel(video.currentTime - 5);
$('btnFwd5').onclick = () => video.currentTime = clampToSel(video.currentTime + 5);
$('btnResetTrim').onclick = () => { state.inP = 0; state.outP = state.duration; updateTimeUI(); toast('Recorte restablecido ↺'); };
$('btnSetIn').onclick = () => {
  state.inP = Math.min(video.currentTime, state.outP - 0.2);
  updateTimeUI(); toast('Inicio marcado ▸|', 'ok');
};
$('btnSetOut').onclick = () => {
  state.outP = Math.max(video.currentTime, state.inP + 0.2);
  updateTimeUI(); toast('Fin marcado |◂', 'ok');
};

/* ---------------- bucle principal ---------------- */
function loop() {
  requestAnimationFrame(loop);
  if (!state.file) return;

  if (state.exporting) {
    const span = state.outP - state.inP;
    const p = clamp((video.currentTime - state.inP) / (span || 1), 0, 1);
    setProgress(p);
    if (video.currentTime >= state.outP - 0.04 || video.ended) finishExport(false);
  } else if (!video.paused) {
    if (video.currentTime >= state.outP - 0.03) video.currentTime = state.inP;
    else if (video.currentTime < state.inP - 0.5) video.currentTime = state.inP;
  }

  drawFrame();
  updateTimeUI();
}
requestAnimationFrame(loop);

/* ---------------- filtros ---------------- */
const PRESETS = {
  normal:   { b: 100, c: 100, s: 100, h: 0,   bl: 0, g: 0,  se: 0 },
  cine:     { b: 104, c: 120, s: 88,  h: -6,  bl: 0, g: 0,  se: 12 },
  vintage:  { b: 108, c: 92,  s: 82,  h: 8,   bl: 0, g: 0,  se: 45 },
  noir:     { b: 104, c: 128, s: 0,   h: 0,   bl: 0, g: 100, se: 0 },
  frio:     { b: 102, c: 106, s: 100, h: 14,  bl: 0, g: 0,  se: 0 },
  calido:   { b: 106, c: 104, s: 118, h: -14, bl: 0, g: 0,  se: 22 },
  vibrante: { b: 102, c: 114, s: 165, h: 0,   bl: 0, g: 0,  se: 0 },
  suave:    { b: 106, c: 94,  s: 96,  h: 4,   bl: 1.4, g: 0, se: 6 }
};
const F_KEYS = [['b', 's-b', 'o-b'], ['c', 's-c', 'o-c'], ['s', 's-s', 'o-s'], ['h', 's-h', 'o-h'], ['bl', 's-bl', 'o-bl'], ['g', 's-g', 'o-g'], ['se', 's-se', 'o-se']];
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
    const m = textMetrics(t, fs);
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
$('aspectChips').addEventListener('click', e => {
  const c = e.target.closest('.chip');
  if (!c) return;
  state.aspect = c.dataset.asp;
  document.querySelectorAll('#aspectChips .chip').forEach(x => x.classList.toggle('active', x === c));
  if (state.file) { sizeCanvas(); updateBadge(); }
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
  if (state.file) { sizeCanvas(); updateBadge(); }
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

/* 🪄 Modo mágico: mejora + escenas + recorte de silencios */
async function aiMagic() {
  await aiEnhance();
  await aiScenes();
  await aiSilence();
  toast('🪄 Listo: tu video está optimizado', 'ok');
}

const AI = { enhance: aiEnhance, scenes: aiScenes, silence: aiSilence, magic: aiMagic };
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
  $('expTitle').textContent = s === 'done' ? '🎉 Video exportado' : s === 'running' ? '🎬 Exportando…' : '⬇ Exportar video';
}
function setProgress(p) {
  const pct = Math.round(p * 100);
  $('expPct').textContent = pct + '%';
  $('expBar').style.width = pct + '%';
  document.querySelector('.progress-ring').style.setProperty('--p', pct);
}
let rec = null, chunks = [], exportBlobUrl = null, finishing = false;
$('btnExport').onclick = () => {
  if (!state.file) return;
  const span = state.outP - state.inP;
  if (span < 0.3) { toast('La selección es muy corta ⏱', 'err'); return; }
  const ext = (pickMime() || '').includes('mp4') ? 'MP4' : 'WebM';
  $('expSummary').innerHTML = `
    <div class="s"><b>${fmt(span)}</b><span>duración</span></div>
    <div class="s"><b>${state.quality}p</b><span>calidad</span></div>
    <div class="s"><b>${state.aspect === 'original' ? 'Original' : state.aspect}</b><span>formato</span></div>
    <div class="s"><b>${state.speed}×</b><span>velocidad</span></div>
    <div class="s"><b>${ext}</b><span>archivo</span></div>
    <div class="s"><b>${state.texts.length}</b><span>textos</span></div>`;
  setExpState('setup');
  $('exportModal').classList.remove('hidden');
};

async function startExport() {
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

  sizeCanvas(state.quality);
  const cs = canvas.captureStream(30);
  const tracks = [cs.getVideoTracks()[0]];
  if (streamDest) tracks.push(...streamDest.stream.getAudioTracks());

  chunks = [];
  try {
    rec = new MediaRecorder(new MediaStream(tracks), {
      mimeType: mime,
      videoBitsPerSecond: state.quality >= 1080 ? 9000000 : 5000000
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
  $('expStatus').textContent = 'Grabando… no cierres esta ventana ⏳';

  video.playbackRate = state.speed;
  await seekTo(video, state.inP);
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
  try { await video.play(); } catch (e) {}

  const blob = await blobPromise;
  state.exportPending = false;
  if (state.exportCancel || !blob || !blob.size) return; // el modal ya volvió a 'setup'

  const url = URL.createObjectURL(blob);
  if (exportBlobUrl) URL.revokeObjectURL(exportBlobUrl);
  exportBlobUrl = url;
  $('expResult').src = url;
  const mb = (blob.size / 1048576).toFixed(1);
  const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
  $('expMeta').textContent = `${mb} MB · ${fmt((state.outP - state.inP) / state.speed)} · ${ext.toUpperCase()} · ${state.quality}p`;
  $('btnExpDownload').dataset.ext = ext;
  setExpState('done');
  toast('🎉 Video exportado', 'ok');
}

async function finishExport(cancel) {
  if (finishing) return;
  finishing = true;
  if (cancel) state.exportCancel = true;
  state.exporting = false;
  video.pause();
  if (musicEl) musicEl.pause();
  try { if (rec && rec.state !== 'inactive') rec.stop(); } catch (e) {}
  if (rec && rec._resolve) {
    const blob = new Blob(chunks, { type: (rec.mimeType || 'video/webm').split(';')[0] });
    rec._resolve(blob);
  }
  sizeCanvas();
  $('btnPlayBig').hidden = false;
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
  try {
    const file = new File([await (await fetch(exportBlobUrl)).blob()], `novacut.${ext}`, { type: `video/${ext}` });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Video editado con NovaCut' });
    } else {
      toast('Tu navegador no comparte archivos; usa ⬇ Descargar', 'err');
    }
  } catch (e) {}
};

/* ---------------- abrir / cambiar video ---------------- */
$('btnPick').onclick = () => $('videoInput').click();
$('btnChange').onclick = () => $('videoInput').click();
$('videoInput').addEventListener('change', e => {
  const f = e.target.files[0];
  if (f) loadFile(f);
  e.target.value = '';
});

/* arrastrar y soltar */
['dragover', 'drop'].forEach(ev => window.addEventListener(ev, e => {
  e.preventDefault();
  if (ev === 'drop') {
    const f = [...(e.dataTransfer?.files || [])].find(f => f.type.startsWith('video/'));
    if (f) loadFile(f);
  }
}));
/* pegar (Ctrl+V) un archivo de video */
window.addEventListener('paste', e => {
  const items = [...(e.clipboardData?.items || [])];
  const it = items.find(i => i.type.startsWith('video/'));
  if (it) { const f = it.getAsFile(); if (f) loadFile(f); }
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
updateTimeUI();
console.log('NovaCut listo 🎬');
})();
