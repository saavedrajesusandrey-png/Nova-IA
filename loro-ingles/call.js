/* ============================================================
   📞 LLAMADA CON LA IA — hablas y Loro Loco te contesta de verdad
   (usa el motor gratis de Pollinations; si no hay internet,
    contesta con las respuestas locales)
   ============================================================ */
'use strict';

/* (IA por texto: solo Puter — el resto de proveedores gratuitos está bloqueado) */

const Call = {
  on:false, muted:false, listening:false, busy:false,
  turns:0, xp:0, t0:0, tick:0, rec:null,
  avatar:'loro', history:[], ready:false,
  /* idioma del reconocimiento de voz: empieza según el dispositivo
     y se adapta a lo que hable el usuario (español o inglés) */
  srLang: (/^es/i.test((navigator && navigator.language) || '') ? 'es-ES' : 'en-US')
};

let AI_OK = false, AI_WARNED = false;
function hideAiBanner(){ const b = $('#btnAI'); if (b) b.hidden = true; }
function prepareAI(){
  let signed = false;
  try{ signed = !!(window.puter && puter.auth && puter.auth.isSignedIn && puter.auth.isSignedIn()); }catch(e){}
  if (AI_OK || signed){ hideAiBanner(); return; }
  const b = $('#btnAI'); if (b){ b.hidden = false; b.innerHTML = '🚀 Activar la IA gratis <small>una sola vez · pide cuenta con Google o Apple</small>'; }
  loadPuter();
}

const GREETINGS = [
  { en:"Hey! It's Loro Loco. How are you today?",                       es:'¡Hola! Soy Loro Loco. ¿Cómo estás hoy?' },
  { en:'Hi there! Ready to practice English? What did you do today?', es:'¡Hola! ¿Listo para practicar inglés? ¿Qué hiciste hoy?' },
  { en:"Welcome to your English call! Tell me something about your day.", es:'¡Qué bueno que estás aquí! Cuéntame algo de tu día.' },
  { en:"Hello, my friend! I am happy to hear you. How is your family?", es:'¡Hola, amigo! Me alegra escucharte. ¿Cómo está tu familia?' },
  { en:"Long time no see! What have you been up to?", es:'¡Cuánto tiempo! ¿En qué has andado últimamente?' }
];

/* ---------------- abrir / cerrar ---------------- */
function openCall(){
  Call.on = true; Call.muted = false; Call.listening = false; Call.busy = false;
  Call.turns = 0; Call.xp = 0; Call.history = []; Call.t0 = Date.now();
  AI_WARNED = false;
  prepareAI();

  $('#callLog').innerHTML = '';
  addMsg('sys', '💡 Háblale en español o inglés · pídele «enséñame una frase» o «cuéntame un chiste»');
  $('#callSub').hidden = true;
  $('#callType').hidden = true;
  $('#callTimer').textContent = '00:00';
  $('#callHint').textContent = 'Toca 🎙 y háblale en español o inglés · pide «enséñame una frase»';
  $('#btnTalk').classList.remove('live');
  $('#faceParrot').hidden = Call.avatar !== 'loro';
  $('#facePerson').hidden = Call.avatar === 'loro';

  cloneParrot();
  $('#callScreen').classList.remove('hidden');
  document.body.style.overflow = 'hidden';

  clearInterval(Call.tick);
  Call.tick = setInterval(tickTimer, 1000);

  setStatus('Llamando…');
  ringTone();

  setTimeout(async () => {
    if (!Call.on) return;
    setStatus('Conectado');
    await assistantSay(randomOf(GREETINGS), false);
  }, 1900);
}
function cloneParrot(){
  if ($('#faceParrot').childNodes.length) return;
  /* retrato realista del loro (foto IA); si falla, se clona el dibujo */
  const img = document.createElement('img');
  img.className = 'parrot parrot-photo';
  img.src = 'assets/loro-real.jpg';
  img.alt = '🦜 Loro Loco';
  img.onerror = () => {
    $('#faceParrot').innerHTML = '';
    const src = $('#parrotSvg');
    if (src){ const c = src.cloneNode(true); c.removeAttribute('id'); $('#faceParrot').appendChild(c); }
  };
  /* capas del pico animado: cavidad oscura + copia recortada del pico */
  const cav = document.createElement('div');
  cav.className = 'parrot parrot-cavity';
  cav.setAttribute('aria-hidden', 'true');
  const beak = document.createElement('img');
  beak.className = 'parrot parrot-photo parrot-beak';
  beak.src = 'assets/loro-real.jpg';
  beak.alt = '';
  beak.setAttribute('aria-hidden', 'true');
  $('#faceParrot').append(img, cav, beak);
  const show = () => showBeak(img, cav, beak);
  if (img.complete && img.naturalWidth) show();
  else img.addEventListener('load', show, { once:true });
}
function closeCall(){
  if (!Call.on) return;
  Call.on = false;
  clearInterval(Call.tick);
  stopListening();
  try{ stopVoice(); }catch(e){ try{ speechSynthesis.cancel(); }catch(e2){} }
  parrotTalking(false);
  waveOn(false);
  $('#callScreen').classList.add('hidden');
  document.body.style.overflow = '';

  const secs = Math.max(1, Math.floor((Date.now() - Call.t0) / 1000));
  const mins = Math.max(1, Math.round(secs / 60));
  setMode(mode, true);

  if (Call.turns > 0){
    toast('📞 Llamada de ' + mins + ' min · ' + Call.turns + ' intercambios · ⭐+' + Call.xp + ' XP');
    if (Call.turns >= 4){ confetti(80); sfx.cheer(); }
    checkBadges();
  }
}

