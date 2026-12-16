/* ============================================================
   🦜 Loro Loco — lógica de la app
   ============================================================ */
'use strict';

/* ---------------- utilidades ---------------- */
const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const shuffle = a => { const c = a.slice(); for (let i = c.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [c[i], c[j]] = [c[j], c[i]]; } return c; };
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;' }[c]));
const randomOf = a => a[(Math.random() * a.length) | 0];
const wait = ms => new Promise(r => setTimeout(r, ms));

const ALL = LESSONS.flatMap(l => l.items);

/* ---------------- estado ---------------- */
const KEY = 'loro_state_v1';
const DEFAULT = { xp:0, streak:0, lastDay:'', badges:[], lessons:{}, said:0, best:0, correct:0, rate:0.95, sound:true, voiceURI:'' };
let S = load();

function load(){
  try{ return Object.assign({}, DEFAULT, JSON.parse(localStorage.getItem(KEY)) || {}); }
  catch(e){ return Object.assign({}, DEFAULT); }
}
function save(){ try{ localStorage.setItem(KEY, JSON.stringify(S)); }catch(e){} }

const dayKey = d => { const x = d || new Date(); return x.getFullYear() + '-' + String(x.getMonth()+1).padStart(2,'0') + '-' + String(x.getDate()).padStart(2,'0'); };

function checkStreak(){
  const today = dayKey();
  if (S.lastDay === today) return;
  const yest = dayKey(new Date(Date.now() - 864e5));
  S.streak = (S.lastDay === yest) ? S.streak + 1 : 1;
  S.lastDay = today;
  save();
  if (S.streak > 1) setTimeout(() => toast('🔥 Racha de ' + S.streak + ' días seguidos. ¡Sigue así!'), 700);
}

/* ---------------- sonidos ---------------- */
let AC = null;
function tone(freq, dur, type = 'sine', when = 0, vol = .16){
  if (!S.sound) return;
  try{
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended') AC.resume();
    const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + when;
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + .02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(AC.destination);
    o.start(t); o.stop(t + dur + .05);
  }catch(e){}
}
const sfx = {
  good(){ tone(660,.13,'triangle',0); tone(880,.16,'triangle',.09); tone(1174,.24,'triangle',.18); },
  bad(){ tone(320,.15,'sawtooth',0,.10); tone(196,.30,'sawtooth',.11,.10); },
  coin(){ tone(988,.07,'square',0,.07); tone(1319,.14,'square',.06,.07); },
  pop(){ tone(520,.09,'sine',0,.12); },
  cheer(){ [523,659,784,1047].forEach((f,i)=>tone(f,.25,'triangle',i*.09)); }
};

/* ---------------- voz (TTS) ---------------- */
let enVoice = null, esVoice = null, speakToken = 0, allVoices = [];

/* Puntúa qué voz suena más humana: nube/neural por delante */
function voiceScore(v){
  const n = String(v.name || '').toLowerCase(), l = String(v.lang || '').toLowerCase();
  let s = 0;
  if (v.localService === false) s += 60;
  if (/natural|neural/.test(n)) s += 55;
  if (/online|enhanced|premium|wavenet|fluent/.test(n)) s += 40;
  if (/google (us |uk )?english/.test(n)) s += 45;
  if (/google/.test(n)) s += 18;
  if (/aria|jenny|ava|allison|samantha|sonia|libby|guy|nicky|zira/.test(n)) s += 22;
  if (/^en[-_]us/.test(l)) s += 25; else if (/^en/.test(l)) s += 12;
  if (/compact|offline|espeak|unit test|tiny/.test(n)) s -= 60;
  if (/spanish|español/.test(n)) s -= 50;
  return s;
}
function pickVoices(){
  if (!('speechSynthesis' in window)) return;
  allVoices = speechSynthesis.getVoices();
  if (!allVoices.length) return;

  const ens = allVoices.filter(v => /^en/i.test(v.lang || ''));
  const chosen = S.voiceURI ? allVoices.find(v => v.voiceURI === S.voiceURI) : null;
  enVoice = chosen || ens.slice().sort((a, b) => voiceScore(b) - voiceScore(a))[0] || allVoices[0];

  esVoice = allVoices.filter(v => /^es/i.test(v.lang || ''))
    .sort((a, b) => voiceScore(b) - voiceScore(a))[0] || null;

  fillVoiceSelect();
}
function fillVoiceSelect(){
  const sel = $('#voiceSelect');
  if (!sel) return;
  const list = allVoices.slice().sort((a, b) => {
    const ea = /^en/i.test(a.lang || '') ? 0 : 1, eb = /^en/i.test(b.lang || '') ? 0 : 1;
    if (ea !== eb) return ea - eb;
    return voiceScore(b) - voiceScore(a);
  });
  sel.innerHTML = list.map(v =>
    '<option value="' + v.voiceURI + '">' + esc(v.name) + ' · ' + esc(v.lang) + '</option>').join('');
  if (enVoice) sel.value = enVoice.voiceURI;
}
if ('speechSynthesis' in window){
  speechSynthesis.onvoiceschanged = pickVoices;
  pickVoices(); setTimeout(pickVoices, 400); setTimeout(pickVoices, 1500);
}

function parrotTalking(on){ $$('.parrot').forEach(p => p.classList.toggle('talking', !!on)); }

/* ---------------- pico animado sobre la foto ----------------
   La foto se pinta 3 veces: la base (completa), una capa de cavidad
   oscura recortada al pico y una copia de la foto con el mismo recorte
   que, al hablar, hace skewY(24°) alrededor de la bisagra y descubre la
   cavidad. Las cajas se calculan en píxeles reales para que encaje en
   cualquier pantalla y en la pantalla de llamada. */
const BEAK_PTS = [
  [447,293],[465,320],[478,346],[486,366],[490,382],[491,396],
  [495,407],[490,416],
  [484,414],[478,412],[472,413],[466,415],[460,417],[454,419],[449,420],
  [440,420]
];
const BEAK_HINGE = [447, 293];

function layoutBeak(base, cav, beak){
  try{
    if (!base || !base.isConnected || !cav || !beak || !base.naturalWidth) return;
    if (!base.offsetWidth) return;
    /* la cavidad y la copia ocupan exactamente la caja de la foto base */
    const box = el => {
      el.style.left = base.offsetLeft + 'px';
      el.style.top  = base.offsetTop  + 'px';
      el.style.width  = base.offsetWidth  + 'px';
      el.style.height = base.offsetHeight + 'px';
    };
    box(cav); box(beak);
    /* píxeles naturales de la foto → caja visible (object-fit:cover) */
    const cs = getComputedStyle(base);
    const bl = parseFloat(cs.borderLeftWidth)   || 0;
    const bt = parseFloat(cs.borderTopWidth)    || 0;
    const cw = base.offsetWidth  - bl - (parseFloat(cs.borderRightWidth)  || 0);
    const ch = base.offsetHeight - bt - (parseFloat(cs.borderBottomWidth) || 0);
    const s  = Math.max(cw / base.naturalWidth, ch / base.naturalHeight);
    const ox = (cw - base.naturalWidth  * s) / 2;
    const oy = (ch - base.naturalHeight * s) / 2;
    const mx = x => bl + ox + x * s;
    const my = y => bt + oy + y * s;
    /* la cavidad va un 1,5% más pequeña: al cerrar la boca la costura queda cubierta */
    let cx = 0, cy = 0;
    for (const p of BEAK_PTS){ cx += p[0]; cy += p[1]; }
    cx /= BEAK_PTS.length; cy /= BEAK_PTS.length;
    const K = .985;
    const ptsC = [], ptsB = [];
    for (const p of BEAK_PTS){
      ptsB.push(mx(p[0]).toFixed(1) + 'px ' + my(p[1]).toFixed(1) + 'px');
      const qx = cx + (p[0] - cx) * K, qy = cy + (p[1] - cy) * K;
      ptsC.push(mx(qx).toFixed(1) + 'px ' + my(qy).toFixed(1) + 'px');
    }
    cav.style.clipPath  = 'polygon(' + ptsC.join(',') + ')';
    beak.style.clipPath = 'polygon(' + ptsB.join(',') + ')';
    beak.style.transformOrigin =
      mx(BEAK_HINGE[0]).toFixed(1) + 'px ' + my(BEAK_HINGE[1]).toFixed(1) + 'px';
  }catch(e){}
}

function showBeak(base, cav, beak){
  if (!base.naturalWidth) return;
  cav.style.display = 'block';
  beak.style.display = 'block';
  layoutBeak(base, cav, beak);
  if (window.ResizeObserver) new ResizeObserver(() => layoutBeak(base, cav, beak)).observe(base);
  else window.addEventListener('resize', () => layoutBeak(base, cav, beak));
}

function initBeak(){
  const base = $('#parrotPhoto'), cav = $('#parrotCavity'), beak = $('#parrotBeak');
  if (!base || !cav || !beak) return;
  if (base.complete && base.naturalWidth) showBeak(base, cav, beak);
  else base.addEventListener('load', () => showBeak(base, cav, beak), { once:true });
  /* si la foto falla, las capas nunca se muestran y queda el dibujo SVG */
}

/* Corta el texto en frases como lo hararía una persona: respeta los pares
   ¿…? y ¡…! así nunca corta a la mitad una pregunta */