/* ---------------- UI de la llamada ---------------- */
function setStatus(t){ $('#callStatus').textContent = t; }
function waveOn(on){ $('#wave').classList.toggle('on', !!on); }
function tickTimer(){
  const s = Math.floor((Date.now() - Call.t0) / 1000);
  $('#callTimer').textContent =
    String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}
function addMsg(kind, en, es){
  const d = document.createElement('div');
  d.className = 'msg ' + kind;
  d.innerHTML = '<b>' + esc(en) + '</b>' + (es ? '<small>' + esc(es) + '</small>' : '');
  const log = $('#callLog');
  log.appendChild(d);
  log.scrollTop = log.scrollHeight;
  return d;
}
function showSub(text){
  const el = $('#callSub');
  if (!text){ el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = '✏️ ' + text;
}
let typingEl = null;
function typing(on){
  const log = $('#callLog');
  if (on && !typingEl){
    typingEl = document.createElement('div');
    typingEl.className = 'msg ai typing';
    typingEl.innerHTML = '<i></i><i></i><i></i>';
    log.appendChild(typingEl);
    log.scrollTop = log.scrollHeight;
  } else if (!on && typingEl){
    typingEl.remove(); typingEl = null;
  }
}
function ringTone(){
  if (!S.sound) return;
  for (let i = 0; i < 3; i++){
    tone(941, .45, 'sine', i * .95, .09);
    tone(1477, .45, 'sine', i * .95 + .06, .07);
  }
}

/* ---------------- hablar (respuesta del loro) ---------------- */
async function assistantSay(reply, withTyping){
  if (!Call.on) return;
  Call.busy = true;
  if (withTyping !== false){
    setStatus('Pensando…'); typing(true);
    await wait(650 + Math.random() * 700);
    typing(false);
    if (!Call.on){ Call.busy = false; return; }
  }
  /* el Loro contesta en el idioma del usuario: si hablaste en español,
     habla en español y muestra la frase en inglés para practicar */
  let lang = reply.lang === 'es' ? 'es' : 'en';
  if (lang === 'es' && !reply.es && reply.en) lang = 'en';
  if (lang === 'en' && !reply.en && reply.es) lang = 'es';
  const spoken = lang === 'es' ? reply.es : reply.en;
  const other  = lang === 'es' ? reply.en : reply.es;
  addMsg('ai', spoken, other ? (lang === 'es' ? 'En inglés: ' + other : other) : '');
  /* el historial crece aquí (incluye el saludo): así la IA sigue el hilo */
  Call.history.push({ role:'assistant', content: (reply.teach && other) ? spoken + ' ' + other : spoken });
  trimHistory();
  if (reply.correction) showSub('Loro Loco corrige: <b>' + esc(reply.correction) + '</b>');

  setStatus('Hablando…');
  waveOn(true);
  $('#callAvatar').classList.add('speaking');
  await speakNatural(spoken, { lang });
  /* frase de la fuente: primero la explicación en español y luego la frase
     en inglés con voz natural, para que la escuches y la repitas */
  if (Call.on && reply.teach && other && lang === 'es'){
    await wait(420);
    await speakNatural(other, { lang:'en' });
    Call.srLang = 'en-US';
    if (!reply.correction) showSub('🔁 Ahora repite tú: <b>' + esc(other) + '</b>');
  }
  $('#callAvatar').classList.remove('speaking');
  waveOn(false);

  if (!Call.on){ Call.busy = false; return; }
  Call.busy = false;
  setStatus('En espera');
  listen();
}

/* ---------------- escuchar (voz del usuario) ---------------- */
function listen(){
  if (!Call.on || Call.muted || Call.busy || Call.listening) return;
  if (!SR){ $('#callType').hidden = false; setStatus('Escribe tu respuesta'); $('#callInput').focus(); return; }
  try{
    const r = new SR();
    r.lang = Call.srLang || 'en-US';
    r.interimResults = true;
    r.maxAlternatives = 3;
    r.continuous = false;
    Call.rec = r;
    let heard = '';

    r.onstart = () => {
      Call.listening = true;
      setStatus('Te escucho…');
      waveOn(true);
      $('#btnTalk').classList.add('live');
      $('#callHint').textContent = 'Habla en inglés o en español…';
    };
    r.onresult = e => {
      let t = '';
      for (let i = e.resultIndex; i < e.results.length; i++) t += e.results[i][0].transcript;
      if (e.results[e.results.length - 1].isFinal) heard = t;
    };
    r.onerror = ev => {
      Call.listening = false;
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed'){
        setStatus('Sin micrófono');
        $('#callHint').textContent = 'Activa el permiso del micrófono o escribe abajo ✍️';
        $('#callType').hidden = false;
      } else if (ev.error === 'no-speech'){
        setStatus('No te escuché');
      } else if (ev.error !== 'aborted'){
        setStatus('En espera');
        $('#callHint').textContent = 'Toca 🎙 para hablar';
      }
    };
    r.onend = () => {
      Call.listening = false;
      waveOn(false);
      $('#btnTalk').classList.remove('live');
      if (!Call.on) return;
      const t = (heard || '').trim();
      if (t){ userSaid(t); return; }
      setStatus('En espera');
      $('#callHint').textContent = 'Toca 🎙 y háblale en español o inglés · pide «enséñame una frase»';
    };
    r.start();
  }catch(e){
    Call.listening = false;
    setStatus('En espera');
    $('#callHint').textContent = 'Toca 🎙 para hablar';
  }
}
function stopListening(){
  Call.listening = false;
  try{ Call.rec && Call.rec.stop(); }catch(e){}
  waveOn(false);
  $('#btnTalk').classList.remove('live');
}