function splitSpeech(t){
  const out = [];
  let buf = '', open = 0;
  const push = () => { if (/[a-záéíóúñ]/i.test(buf)) out.push(buf); buf = ''; };
  const skip = j => { while (j < t.length && /[\s»"'’)\]]/.test(t[j])) j++; return j; };
  for (let i = 0; i < t.length; i++){
    const ch = t[i];
    buf += ch;
    if (ch === '¿' || ch === '¡'){ open++; continue; }
    if (ch === '?' || ch === '!'){
      if (open > 0){
        open--;
        /* el cierre de ¿ ¡ solo termina frase si viene mayúscula o el final */
        const j = skip(i + 1);
        if (j >= t.length || /[A-ZÁÉÍÓÚÑ]/.test(t[j])) push();
      } else push();
      continue;
    }
    if ((ch === '.' || ch === '…') && open === 0){
      const j = skip(i + 1);
      if (j >= t.length || /[A-ZÁÉÍÓÚÑ]/.test(t[j])) push();
    }
  }
  push();
  return out;
}

/* Habla de forma natural: frase por frase, con pausas de conversación real
   (más aire tras una pregunta o un saludo) */
async function speakNatural(text, opts){
  opts = opts || {};
  for (const part of splitSpeech(String(text))){
    const t = part.trim();
    if (!t) continue;
    await speak(t, opts);
    await wait(/[?!…]/.test(t) ? 300 : 140);
  }
}

function speak(text, opts = {}){
  opts = Object.assign({ lang:'en', slow:false }, opts);
  const token = ++speakToken;
  if (!text){ parrotTalking(false); return Promise.resolve(); }
  parrotTalking(true);
  const finish = () => { if (token === speakToken) parrotTalking(false); };
  /* 1) voz humana (IA Puter) si la cuenta está conectada
     2) voz natural de Google (sin cuenta)
     3) voz del dispositivo (último recurso) */
  return humanSpeak(text, opts.lang, token)
    .then(human => {
      if (token !== speakToken) return;
      if (human){ finish(); return; }
      return webSpeak(text, opts.lang, token).then(ok => {
        if (token !== speakToken) return;
        if (ok){ finish(); return; }
        return localSpeak(text, opts, token).then(finish);
      });
    })
    .catch(() => finish());
}

/* ---------------- voz natural por la nube (Google TTS, sin cuenta) ----------------
   translate_tts devuelve audio solo si la petición NO lleva cabecera Referer
   (por eso la página declara <meta name="referrer" content="no-referrer">).
   Se reproduce con <audio>: no necesita CORS ni cuenta. */
let webVoiceSeen = false;
function webSpeak(text, lang, token){
  return new Promise(resolve => {
    if (token !== speakToken){ resolve(false); return; }
    const a = new Audio();
    let done = false, started = false;
    const fin = ok => {
      if (done) return;
      done = true;
      clearTimeout(tLoad); clearTimeout(tHard);
      if (curAudio === a) curAudio = null;
      resolve(!!ok);
    };
    /* si en6 s no arranca, se rinde y va la voz del dispositivo */
    const tLoad = setTimeout(() => { if (!started) fin(false); }, 6000);
    /* tope absoluto: corta por si la red se queda sin hablar */
    const tHard = setTimeout(() => { if (started){ try{ a.pause(); }catch(e){} fin(true); } },
                             Math.max(12000, text.length * 450));
    a.addEventListener('playing', () => { started = true; });
    a.addEventListener('ended', () => fin(true));
    a.addEventListener('error', () => fin(false));
    try{ speechSynthesis.cancel(); }catch(e){}
    if (curAudio && curAudio !== a){ try{ curAudio.pause(); }catch(e){} }
    curAudio = a;
    a.src = 'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=' +
            (lang === 'es' ? 'es' : 'en') + '&q=' + encodeURIComponent(text);
    a.play().then(() => {
      if (!webVoiceSeen){
        webVoiceSeen = true;
        toast('🔊 Voz natural activada: ya hablo con voz de verdad 🦜');
      }
    }).catch(() => fin(false));
  });
}

/* ---------------- voz humana por IA (Puter txt2speech) ---------------- */
let curAudio = null, humanVoiceSeen = false;
const ttsCache = new Map();

function humanVoiceReady(){
  try{
    return !!(window.puter && puter.ai && typeof puter.ai.txt2speech === 'function' &&
              puter.auth && puter.auth.isSignedIn());
  }catch(e){ return false; }
}
/* Detiene cualquier voz (IA o dispositivo). La llama también la llamada. */
function stopVoice(){
  speakToken++;
  try{ speechSynthesis.cancel(); }catch(e){}
  if (curAudio){ try{ curAudio.pause(); }catch(e){} curAudio = null; }
  parrotTalking(false);
}

async function humanSpeak(text, lang, token){
  if (!humanVoiceReady()) return false;
  try{
    const opts = lang === 'es'
      ? { provider:'aws-polly', engine:'neural', voice:'Lupe',   language:'es-MX' }
      : { provider:'aws-polly', engine:'neural', voice:'Matthew', language:'en-US' };
    let audio = ttsCache.get(text);
    if (!audio){
      /* tope de6 s: si Puter no responde, seguimos con la voz natural */
      audio = await Promise.race([
        puter.ai.txt2speech(text, opts),
        new Promise(r => setTimeout(() => r(null), 6000))
      ]);
      if (!audio || typeof audio.play !== 'function') return false;
      ttsCache.set(text, audio);
    }
    if (token !== speakToken) return true;
    try{ speechSynthesis.cancel(); }catch(e){}
    if (curAudio && curAudio !== audio){ try{ curAudio.pause(); }catch(e){} }
    curAudio = audio;
    try{ audio.currentTime = 0; }catch(e){}
    await audio.play();
    if (!humanVoiceSeen){
      humanVoiceSeen = true;
      toast('🔊 Voz humana activada: escucha mi voz de profesor 🦜');
    }
    /* espera a que termine de hablar (con tope de seguridad) */
    await new Promise(res => {
      let done = false;
      const fin = () => { if (!done){ done = true; res(); } };
      audio.addEventListener('ended', fin, { once:true });
      audio.addEventListener('error', fin, { once:true });
      setTimeout(fin, Math.max(2500, text.length * 140));
    });
    return true;
  }catch(e){ return false; }
}

/* Voz del dispositivo (respaldo) */
function localSpeak(text, opts, token){
  return new Promise(resolve => {
    if (!('speechSynthesis' in window)){ resolve(); return; }
    let finished = false;
    const finish = () => { if (finished) return; finished = true; clearTimeout(timer); resolve(); };
    try{ speechSynthesis.cancel(); }catch(e){}
    const u = new SpeechSynthesisUtterance(text);
    if (opts.lang === 'es'){ u.lang = 'es-ES'; if (esVoice) u.voice = esVoice; }
    else { u.lang = 'en-US'; if (enVoice) u.voice = enVoice; }
    u.rate = opts.slow ? .72 : S.rate;
    /* tono distinto en cada frase: suena menos monótono */
    u.pitch = 1.0 + ((text.charCodeAt(0) || 100) % 6) * 0.025;
    u.onend = finish; u.onerror = finish;
    const timer = setTimeout(finish, Math.max(2200, text.length * 150));
    setTimeout(() => {
      if (token !== speakToken){ finish(); return; }
      try{ speechSynthesis.speak(u); }catch(e){ finish(); }
    }, 70);
  });
}

/* ---------------- loro: animaciones ---------------- */
function cheerParrot(){
  $$('.parrot').forEach(p => { p.classList.remove('cheer'); void p.offsetWidth; p.classList.add('cheer'); });
  setTimeout(() => $$('.parrot').forEach(p => p.classList.remove('cheer')), 1700);
}
function sadParrot(){
  $$('.parrot').forEach(p => { p.classList.remove('sad'); void p.offsetWidth; p.classList.add('sad'); });
  setTimeout(() => $$('.parrot').forEach(p => p.classList.remove('sad')), 1500);
}

/* ---------------- toasts ---------------- */
function toast(msg, bad){
  const t = document.createElement('div');
  t.className = 'toast' + (bad ? ' bad' : '');
  t.innerHTML = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => { t.style.transition = '.3s'; t.style.opacity = '0'; t.style.transform = 'translateY(-10px)'; }, 2600);
  setTimeout(() => t.remove(), 3000);
}

/* ---------------- confeti ---------------- */
const cvs = $('#confetti'), ctx = cvs.getContext('2d');
let parts = [], rafC = 0;
function sizeCanvas(){ cvs.width = innerWidth * devicePixelRatio; cvs.height = innerHeight * devicePixelRatio; ctx.setTransform(devicePixelRatio,0,0,devicePixelRatio,0,0); }
addEventListener('resize', sizeCanvas); sizeCanvas();

function confetti(n = 80){
  const colors = ['#2fd07a','#ffd23d','#ff9f1c','#4dc4ff','#ff5f6d','#8bf7b6'];
  for (let i = 0; i < n; i++){
    parts.push({
      x: innerWidth/2 + (Math.random()-.5)*160,
      y: innerHeight * .38 + (Math.random()-.5)*40,
      vx: (Math.random()-.5)*11,
      vy: -Math.random()*13 - 4,
      s: 5 + Math.random()*7,
      c: colors[(Math.random()*colors.length)|0],
      r: Math.random()*Math.PI,
      vr: (Math.random()-.5)*.35,
      life: 0
    });
  }
  if (!rafC) rafC = requestAnimationFrame(loopConfetti);
}
function loopConfetti(){
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  parts = parts.filter(p => p.life < 200 && p.y < innerHeight + 40);
  parts.forEach(p => {
    p.life++; p.vy += .42; p.x += p.vx; p.y += p.vy; p.r += p.vr;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
    ctx.fillStyle = p.c; ctx.fillRect(-p.s/2, -p.s/2, p.s, p.s * .6);
    ctx.restore();
  });
  if (parts.length) rafC = requestAnimationFrame(loopConfetti);
  else { rafC = 0; ctx.clearRect(0,0,innerWidth,innerHeight); }
}

/* ---------------- progreso / XP ---------------- */
function levelInfo(){
  const lvl = Math.floor(S.xp / 120) + 1;
  const into = S.xp % 120;
  const name = LEVEL_NAMES[Math.min(lvl - 1, LEVEL_NAMES.length - 1)];
  return { lvl, into, name };
}
function addXp(n, silent){
  const before = levelInfo().lvl;
  S.xp = Math.max(0, S.xp + n); save(); renderHud();
  if (!silent && levelInfo().lvl > before){
    toast('🎉 ¡Subiste al nivel ' + levelInfo().lvl + ': ' + levelInfo().name + '!');
    confetti(90); sfx.cheer();
  }
  checkBadges();
}
function unlock(id){
  if (S.badges.includes(id)) return;
  S.badges.push(id); save(); renderProfile();
  const b = BADGES.find(x => x.id === id);
  if (b) setTimeout(() => { toast('🏅 ¡Insignia nueva: ' + b.name + '!'); confetti(60); sfx.coin(); }, 500);
}
function checkBadges(){
  const doneCount = LESSONS.filter(l => (S.lessons[l.id] || 0) >= l.items.length).length;
  if (doneCount >= 1) unlock('primera');
  if (doneCount >= 5) unlock('cinco');
  if (doneCount >= 10) unlock('diez');
  if (doneCount >= LESSONS.length) unlock('todas');
  if (S.said >= 30) unlock('hablar');
  if (S.streak >= 3) unlock('racha3');
  if (S.streak >= 7) unlock('racha7');
  if (S.xp >= 500) unlock('xp500');
  if (S.best >= 100) unlock('juego');
  if (S.bestPerfect) unlock('perfecto');
}
function renderHud(){
  $('#streakNum').textContent = S.streak;
  $('#xpNum').textContent = S.xp;
}

/* ---------------- navegación ---------------- */
$$('.tab').forEach(btn => btn.addEventListener('click', () => {
  const name = btn.dataset.screen;
  $$('.tab').forEach(b => b.classList.toggle('active', b === btn));
  $$('.screen').forEach(s => s.classList.toggle('active', s.id === 'screen-' + name));
  if (name === 'lecciones') renderLessons();
  if (name === 'perfil') renderProfile();
  if (name === 'juego') { $('#gameHome').hidden = false; $('#gamePlay').hidden = true; $('#gameEnd').hidden = true; stopTimer(); $('#bestBox').innerHTML = '🏆 Mejor puntaje: <b>' + S.best + '</b>'; }
  window.scrollTo({ top: 0 });
  sfx.pop();
}));

/* ============================================================
   PANTALLA: HABLAR
   ============================================================ */
let mode = 'repeat';
let pool = [];
let current = null;
let revealEs = false;
let busy = false;

function setMode(m, silent){
  $$('.seg-btn').forEach(x => x.classList.toggle('active', x.dataset.mode === m));
  if (m === 'call'){ openCall(); return; }
  mode = m;
  $('#answerBox').hidden = true;
  $('#feedback').hidden = true;
  $('#transcript').hidden = true;
  $('#bubble').hidden = false;
  $('#talkHint').innerHTML = mode === 'repeat'
    ? 'Toca 🎙 y <b>repite la frase</b> en inglés. Loro Loco te corrige al instante.'
    : 'Toca 🎙 y <b>dilo en inglés</b>. Toca la burbuja si necesitas ayuda.';
  nextItem(!!silent);
}
$$('.seg-btn').forEach(b => b.addEventListener('click', () => { setMode(b.dataset.mode); sfx.pop(); }));

function nextItem(silent){
  if (!pool.length) pool = shuffle(ALL);
  current = pool.pop();
  revealEs = false;
  $('#feedback').hidden = true;
  $('#transcript').hidden = true;
  $('#answerBox').hidden = true;
  renderItem();
  if (!silent){
    if (mode === 'translate') speak(current.es, { lang:'es' });
    else speak(current.en);
  }
}
function renderItem(){
  const en = $('#bubbleEn'), es = $('#bubbleEs'), flip = $('#bubbleFlip');
  if (mode === 'translate'){
    en.textContent = current.es;
    es.textContent = current.en;
    es.hidden = !revealEs;
    flip.hidden = false;
    flip.textContent = revealEs ? 'ocultar traducción' : 'toca para ver la traducción';
  } else {
    en.textContent = current.en;
    es.textContent = current.es;
    es.hidden = false;
    flip.hidden = true;
  }
}
$('#bubbleFlip').addEventListener('click', () => { revealEs = !revealEs; renderItem(); sfx.pop(); if (revealEs) speak(current.en); });
$('#bubbleSay').addEventListener('click', () => { mode === 'translate' ? speak(current.en) : speak(current.en); sfx.pop(); });
$('#btnRepeat').addEventListener('click', () => { speak(mode === 'translate' ? current.es : current.en, mode === 'translate' ? { lang:'es' } : {}); });
$('#btnNext').addEventListener('click', () => { nextItem(); sfx.pop(); });

/* ---------------- comparación de frases ---------------- */
function normalize(s){
  return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}
function lev(a, b){
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++){
    const cur = [i];
    for (let j = 1; j <= n; j++){
      cur[j] = Math.min(prev[j] + 1, cur[j-1] + 1, prev[j-1] + (a[i-1] === b[j-1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}
function similarity(x, y){
  const a = normalize(x), b = normalize(y);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) return Math.max(.88, Math.min(a.length, b.length) / Math.max(a.length, b.length));
  return 1 - lev(a, b) / Math.max(a.length, b.length);
}

/* ---------------- respuesta del usuario ---------------- */
function grade(heard, target, item){
  const s = clamp(similarity(heard, target), 0, 1);
  const fb = $('#feedback');
  fb.hidden = false;
  $('#answerBox').hidden = true;
  S.said++; save();

  if (s >= .85){
    fb.className = 'feedback good';
    fb.innerHTML = '<span class="score">🎉 ' + Math.round(s*100) + '%</span>¡Perfecto! Entendí todo.' +
      '<span class="fix">Tú: «' + esc(heard) + '»</span>';
    sfx.good(); cheerParrot(); confetti(50); addXp(10, true);
    speak(randomOf(['Great job!','Amazing!','Excellent!','Well done!','Awesome!']));
  } else if (s >= .6){
    fb.className = 'feedback mid';
    fb.innerHTML = '<span class="score">👍 ' + Math.round(s*100) + '%</span>¡Casi! Está muy bien.' +
      '<span class="fix">Loro Loco dice: «' + esc(target) + '»</span>';
    sfx.coin(); addXp(5, true);
    speak(target, { slow:true });
  } else {
    fb.className = 'feedback bad';
    fb.innerHTML = '<span class="score">😕 ' + Math.round(s*100) + '%</span>' + randomOf(NUDGES) +
      '<span class="fix">Respuesta: «' + esc(target) + '»<br>Tú dijiste: «' + esc(heard || '—') + '»</span>';
    sfx.bad(); sadParrot();
    speak(target, { slow:true });
  }
  renderHud(); checkBadges();
}

/* ---------------- micrófono ---------------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, micBusy = false, heardFinal = '';

function targetPhrase(){ return current ? current.en : null; }

$('#btnMic').addEventListener('click', () => {
  if (micBusy){ try{ rec && rec.stop(); }catch(e){} return; }

  const target = targetPhrase();
  if (!target) return;
  if (!SR){ fallbackType(target); return; }

  heardFinal = '';
  try{
    rec = new SR();
    rec.lang = 'en-US';
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    rec.continuous = false;

    rec.onstart = () => {
      micBusy = true;
      $('#btnMic').classList.add('rec');
      $('#btnMic').querySelector('span').textContent = 'Escuchando';
      $('#listenBar').hidden = false;
      $('#transcript').hidden = true;
      $('#feedback').hidden = true;
    };
    rec.onresult = e => {
      let t = '';
      for (let i = e.resultIndex; i < e.results.length; i++) t += e.results[i][0].transcript;
      $('#transcript').hidden = false;
      $('#transcript').innerHTML = 'Te escuché: <b>' + esc(t) + '</b>';
      if (e.results[e.results.length - 1].isFinal) heardFinal = t;
    };
    rec.onerror = ev => {
      micBusy = false; resetMic();
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed'){
        toast('🎙 Necesito permiso para usar el micrófono. Actívalo en tu navegador.', true);
        fallbackType(target);
      } else if (ev.error === 'no-speech'){
        toast('No te escuché 🥲 Toca 🎙 y habla más fuerte.', true);
      } else if (ev.error !== 'aborted'){
        toast('El micrófono no está disponible aquí: escribe la respuesta ✍️', true);
        fallbackType(target);
      }
    };
    rec.onend = () => {
      resetMic();
      if (heardFinal) grade(heardFinal, target, current);
      micBusy = false;
    };
    rec.start();
  }catch(err){
    micBusy = false; resetMic();
    fallbackType(target);
  }
});
function resetMic(){
  $('#btnMic').classList.remove('rec');
  $('#btnMic').querySelector('span').textContent = 'Hablar';
  $('#listenBar').hidden = true;
}
function fallbackType(target){
  $('#answerBox').hidden = false;
  $('#answerInput').value = '';
  $('#answerInput').focus();
  toast('✍️ Escribe la frase en inglés y pulsa Comprobar.');
}
$('#btnCheck').addEventListener('click', () => {
  const v = $('#answerInput').value.trim();
  if (!v) return;
  grade(v, targetPhrase(), current);
});
$('#answerInput').addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); $('#btnCheck').click(); } });

/* ============================================================
   LA LLAMADA (con IA) vive en call.js
   ============================================================ */

/* ============================================================
   PANTALLA: LECCIONES
   ============================================================ */
function renderLessons(){
  const sub = $('#lessonsSub');
  if (sub) sub.textContent = LESSONS.length + ' temas · ' + ALL.length +
    ' frases reales: tarjetas, práctica oral y una prueba final en cada tema.';
  $('#lessonList').innerHTML = LESSONS.map(l => {
    const done = S.lessons[l.id] || 0;
    const pct = Math.round(done / l.items.length * 100);
    const mark = done >= l.items.length ? '✅' : (done > 0 ? '🔁' : '▶️');
    return '<button class="lesson" data-id="' + l.id + '">' +
      '<div class="lesson-ico">' + l.icon + '</div>' +
      '<div class="lesson-main">' +
        '<div class="lesson-title">' + l.title + '</div>' +
        '<div class="lesson-sub">' + l.sub + ' · ' + l.items.length + ' frases · ' + pct + '%</div>' +
        '<div class="mini-bar"><div class="mini-fill" style="width:' + pct + '%"></div></div>' +
      '</div>' +
      '<div class="lesson-check">' + mark + '</div>' +
    '</button>';
  }).join('');
  $$('#lessonList .lesson').forEach(b => b.addEventListener('click', () => openLesson(b.dataset.id)));
}

let L = null; // estado de la lección abierta

function openLesson(id){
  const def = LESSONS.find(l => l.id === id);
  if (!def) return;
  L = { def, queue: shuffle(def.items), i: 0, known: 0, quiz: [], qi: 0, firstTime: (S.lessons[id] || 0) < def.items.length };
  $('#lessonTitle').textContent = def.icon + ' ' + def.title;
  $('#flashMode').hidden = false;
  $('#quizMode').hidden = true;
  $('#lessonDone').hidden = true;
  $('#btnStartQuiz').hidden = true;
  $('#btnDoneLesson').hidden = true;
  $('#btnExitLesson').hidden = false;
  $('#lessonModal').classList.remove('hidden');
  renderCard();
}
function renderCard(){
  const item = L.queue[L.i];
  if (!item){ $('#btnStartQuiz').hidden = false; $('#flashMode').hidden = true; $('#quizMode').hidden = false; startQuiz(); return; }
  $('#flashEn').textContent = item.en;
  $('#flashEs').textContent = item.es;
  $('#flashEs').hidden = true;
  $('#flashCard').classList.remove('flip');
  $('#flashProgress').style.width = Math.round(L.i / L.queue.length * 100) + '%';
}
$('#flashCard').addEventListener('click', e => {
  if (e.target.id === 'flashSay') return;
  const es = $('#flashEs');
  es.hidden = !es.hidden;
  $('#flashCard').classList.toggle('flip', !es.hidden);
  sfx.pop();
  if (!es.hidden) speak(L.queue[L.i].en);
});
$('#flashSay').addEventListener('click', () => speak(L.queue[L.i].en));
$('#btnKnownCard').addEventListener('click', () => {
  L.known++; L.i++; sfx.coin();
  if (L.i >= L.queue.length) $('#btnStartQuiz').hidden = false;
  renderCard();
});
$('#btnAgainCard').addEventListener('click', () => { L.i++; sfx.pop(); renderCard(); });
$('#btnStartQuiz').addEventListener('click', () => { $('#flashMode').hidden = true; $('#quizMode').hidden = false; $('#btnStartQuiz').hidden = true; startQuiz(); });

function startQuiz(){
  const items = shuffle(L.def.items).slice(0, 3);
  L.quiz = items.map(it => ({
    q: '¿Cómo se dice «' + it.es + '»?',
    correct: it.en,
    opts: makeOptions(it.en, ALL.map(x => x.en))
  }));
  L.qi = 0;
  renderQuiz();
}
function renderQuiz(){
  if (L.qi >= L.quiz.length){ finishLesson(); return; }
  const q = L.quiz[L.qi];
  $('#quizCounter').textContent = (L.qi + 1) + '/' + L.quiz.length;
  $('#quizQ').textContent = q.q;
  const box = $('#quizOpts'); box.innerHTML = '';
  q.opts.forEach(o => {
    const b = document.createElement('button');
    b.className = 'opt'; b.textContent = o;
    b.addEventListener('click', () => {
      const ok = o === q.correct;
      b.classList.add(ok ? 'ok' : 'no');
      $$('#quizOpts .opt').forEach(x => x.classList.add('dis'));
      if (!ok){
        const right = $$('#quizOpts .opt').find(x => x.textContent === q.correct);
        if (right) right.classList.add('ok');
        sfx.bad(); sadParrot();
      } else { sfx.good(); cheerParrot(); addXp(5, true); }
      setTimeout(() => { L.qi++; renderQuiz(); }, 950);
    });
    box.appendChild(b);
  });
}
function makeOptions(correct, poolAll, n = 4){
  const opts = [correct];
  for (const v of shuffle(poolAll)){
    if (opts.length >= n) break;
    if (v !== correct && !opts.includes(v)) opts.push(v);
  }
  return shuffle(opts);
}
function finishLesson(){
  $('#quizMode').hidden = true;
  $('#lessonDone').hidden = false;
  $('#btnDoneLesson').hidden = false;
  $('#btnExitLesson').hidden = true;
  const wasDone = (S.lessons[L.def.id] || 0) >= L.def.items.length;
  S.lessons[L.def.id] = L.def.items.length;
  save();
  const reward = wasDone ? 20 : 50;
  $('#lessonReward').innerHTML = '+' + reward + ' XP · ' + L.known + '/' + L.def.items.length + ' frases recordadas';
  addXp(reward, true);
  confetti(130); sfx.cheer(); cheerParrot();
  toast('📚 Lección completada: +' + reward + ' XP');
  checkBadges(); renderLessons();
}
$('#btnDoneLesson').addEventListener('click', closeLesson);
$('#btnExitLesson').addEventListener('click', () => {
  if (L && L.known > 0 && (S.lessons[L.def.id] || 0) < L.known){
    S.lessons[L.def.id] = L.known; save(); renderLessons();
  }
  closeLesson();
});
$('#btnCloseLesson').addEventListener('click', () => { $('#btnExitLesson').click(); });
function closeLesson(){
  $('#lessonModal').classList.add('hidden');
  L = null;
  renderLessons();
}

/* ============================================================
   PANTALLA: JUEGO
   ============================================================ */
let G = null, timerRAF = 0;

$$('.game-card').forEach(b => b.addEventListener('click', () => startGame(b.dataset.game)));

function startGame(type){
  G = { type, qs: buildGame(type), i: 0, score: 0, combo: 0, correct: 0, t0: 0, lock: false };
  $('#gameHome').hidden = true;
  $('#gamePlay').hidden = false;
  $('#gameEnd').hidden = true;
  renderQuestion();
}
function buildGame(type){
  const qs = [];
  const used = shuffle(ALL);
  for (let i = 0; i < 10; i++){
    const it = used[i % used.length];
    if (type === 'translate'){
      qs.push({ text:'¿Cómo se dice en inglés?', main: it.es, correct: it.en, opts: makeOptions(it.en, ALL.map(x => x.en)) });
    } else if (type === 'listen'){
      qs.push({ text:'🔊 ¿Qué dijo Loro Loco?', speak: it.en, correct: it.es, opts: makeOptions(it.es, ALL.map(x => x.es)) });
    } else {
      const words = it.en.split(' ');
      const wi = words.map((w, k) => [w, k]).filter(([w]) => w.length > 3 && !/^(the|and|your|with|that|this)$/i.test(w));
      const pick = wi.length ? wi[(Math.random() * wi.length) | 0] : [words[0], 0];
      const hidden = words.slice();
      hidden[pick[1]] = '____';
      const others = ALL.flatMap(x => x.en.split(' ')).filter(w => w.length > 3 && w !== pick[0]);
      qs.push({ text:'Completa la frase', main: hidden.join(' '), correct: pick[0], opts: makeOptions(pick[0], others) });
    }
  }
  return qs;
}
function renderQuestion(){
  const q = G.qs[G.i];
  G.lock = false;
  $('#qCounter').textContent = (G.i + 1) + '/10';
  $('#combo').textContent = 'x' + mult();
  $('#gameScore').textContent = G.score;
  $('#question').innerHTML = '<div><small>' + esc(q.text) + '</small>' + esc(q.main || '') + '</div>';
  const box = $('#options'); box.innerHTML = '';
  q.opts.forEach(o => {
    const b = document.createElement('button');
    b.className = 'opt'; b.textContent = o;
    b.addEventListener('click', () => answer(o, b));
    box.appendChild(b);
  });
  if (q.speak) $('#question').innerHTML = '<div><small>' + esc(q.text) + '</small><span style="font-size:40px">🗣</span></div>';
  startTimer(12000);
  if (q.speak) setTimeout(() => speak(q.speak), 250);
}
const mult = () => Math.min(1 + Math.floor(G.combo / 2), 5);

function answer(val, btn){
  if (!G || G.lock) return;
  G.lock = true; stopTimer();
  const q = G.qs[G.i];
  const ok = val === q.correct;
  $$('#options .opt').forEach(x => x.classList.add('dis'));
  if (ok){
    btn.classList.add('ok');
    const pts = 10 * mult();
    G.score += pts; G.combo++; G.correct++;
    sfx.good(); cheerParrot();
    $('#gameScore').textContent = G.score;
    $('#combo').textContent = 'x' + mult();
  } else {
    btn.classList.add('no');
    const right = $$('#options .opt').find(x => x.textContent === q.correct);
    if (right) right.classList.add('ok');
    G.combo = 0;
    sfx.bad(); sadParrot();
    $('#combo').textContent = 'x1';
    if (q.speak) speak(q.speak, { slow:true });
  }
  setTimeout(nextQuestion, ok ? 850 : 1500);
}
function nextQuestion(){
  G.i++;
  if (G.i >= G.qs.length) return endGame();
  renderQuestion();
}
function startTimer(ms){
  G.t0 = performance.now();
  const fill = $('#timerFill');
  fill.classList.remove('warn'); fill.style.width = '100%';
  const step = now => {
    if (!G || G.lock) return;
    const left = 1 - (now - G.t0) / ms;
    fill.style.width = Math.max(0, left * 100) + '%';
    if (left < .25) fill.classList.add('warn');
    if (left <= 0){ fill.style.width = '0%'; timeUp(); return; }
    timerRAF = requestAnimationFrame(step);
  };
  timerRAF = requestAnimationFrame(step);
}
function stopTimer(){ if (timerRAF) cancelAnimationFrame(timerRAF); timerRAF = 0; }
function timeUp(){
  if (!G || G.lock) return;
  G.lock = true; G.combo = 0;
  const q = G.qs[G.i];
  $$('#options .opt').forEach(x => {
    x.classList.add('dis');
    if (x.textContent === q.correct) x.classList.add('ok');
  });
  sfx.bad(); sadParrot();
  $('#combo').textContent = 'x1';
  setTimeout(nextQuestion, 1400);
}
function endGame(){
  stopTimer();
  $('#gamePlay').hidden = true;
  $('#gameEnd').hidden = false;
  const perfect = G.correct === 10;
  $('#endEmoji').textContent = perfect ? '🏆' : (G.correct >= 7 ? '🎉' : (G.correct >= 4 ? '🙂' : '💪'));
  $('#endTitle').textContent = perfect ? '¡PERFECTO!' : (G.correct >= 7 ? '¡Muy bien!' : (G.correct >= 4 ? '¡Buen intento!' : 'Sigue practicando'));
  $('#endScore').textContent = G.score;
  $('#endDetail').innerHTML = 'Aciertos: <b>' + G.correct + '/10</b><br>' +
    'Precisión: <b>' + Math.round(G.correct / 10 * 100) + '%</b>';
  const xp = Math.max(5, Math.round(G.score / 10));
  addXp(xp, true);
  $('#endDetail').innerHTML += '<br>Recompensa: <b>+' + xp + ' XP</b>';
  if (G.score > S.best){ S.best = G.score; save(); toast('🏆 ¡Nuevo récord! ' + G.score + ' puntos'); }
  if (perfect){ S.bestPerfect = true; save(); }
  confetti(perfect ? 160 : 70); sfx.cheer();
  checkBadges();
  $('#bestBox').innerHTML = '🏆 Mejor puntaje: <b>' + S.best + '</b>';
}
$('#btnQuitGame').addEventListener('click', () => {
  stopTimer(); G = null;
  $('#gamePlay').hidden = true; $('#gameHome').hidden = false;
  $('#bestBox').innerHTML = '🏆 Mejor puntaje: <b>' + S.best + '</b>';
});
$('#btnBackHome').addEventListener('click', () => {
  $('#gameEnd').hidden = true; $('#gameHome').hidden = false;
  $('#bestBox').innerHTML = '🏆 Mejor puntaje: <b>' + S.best + '</b>';
});
$('#btnAgain').addEventListener('click', () => startGame(G ? G.type : 'translate'));

/* ============================================================
   PANTALLA: PERFIL
   ============================================================ */
function renderProfile(){
  const info = levelInfo();
  $('#lvlText').textContent = 'Nivel ' + info.lvl + ' · ' + info.name;
  $('#xpFill').style.width = Math.round(info.into / 120 * 100) + '%';
  $('#xpLabel').textContent = info.into + ' / 120 XP para el siguiente nivel';

  const doneCount = LESSONS.filter(l => (S.lessons[l.id] || 0) >= l.items.length).length;
  $('#stats').innerHTML =
    stat('🔥', S.streak, 'días de racha') +
    stat('📚', doneCount + '/' + LESSONS.length, 'lecciones') +
    stat('🎙', S.said, 'frases dichas') +
    stat('🏆', S.best, 'mejor reto');

  $('#badges').innerHTML = BADGES.map(b =>
    '<div class="badge' + (S.badges.includes(b.id) ? ' on' : '') + '">' +
      '<div class="b-ico">' + b.ico + '</div>' +
      '<div class="b-name">' + b.name + '</div>' +
      '<div class="b-desc">' + b.desc + '</div>' +
    '</div>').join('');

  /* aviso de voces en inglés */
  const w = $('#voiceWarn');
  const hasEn = allVoices.some(v => /^en/i.test(v.lang || ''));
  if (w){
    if (!allVoices.length){ w.hidden = true; }
    else if (!hasEn){
      w.hidden = false;
      w.innerHTML = '⚠️ Tu dispositivo no tiene voces en inglés. En Android: <b>Ajustes → Idioma y voz → ' +
        'Google → Texto a voz → Instalar voces → Inglés</b>. En iPhone ya vienen incluidas.';
    } else {
      w.hidden = false;
      w.textContent = 'Consejo: elige una voz que diga “Online” o “Natural” (suena más humana).';
    }
  }

  /* estado de la voz humana (IA) */
  const ai = $('#voiceAI');
  if (ai){
    ai.textContent = humanVoiceReady()
      ? '🔊 Voz humana (IA) activada: Loro Loco suena natural.'
      : '🤖 Voz del dispositivo. Conecta la IA (📞 Llamada → 🚀 Activar) para la voz humana.';
  }
}
const stat = (ico, val, label) => '<div class="stat"><b>' + val + '</b><span>' + ico + ' ' + label + '</span></div>';

$('#rateRange').value = S.rate;
$('#rateRange').addEventListener('input', e => { S.rate = parseFloat(e.target.value); save(); });
$('#rateRange').addEventListener('change', () => speak('This is how I talk. What do you think?'));
$('#voiceSelect').addEventListener('change', e => {
  S.voiceURI = e.target.value; save();
  enVoice = allVoices.find(v => v.voiceURI === S.voiceURI) || enVoice;
  speak('Hello! This is my new voice. Do you like it?');
});
$('#btnTestVoice').addEventListener('click', () => speak('Hi! I am Loro Loco. Let\'s practice English together.'));
$('#soundToggle').checked = S.sound;
$('#soundToggle').addEventListener('change', e => { S.sound = e.target.checked; save(); if (S.sound) sfx.coin(); });
$('#btnReset').addEventListener('click', () => {
  if (!confirm('¿Borrar todo tu progreso (XP, racha, lecciones)?')) return;
  S = Object.assign({}, DEFAULT); save();
  renderHud(); renderProfile(); renderLessons();
  toast('Progreso borrado. ¡Empezamos de nuevo! 🦜');
});

/* ============================================================
   INSTALAR COMO APP + SERVICE WORKER
   ============================================================ */
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); deferredPrompt = e;
  $('#btnInstallTop').hidden = false;
});
function openInstall(){
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/i.test(ua);
  const android = /Android/i.test(ua);
  $('#stepsIos').hidden = !ios;
  $('#stepsAndroid').hidden = !android;
  $('#stepsPc').hidden = ios || android;
  $('#installModal').classList.remove('hidden');
}
$('#btnInstallTop').addEventListener('click', openInstall);
$('#btnInstallProfile').addEventListener('click', openInstall);
$('#btnCloseInstall').addEventListener('click', () => $('#installModal').classList.add('hidden'));
$('#btnCancelInstall').addEventListener('click', () => $('#installModal').classList.add('hidden'));
$('#btnDoInstall').addEventListener('click', async () => {
  if (deferredPrompt){
    deferredPrompt.prompt();
    const res = await deferredPrompt.userChoice;
    deferredPrompt = null;
    $('#installModal').classList.add('hidden');
    if (res && res.outcome === 'accepted') toast('¡Instalada! 🦜');
  } else {
    toast('Sigue los pasos de arriba para añadirla a tu pantalla 👆');
  }
});
$('#installModal').addEventListener('click', e => { if (e.target.id === 'installModal') e.currentTarget.classList.add('hidden'); });
$('#lessonModal').addEventListener('click', e => { if (e.target.id === 'lessonModal') $('#btnExitLesson').click(); });

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)){
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

/* ============================================================
   ARRANQUE
   ============================================================ */
checkStreak();
renderHud();
renderLessons();
renderProfile();
initBeak();
nextItem(true);
$('#bestBox').innerHTML = '🏆 Mejor puntaje: <b>' + S.best + '</b>';

if (!S.seen){
  S.seen = true; save();
  setTimeout(() => {
    toast('🦜 ¡Hola! Soy Loro Loco. Toca 🎙 y háblale en inglés o en español: yo te corrijo.');
    setTimeout(() => toast('Elige 📚 Lecciones para empezar con frases fáciles.'), 3400);
  }, 600);
}