/* ---------------- lo que dice el usuario ---------------- */
async function userSaid(text){
  if (!Call.on) return;
  /* el mensaje se muestra YA, aunque el Loro siga hablando */
  addMsg('me', text, '');
  /* el micrófono se adapta al idioma del usuario para la próxima vez */
  Call.srLang = looksSpanish(text) ? 'es-ES' : 'en-US';
  showSub('');
  $('#callType').hidden = true;
  $('#callInput').value = '';

  /* espera a que el Loro termine de hablar (máx. 15 s) */
  let guard = 0;
  while (Call.busy && Call.on && guard < 75){ await wait(200); guard++; }
  if (!Call.on) return;
  Call.busy = true;
  stopListening();

  Call.turns++; S.said++; save(); renderHud();

  setStatus('Pensando…'); typing(true);
  const reply = await getReply(text);
  typing(false);
  if (!Call.on){ Call.busy = false; return; }

  Call.history.push({ role:'user', content:text });
  trimHistory();

  const xp = 6; Call.xp += xp; addXp(xp, true);
  Call.busy = false;
  await assistantSay(reply, false);
}

/* ---------------- IA gratis (con respaldo local) ---------------- */

/* ---------- la fuente de frases (data.js): traducciones oficiales ---------- */
/* Busca en las160 frases del curso si el usuario dijo una (o la contiene
   completa). Si coincide, la traducción sale de la fuente, no de la IA. */
function bankFind(text){
  const n = normalize(text);
  if (n.length < 4) return null;
  let best = null, bestSide = 'es', bestScore = 0;
  for (const it of ALL){
    for (const side of ['es','en']){
      const p = normalize(it[side]);
      if (p.length < 4) continue;
      let score = 0;
      if (n === p){
        score = 1;
      } else if (n.length > p.length && (' ' + n + ' ').includes(' ' + p + ' ')){
        /* la frase completa está dentro de lo que dijo: es una buena frase */
        score = .92 + Math.min(p.length, 60) / 1000;
      } else if (!(p.length > n.length && (' ' + p + ' ').includes(' ' + n + ' '))){
        /* parecida (errores leves). Si el usuario dijo menos que la frase
           completa, no la damos por dicha: mejor contestarle como amigo */
        score = similarity(n, p);
      }
      /* o trae pedazos de la frase: «quiero una mesa para dos» =
         «Una mesa para dos, por favor» de la fuente */
      if (score < .87 && p.split(' ').length >= 3){
        const nw = new Set(n.split(' '));
        let hitW = 0, hitBig = 0;
        for (const w of p.split(' ')){
          if (nw.has(w)){ hitW++; if (w.length >= 4) hitBig++; }
        }
        const cov = hitW / p.split(' ').length;
        if (hitW >= 3 && cov >= .55 && hitBig >= 1) score = .9 + cov * .05;
      }
      if (score > bestScore){ bestScore = score; best = it; bestSide = side; }
    }
  }
  return bestScore >= .87 ? { it: best, side: bestSide, score: bestScore } : null;
}

/* Respuesta de enseñanza: habla en el idioma del usuario, usa la frase de
   la fuente y (si es español) la dice en inglés después para que la repitas */
function teachReply(it, inEs){
  if (inEs){
    const lead = randomOf(['¡Muy bien!', '¡Exacto!', '¡Perfecto!', '¡Eso es!', '¡Genial!']);
    return { es: lead + ' «' + it.es + '» en inglés se dice:',
             en: it.en, lang: 'es', teach: true, correction: '' };
  }
  return { en: randomOf(['Nice! That is a great phrase.', 'Great! You said it well.', 'Good! Keep that one.']),
           es: 'Significa: «' + it.es + '»', lang: 'en', teach: false, correction: '' };
}

/* "enséñame / practiquemos": elige una frase de las lecciones sin terminar */
function teachRequest(text){
  if (!/ens[eé]ñ|nueva frase|otra frase|dime una frase|practiquemos|practica con|teach me|new phrase|another phrase/i.test(text)) return null;
  let pool = ALL.filter(it => {
    const d = LESSONS.find(l => l.items.indexOf(it) >= 0);
    return d && (S.lessons[d.id] || 0) < d.items.length;
  });
  if (!pool.length) pool = ALL;
  const it = randomOf(pool);
  return { es: 'Nueva frase para practicar: «' + it.es + '» en inglés se dice:',
           en: it.en, lang: 'es', teach: true, correction: '' };
}

/* La IA puede traducir a su manera: si su texto coincide con una frase del
   curso, mandamos la traducción oficial de la fuente */
function bankSync(reply){
  try{
    const m = bankFind(reply.en) || bankFind(reply.es);
    if (m){
      if (m.side === 'en') reply.es = m.it.es;
      else reply.en = m.it.en;
    }
  }catch(e){}
  return reply;
}

async function getReply(text){
  const inEs = looksSpanish(text);
  /* chistes al instante, en el idioma del usuario */
  const joke = jokeOf(text);
  if (joke) return joke;
  /* "enséñame una frase": la fuente elige una de tus lecciones */
  const ask = teachRequest(text);
  if (ask) return ask;
  /* si lo que dijo está en la fuente del curso, se enseña con su frase */
  const item = bankFind(text);
  let aiOn = false;
  try{ aiOn = !!(window.puter && puter.auth && puter.auth.isSignedIn && puter.auth.isSignedIn()); }catch(e){}
  const isQuestion = /[?¿]/.test(text);
  if (item && !(aiOn && isQuestion)) return teachReply(item.it, inEs);
  try{
    const r = await aiFetch(text, inEs);
    if (r && (r.en || r.es)) return bankSync(r);
  }catch(e){}
  if (!AI_WARNED){
    AI_WARNED = true;
    addMsg('sys', '📶 Sin IA conectada: respondo con mis respuestas de siempre. Toca 🚀 cuando quieras que piense de verdad.');
    if (!AI_OK) $('#btnAI').hidden = false;
  }
  if (item) return teachReply(item.it, inEs);
  return localReply(text, inEs);
}

/* ---------------- conectores de IA ---------------- */
function tutorPrompt(name){
  return 'Eres ' + name + ', un profesor de inglés cálido, divertido y muy natural que da clase por teléfono. ' +
    'Hablas como una persona de verdad: frases cortas (nivel A2-B1), máximo 2, con personalidad propia; ' +
    'nada de frases de manual, nada de sonar a robot. ' +
    'IDIOMA: responde SIEMPRE en el mismo idioma en que hable el usuario. ' +
    'Si te escribe en español, TODO va en español: contesta en español, explica la gramática y las correcciones en español, ' +
    'y pon la frase en inglés en la parte EN para que la practique. ' +
    'Si te escribe en inglés, responde en inglés. ' +
    'SIGUE EL HILO: reacciona a lo que acaba de decir, recuerda lo que se habló antes en esta llamada, ' +
    'haz preguntas de seguimiento sobre su tema y nunca contestes con frases genéricas ajenas a lo que habla. ' +
    'Si te piden un chiste, cuenta uno corto y ameno. No uses emojis: la respuesta se lee en voz alta. ' +
    'Formato EXACTO, sin nada más:\n' +
    'EN: <tu respuesta en inglés> | ES: <la misma respuesta en español> | CORRECCIÓN: <solo si el usuario se equivocó: la forma correcta y una explicación breve en español>\n' +
    'Ejemplo: EN: I am great, thanks! And you? | ES: ¡Estoy genial, gracias! ¿Y tú?';
}
function historyForPrompt(){
  if (!Call.history.length) return '';
  return '\n\nConversación hasta ahora:\n' + Call.history.slice(-8).map(m =>
    (m.role === 'user' ? 'Usuario: ' : nameOf() + ': ') + m.content).join('\n');
}
function trimHistory(){
  if (Call.history.length > 20) Call.history.splice(0, Call.history.length - 20);
}
function nameOf(){ return Call.avatar === 'person' ? 'Ana' : 'Loro Loco'; }

async function aiFetch(text, inEs){
  const signed = !!(window.puter && puter.auth && puter.auth.isSignedIn && puter.auth.isSignedIn());
  if (signed){
    try{ const r = await puterFetch(text, inEs); if (r && (r.en || r.es)) return r; }catch(e){}
  }
  /* Pollinations texto está bloqueado (403) y solo retrasaba la respuesta:
     si no hay IA conectada, respondemos al instante con localReply(). */
  return null;
}

/* --- 1) Puter (IA gratis, requiere conexión una vez) --- */
function loadPuter(){
  return new Promise(resolve => {
    if (window.puter) return resolve(true);
    if (window.__puterLoading) return resolve(false);
    window.__puterLoading = true;
    const s = document.createElement('script');
    s.src = 'https://js.puter.com/v2/';
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  });
}
async function puterFetch(text, inEs){
  const ready = await loadPuter();
  if (!ready || !window.puter) return null;
  if (!puter.auth.isSignedIn()) return null;

  /* mensajes con historial real: la IA ve toda la conversación y sigue el hilo */
  const messages = [{ role:'system', content: tutorPrompt(nameOf()) }]
    .concat(Call.history, [{ role:'user', content:text }]);
  const plainPrompt = tutorPrompt(nameOf()) + historyForPrompt() +
    '\n\nAhora el usuario dice: ' + text + '\n\nTu respuesta (formato EN | ES):';

  const job = Promise.resolve()
    .then(() => puter.ai.chat(messages))
    .catch(() => puter.ai.chat(plainPrompt))
    .then(resp => {
      if (!resp) return null;
      if (typeof resp === 'string') return resp;
      if (resp.message && typeof resp.message.content === 'string') return resp.message.content;
      if (resp.message && Array.isArray(resp.message.content)){
        return resp.message.content.map(c => (typeof c === 'string' ? c : c.text || '')).join('');
      }
      if (typeof resp.text === 'function') return '';
      return null;
    });
  const winner = await Promise.race([
    job,
    wait(18000).then(() => null)
  ]);
  if (!winner) return null;
  AI_OK = true; hideAiBanner();
  return parseReply(winner, inEs);
}

/* --- 2) Pollinations (gratis sin clave; a veces bloqueado) --- */
async function pollinationsFetch(text){
  /* Desactivado: text.pollinations.ai devuelve 403 (Turnstile) y solo
     añadía 8 s de espera y un error en consola en cada respuesta.
     Se conserva la función por si el servicio vuelve a funcionar. */
  return null;
}

/* Detecta si un texto está en español (acentos, ñ o palabras típicas).
   Aciertos cortos y comunes bastan; las palabras genéricas solas no cuentan
   para no confundir inglés con español por casualidad. */
const ES_SHORT = new Set((
  'hola adios buenos buenas dias tardes noches gracias estoy estas estan eres soy ' +
  'tengo tiene quiero quieres necesito necesitas puedo puedes puede llamo llamas llamar ' +
  'gusta gustaria chiste broma aprender ingles frase frases hablas hablar dices dice decir ' +
  'significa donde quien cuando hora hoy manana despues antes tambien siempre nunca ahora ' +
  'mejor peor feliz cansado cansada triste aburrido bien mal muy pero para como esta del ' +
  'porque ayuda dificil entiendo entiendes practicar hacer haces sabes estamos vamos ' +
  'tenemos cuenta dime que'
).split(' '));
function looksSpanish(s){
  s = String(s || '');
  if (/[ñ¿¡]/.test(s) || /[áéíóúü]/i.test(s)) return true;   // acento o ñ: español seguro
  const words = s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z]+/g) || [];
  let hit = 0;
  for (const w of words) if (ES_SHORT.has(w)) hit++;
  if (!hit) return false;
  if (words.includes('por') && words.includes('favor')) return true;
  return hit >= 2 || words.length <= 6;
}

/* Respuesta de la IA: formato etiquetado EN: … | ES: … | CORRECCIÓN: …
   Si el modelo no hace caso, se deduce el idioma de cada parte. */
function parseReply(txt, inEs){
  let t = String(txt).trim().replace(/^["'`]+|["'`]+$/g, '').replace(/\*\*/g, '');
  t = t.replace(/\s*\n\s*/g, ' | ').replace(/\s*\|\s*\|\s*/g, ' | ');
  const grab = lab => {
    const m = t.match(new RegExp('(?:^|\\|)\\s*(?:' + lab + ')\\s*:\\s*([^|]+)', 'i'));
    return m ? m[1].trim() : '';
  };
  let en = grab('EN'), es = grab('ES'), cor = grab('CORRECCI[OÓ]N|CORRECT');

  if (!en && !es){
    /* sin etiquetas: clasificamos cada trozo por su idioma */
    const parts = t.split(/\s*\|\s*/).map(p => p.trim()).filter(Boolean);
    en = ''; es = ''; cor = '';
    for (const c of (parts.length ? parts : [t])){
      if (/^(correcci[oó]n|correct|corregido)\s*:/i.test(c)){
        if (!cor) cor = c.replace(/^(correcci[oó]n|correct|corregido)\s*:\s*/i, '').trim();
        continue;
      }
      const sp = looksSpanish(c);
      if (sp){ if (!es) es = c; else if (!en) en = c; }
      else { if (!en) en = c; else if (!es) es = c; }
    }
    if (en && es && looksSpanish(en) && !looksSpanish(es)){ const sw = en; en = es; es = sw; }
  }

  en = en.replace(/^(english|en)\s*:\s*/i, '').trim();
  es = es.replace(/^(español|es|spanish)\s*:\s*/i, '').trim();
  cor = cor.replace(/^(correcci[oó]n|correct|corregido)\s*:\s*/i, '').trim();
  if (cor && looksSpanish(cor) && !/[a-z]{4,}/i.test(cor)) cor = '';
  /* un solo idioma devuelto: lo dejamos en su campo natural */
  if (!es && en && looksSpanish(en)){ es = en; en = ''; }
  if (!en && es && !looksSpanish(es)){ en = es; es = ''; }
  return { en, es, correction: cor, lang: inEs ? 'es' : 'en' };
}

/* chistes: se cuentan al instante, en el idioma del usuario */
function jokeOf(text){
  if (!/chiste|broma|graci[ae]|joke|funny|hazme re[ií]r/i.test(text)) return null;
  const j = randomOf(JOKES);
  return { en:j.en, es:j.es, correction:'', lang: looksSpanish(text) ? 'es' : 'en' };
}

/* respaldo sin internet: respuestas locales con personalidad */
function localReply(text, inEs){
  if (inEs){
    const hit = FREE_REPLIES_ES.find(r => r.test.test(text)) || FREE_REPLIES.find(r => r.test.test(text));
    if (hit) return { en:hit.say, es:hit.es, correction:'', lang:'es' };
    const fb = randomOf(FREE_FALLBACKS_ES);
    return { en:fb.say, es:fb.es, correction:'', lang:'es' };
  }
  const hit = FREE_REPLIES.find(r => r.test.test(text));
  if (hit) return { en:hit.say, es:hit.es, correction:'', lang:'en' };
  if (/\?$/.test(text.trim())) return { en:'Good question! Tell me a little more, please.', es:'¡Buena pregunta! Cuéntame un poco más, por favor.', correction:'', lang:'en' };
  if (randomOf([true, false])) return { en:'I see! Keep going, your English is getting better.', es:'¡Ya veo! Sigue así, tu inglés está mejorando.', correction:'', lang:'en' };
  if (randomOf([true, false])) return { en:'Nice! Now say a longer sentence with two ideas.', es:'¡Bien! Ahora di una frase más larga con dos ideas.', correction:'', lang:'en' };
  return { en:'Hmm, interesting! Can you say that again in another way?', es:'¡Interesante! ¿Puedes decirlo de otra manera?', correction:'', lang:'en' };
}

/* ---------------- controles ---------------- */
$('#btnEnd').addEventListener('click', closeCall);
$('#btnEndTop').addEventListener('click', closeCall);

$('#btnTalk').addEventListener('click', () => {
  if (!Call.on) return;
  if (Call.busy){ $('#callHint').textContent = 'Loro Loco está hablando… esperá un segundo'; return; }
  if (Call.listening){
    stopListening();
    Call.muted = true;
    setStatus('Silencio');
    $('#callHint').textContent = 'Micrófono en pausa — toca 🎙 otra vez';
    return;
  }
  Call.muted = false;
  listen();
});

$('#btnSwap').addEventListener('click', () => {
  if (!Call.on) return;
  Call.avatar = Call.avatar === 'loro' ? 'person' : 'loro';
  $('#faceParrot').hidden = Call.avatar !== 'loro';
  $('#facePerson').hidden = Call.avatar === 'loro';
  $('#callName').innerHTML = Call.avatar === 'loro'
    ? '🦜 Loro Loco <small>tu profesor de inglés</small>'
    : '👩‍💼 Ana <small>profesora de IA</small>';
  sfx.pop();
});

$('#callType').addEventListener('submit', e => {
  e.preventDefault();
  const v = $('#callInput').value.trim();
  if (!v) return;
  /* no descartamos si el Loro sigue hablando: userSaid() espera a que termine */
  $('#callInput').value = '';
  userSaid(v);
});

$('#callName').innerHTML = '🦜 Loro Loco <small>tu profesor de inglés</small>';

/* ---------------- conectar la IA gratis (Puter) ---------------- */
$('#btnAI').addEventListener('click', async () => {
  const btn = $('#btnAI');
  btn.disabled = true;

  /* 1) lanza la ventana YA (con el gesto del toque recién) para que el
        navegador no la bloquee */
  try{ if (window.puter && puter.auth) puter.auth.signIn().catch(() => {}); }catch(e){}

  /* 2) si la librería aún no cargaba, cárgala */
  const ok = await loadPuter();
  if (!ok || !window.puter){
    btn.disabled = false;
    toast('No pude cargar la IA. Revisa tu internet 📶', true);
    return;
  }
  try{
    if (puter.auth.isSignedIn()){
      AI_OK = true; hideAiBanner();
      toast('IA conectada ✅'); sfx.good();
      return;
    }
    puter.auth.signIn().catch(() => {});
  }catch(e){}

  setStatus('Conectando IA…');
  btn.innerHTML = '⏳ Se abrió una ventana: crea tu cuenta gratis y toca <b>Continue</b>';

  let n = 0;
  const iv = setInterval(() => {
    n++;
    let signed = false;
    try{ signed = !!(window.puter && puter.auth.isSignedIn()); }catch(e){}
    if (signed){
      clearInterval(iv); AI_OK = true; hideAiBanner();
      toast('✅ IA conectada: Loro Loco ahora te responde de verdad'); sfx.good();
      setStatus('En espera');
    } else if (n >= 60){
      clearInterval(iv);
      btn.disabled = false;
      btn.innerHTML = '🚀 Reintentar conexión <small>permite las ventanas emergentes</small>';
      setStatus('En espera');
      toast('No se completó el acceso. Vuelve a tocar 🚀', true);
    }
  }, 1000);
});
