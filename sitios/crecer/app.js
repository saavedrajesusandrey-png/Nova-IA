/* ============================================================
   Crece — panel de crecimiento real
   Todo se guarda en localStorage (solo en este navegador).
   ============================================================ */
(() => {
"use strict";

/* ---------------- constantes ---------------- */
const KEY = "crece.v1";
const KEY_YT = "crece.ytkey";
const RUTA_DATOS = "crecer/crece-datos.json";   // junto a esta página, si usas Iniciar-servidor.bat

const REDES = {
  instagram: { nombre: "Instagram", color: "#E1306C", emo: "📷" },
  tiktok:    { nombre: "TikTok",    color: "#00F2EA", emo: "🎵" },
  facebook:  { nombre: "Facebook",  color: "#1877F2", emo: "👍" },
  youtube:   { nombre: "YouTube",   color: "#FF0033", emo: "▶️" },
  twitch:    { nombre: "Twitch",    color: "#9146FF", emo: "📺" },
  x:         { nombre: "X",         color: "#4A4A55", emo: "𝕏" },
  otro:      { nombre: "Otra",      color: "#7c5cff", emo: "🌐" },
};

const CHECKS_HOY = [
  "Publica 1 pieza de contenido",
  "Responde todos los comentarios (15 min)",
  "Comenta con valor en 5 cuentas de tu nicho",
  "Manda 1 mensaje o propón 1 colaboración",
  "Revisa tus métricas de la semana (5 min)",
];

const REGLAS = [
  "<b>Los seguidores fake no sirven:</b> no interactúan, el algoritmo los detecta y te bajan el alcance. Cero.",
  "<b>Constancia &gt; perfección:</b> 3-5 publicaciones por semana ganan a 1 publicación perfecta al mes.",
  "<b>Los primeros 2 segundos deciden todo:</b> enseña el resultado antes de presentarte.",
  "<b>Comenta en tu nicho:</b> 10 comentarios con valor al día traen más audiencia que cualquier bot.",
  "<b>Responde rápido:</b> la primera hora es cuando el algoritmo decide si enseñar tu contenido.",
  "<b>Repite lo que funciona:</b> si algo dio bien, hazle continuación en los 3 días siguientes.",
  "<b>Mide cada semana:</b> lo que no se mide, no mejora. Tu panel existe para eso.",
];

const TIPS = [
  "Cierra con una pregunta para activar los comentarios.",
  "Primeros 2 segundos con el resultado: engancha antes de explicar.",
  "Subtítulos siempre: el 85% ve sin sonido.",
  "Publica a la hora que marca tu heatmap, no a la que te apetece.",
  "Responde todos los comentarios en la primera hora.",
  "3 hashtags de nicho rinden mejor que 30 genéricos.",
  "Guarda el dato clave para el final: sube la retención.",
  "Un solo mensaje por publicación: si explicas dos cosas, no explicas nada.",
  "Mira cuándo abandonan el video: ahí está tu verdadero guion.",
  "Reutiliza tu mejor idea en otro formato: short → carrusel → historia.",
];

const IDEAS = {
  general: [
    "Cuenta algo real de tu día en 30 segundos, sin guion",
    "Tutorial corto de algo que sabes hacer bien",
    "Tu opinión sobre lo que se está hablando en tu tema",
    "Segunda parte de tu mejor publicación",
    "Colaboración o dueto con alguien de tu nicho",
    "Un antes/después o proceso paso a paso",
    "Pregunta que dé para comentar (encuesta rápida)",
    "Reacciona a tus propios videos viejos",
  ],
  gaming: [
    "El mejor momento de tu partida en 30 segundos",
    "3 trucos que casi nadie sabe del juego que juegas",
    "Tu peor error y lo que aprendiste de él",
    "Reto imposible: intento único, sin editar",
    "Tu progreso de hace 1 mes vs el de hoy",
    "Tier list: clasifica los personajes del juego",
    "Lee los mejores comentarios de tu último video",
    "Directo corto con una meta clara y complétala",
  ],
  cocina: [
    "Receta en 60 segundos con los pasos esenciales",
    "3 ingredientes, 1 plato: cocina con lo que hay en casa",
    "El error que todos cometen al hacer tu plato",
    "Plato real vs foto: la expectativa y la realidad",
    "Versión barata vs versión cara, a ciegas",
    "La receta más pedida en tus comentarios, hecha",
    "Meal prep de una semana en un video",
    "Transforma tus sobras en otra receta",
  ],
  fitness: [
    "Rutina de 4 minutos para hacer en casa",
    "Corrige 3 errores comunes en tu ejercicio estrella",
    "Tu progreso de 30 días en números o fotos",
    "Desmonta un mito de tu disciplina",
    "El calentamiento que nadie hace y evita lesiones",
    "Responde la pregunta que más llega a tus DMs",
    "3 alimentos que sí ayudan (y 2 que no)",
    "Reto de 7 días: acompaña a tu audiencia",
  ],
  musica: [
    "Cover de 30 segundos del coro de una canción",
    "Cómo grabas tu voz o instrumento en casa",
    "Improvisación sobre un loop que hiciste",
    "Versión acústica vs versión producida",
    "Detrás de escena de tu última canción",
    "Responde a un sonido viral con tu estilo",
    "El error de técnica más común en tu instrumento",
    "Toca lo que te pidan en los comentarios",
  ],
  humor: [
    "Sketch de 20 segundos sobre algo que te pasó",
    "Reacciona a lo más raro de tu contenido viejo",
    "Doble personaje: tú vs tú en otra situación",
    "Parodia de algo que todos reconocen al instante",
    "Chiste con el formato «yo cuando…»",
    "Doblaje gracioso a una escena conocida",
    "Responde un comentario en serio y termina en chiste",
    "Trend actual con tu giro personal",
  ],
  educacion: [
    "Explica un concepto difícil en 45 segundos",
    "3 datos que parecen falsos y son ciertos",
    "El error clásico de tu tema y cómo evitarlo",
    "Qué sabías hace 1 mes que hoy no sabías",
    "Responde la pregunta más básica sin rodeos",
    "Desmonta un mito de tu área",
    "Mini clase: 1 tema, 3 puntos, 1 ejemplo",
    "Quiz rápido: contesta en los comentarios",
  ],
  moda: [
    "Outfit del día con 3 prendas de un mismo color",
    "Cómo combinar la prenda difícil sin fallar",
    "Barato vs caro: ¿se nota la diferencia?",
    "3 looks con la misma prenda base",
    "Responde: ¿esto se usa o no se usa?",
    "Detrás de cómo eliges qué ponerte",
    "Transformación con maquillaje en tiempo real",
    "Los 3 errores de color que cometen todos",
  ],
  tech: [
    "3 ajustes que hacen tu equipo más rápido",
    "La app o herramienta que te ahorra horas",
    "Mito tecnológico desmentido en 40 segundos",
    "Lo que nadie te cuenta antes de comprar eso",
    "Antes/después con y sin el truco",
    "Tu setup real, sin adornos",
    "Comparativa: ¿vale la pena o es humo?",
    "Tutorial del paso que todos se saltan",
  ],
  viajes: [
    "Cuánto gastaste realmente en ese destino",
    "3 lugares turísticos que no valen la pena",
    "Tu ruta perfecta en esa ciudad en 60 segundos",
    "Errores que cometiste viajando y cómo evitarlos",
    "La foto turística vs lo que hay al lado",
    "Comida local probada sin filtros",
    "Cómo viajar barato: 3 trucos concretos",
    "Lo mejor y gratis de ese lugar",
  ],
  negocios: [
    "Cuánto ganaste y gastaste este mes, en números",
    "3 errores que te costaron dinero",
    "Paso a paso de tu primer ingreso",
    "Mito de los negocios rápidos, desmentido",
    "¿Cuánto necesitas para empezar? Respuesta directa",
    "Antes/después de un proyecto tuyo",
    "Herramienta gratis que te ahorra tiempo",
    "La pregunta que más te hacen en tus DMs",
  ],
};

const NICHOS = {
  general:"General", gaming:"Gaming", cocina:"Cocina / recetas", fitness:"Fitness / salud",
  musica:"Música", humor:"Humor / entretenimiento", educacion:"Educación", moda:"Moda / belleza",
  tech:"Tecnología", viajes:"Viajes", negocios:"Negocios / finanzas",
};

/* ---------------- estado ---------------- */
const defecto = () => ({
  v: 1,
  perfil: { meta: 50, nicho: "general" },
  cuentas: [],
  snapshots: {},   // "YYYY-MM-DD" -> { idCuenta: seguidores }
  posts: [],
  checks: {},      // "YYYY-MM-DD" -> [0,1,2]
  seed: 0,
  streak: { last: "", count: 0 },
});

let state = cargar();

function normalizar(d) {
  return Object.assign(defecto(), d, {
    perfil: Object.assign(defecto().perfil, d.perfil || {}),
    streak: Object.assign({ last: "", count: 0 }, d.streak || {}),
  });
}

function cargar() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defecto();
    const d = JSON.parse(raw);
    return normalizar(d);
  } catch (e) { return defecto(); }
}

/* --- guardado doble: navegador + archivo real (si hay servidor local) --- */
let apiOk = false, apiTimer = 0;

function guardar() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { toast("No se pudo guardar (almacenamiento lleno)", true); }
  programarGuardadoArchivo();
}

function programarGuardadoArchivo() {
  if (!apiOk) return;
  clearTimeout(apiTimer);
  apiTimer = setTimeout(() => {
    fetch("/api/file", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: RUTA_DATOS, content: JSON.stringify(state, null, 2) }),
    }).catch(() => {});
  }, 500);
}

/** Devuelve true si hay datos remotos que deban reemplazar el estado. */
async function cargarRemoto() {
  try {
    const ping = await fetch("/api/ping");
    if (!ping.ok) return false;
    const p = await ping.json();
    if (!p || !p.workspace) return false;
    apiOk = true;
    const r = await fetch("/api/file?path=" + encodeURIComponent(RUTA_DATOS), { cache: "no-store" });
    if (!r.ok) return false;
    const d = await r.json();
    if (d && typeof d.content === "string" && d.content.trim()) {
      const s = JSON.parse(d.content);
      if (s && Array.isArray(s.cuentas)) { state = normalizar(s); return true; }
    }
  } catch (e) { apiOk = false; }
  return false;
}

/* ---------------- utilidades ---------------- */
const $  = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];
const nf = new Intl.NumberFormat("es-ES");
const nfc = new Intl.NumberFormat("es-ES", { notation: "compact", maximumFractionDigits: 1 });
const fmt = n => (n === null || n === undefined || isNaN(n)) ? "—" : nf.format(Math.round(n));
const compact = n => (n === null || n === undefined || isNaN(n)) ? "—" : nfc.format(n);

const hoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
};
const sumarDias = (fecha, n) => {
  const [y, m, d] = fecha.split("-").map(Number);
  const dt = new Date(y, m - 1, d + n);
  return `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,"0")}-${String(dt.getDate()).padStart(2,"0")}`;
};
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c =>
  ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));

const fechaLarga = f => {
  const d = new Date(f.length === 10 ? f + "T12:00" : f);
  if (isNaN(d)) return f;
  return d.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
};
const fechaHora = f => {
  const d = new Date(f);
  if (isNaN(d)) return f;
  return d.toLocaleDateString("es-ES", { day: "numeric", month: "short" }) + " · " +
         d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
};
const aLocalInput = iso => {           // ISO UTC -> valor para <input type="datetime-local">
  const d = new Date(iso);
  const p = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

let toastT;
function toast(msg, err = false) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.toggle("err", err);
  el.classList.add("ver");
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove("ver"), 3200);
}

/* ---------------- cálculos ---------------- */
const totalVivo = () => state.cuentas.reduce((s, c) => s + (Number(c.seguidores) || 0), 0);
const totalEn   = f => Object.values(state.snapshots[f] || {}).reduce((s, n) => s + (Number(n) || 0), 0);

function serieCrecimiento(dias) {
  const fechas = Object.keys(state.snapshots).sort();
  let pts = fechas.map(f => ({ f, v: totalEn(f) }));
  const limite = dias ? sumarDias(hoy(), -dias) : null;
  if (limite) pts = pts.filter(p => p.f >= limite);
  if (state.cuentas.length && (!pts.length || pts[pts.length - 1].f !== hoy())) {
    if (!limite || hoy() >= limite) pts.push({ f: hoy(), v: totalVivo(), hoy: true });
  }
  return pts;
}

function crecimiento(dias) {
  const actual = totalVivo();
  if (!state.cuentas.length) return null;
  const fechas = Object.keys(state.snapshots).sort();
  const objetivo = sumarDias(hoy(), -dias);
  let base = null;
  for (const f of fechas) if (f <= objetivo) base = totalEn(f);
  if (base === null && fechas.length) base = totalEn(fechas[0]);
  if (base === null) return null;
  return actual - base;
}

const engagementDe = p => {
  const v = Number(p.vistas) || 0;
  const inter = (Number(p.likes)||0) + (Number(p.comentarios)||0) + (Number(p.compartidos)||0);
  if (v > 0) return (inter / v) * 100;
  if (inter > 0 && state.cuentas.length) {
    const c = state.cuentas.find(c => c.id === p.cuenta);
    if (c && c.seguidores > 0) return (inter / c.seguidores) * 100;
  }
  return null;
};
const promedioEngagement = () => {
  const vals = state.posts.map(engagementDe).filter(v => v !== null);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
};
const postsEn = dias => {
  const desde = sumarDias(hoy(), -dias);
  return state.posts.filter(p => (p.fecha || "").slice(0, 10) >= desde);
};

/* ---------------- pestañas ---------------- */
function irA(tab) {
  $$(".tab").forEach(b => b.classList.toggle("activo", b.dataset.tab === tab));
  $$(".vista").forEach(v => v.classList.toggle("activa", v.id === tab));
  window.scrollTo({ top: 0, behavior: "smooth" });
  if (tab === "panel") dibujarGrafica(true);
}

/* ============================================================
   PANEL
   ============================================================ */
function renderPanel() {
  const t = totalVivo();
  const c7 = crecimiento(7);
  const eng = promedioEngagement();

  $("#kpiSeguidores").textContent = compact(t);
  const kC = $("#kpiCrecimiento");
  if (c7 === null) { kC.textContent = "—"; kC.className = ""; }
  else { kC.textContent = (c7 > 0 ? "+" : "") + compact(c7); kC.className = c7 >= 0 ? "sube" : "baja"; }
  $("#kpiPosts").textContent = fmt(state.posts.length);
  $("#kpiEngagement").textContent = eng === null ? "—" : eng.toFixed(1).replace(".", ",") + "%";

  // saludo
  const h = new Date().getHours();
  const saludo = h < 6 ? "Buenas noches" : h < 13 ? "Buenos días" : h < 20 ? "Buenas tardes" : "Buenas noches";
  $("#saludoTexto").textContent = `${saludo} 👋`;
  let sub;
  if (!state.cuentas.length) sub = "Añade tu primera cuenta para empezar a medir tu crecimiento real.";
  else if (c7 === null) sub = `Tienes ${fmt(state.cuentas.length)} cuenta(s) conectada(s). Guarda un snapshot hoy y mañana empieza la curva.`;
  else if (c7 > 0) sub = `+${fmt(c7)} seguidores en 7 días. Sigue así y no toques nada fake.`;
  else if (c7 === 0) sub = "Sin cambios en 7 días. Es el momento de publicar y medir.";
  else sub = `${fmt(c7)} seguidores en 7 días. Revisa tu plan: constancia primero.`;
  $("#saludoSub").textContent = sub;

  renderCuentasPanel();
  renderScore();
  renderInsights();
  renderGrafica();
}

function renderCuentasPanel() {
  const box = $("#listaCuentasPanel");
  if (!state.cuentas.length) {
    box.innerHTML = `<p class="vacio">Sin cuentas todavía. Conecta YouTube con tu clave de la API oficial o registra tus números a mano.</p>`;
    return;
  }
  box.innerHTML = state.cuentas.map(cuentaHTML).join("");
  bindCuentas(box);
}

function cuentaHTML(c) {
  const red = REDES[c.red] || REDES.otro;
  const delta = delta7(c.id);
  const deltaTxt = delta === null ? "sin historial"
    : (delta > 0 ? `+${fmt(delta)}` : fmt(delta)) + " en 7 días";
  return `
  <div class="cuenta" data-id="${c.id}">
    <span class="cuenta-logo" style="background:${red.color}">${red.emo}</span>
    <div class="cuenta-info">
      <b>${esc(c.usuario)}</b>
      <small>${red.nombre}${c.vistas ? ` · ${compact(c.vistas)} vistas` : ""}</small>
    </div>
    <div class="cuenta-num">
      <b>${fmt(c.seguidores)}</b>
      <small>${deltaTxt}</small>
    </div>
    <div class="cuenta-acciones">
      <button class="btn btn-mini" data-act="act" title="Actualizar número de seguidores">🔄 Actualizar</button>
      ${c.red === "youtube" && c.channelId ? `<button class="btn btn-mini" data-act="sync" title="Volver a leer el canal">⬇ Sincronizar</button>` : ""}
      <button class="btn btn-mini btn-peligro" data-act="del" title="Eliminar">🗑</button>
    </div>
  </div>`;
}

function delta7(id) {
  const fechas = Object.keys(state.snapshots).sort();
  const objetivo = sumarDias(hoy(), -7);
  let base = null;
  for (const f of fechas) if (f <= objetivo && state.snapshots[f][id] !== undefined) base = state.snapshots[f][id];
  const c = state.cuentas.find(c => c.id === id);
  if (base === null || !c) return null;
  return (Number(c.seguidores) || 0) - base;
}

function bindCuentas(box) {
  $$(".cuenta", box).forEach(el => {
    const id = el.dataset.id;
    $$("button", el).forEach(b => b.addEventListener("click", () => {
      const act = b.dataset.act;
      const c = state.cuentas.find(x => x.id === id);
      if (!c) return;
      if (act === "del") {
        if (!confirm(`¿Eliminar ${c.usuario} y sus datos de la curva?`)) return;
        state.cuentas = state.cuentas.filter(x => x.id !== id);
        state.posts = state.posts.filter(p => p.cuenta !== id);
        Object.values(state.snapshots).forEach(s => delete s[id]);
        guardar(); renderTodo(); toast("Cuenta eliminada");
      } else if (act === "act") {
        const v = prompt(`Seguidores actuales de ${c.usuario}:`, c.seguidores);
        if (v === null) return;
        const n = Math.max(0, Math.floor(Number(v) || 0));
        c.seguidores = n;
        snapshot(true);
        guardar(); renderTodo(); toast(`${c.usuario}: ${fmt(n)} seguidores`);
      } else if (act === "sync") {
        sincronizarYt(c);
      }
    }));
  });
}

/* ---------------- puntaje ---------------- */
function calcularScore() {
  const meta = Math.max(1, Number(state.perfil.meta) || 50);
  const c7 = crecimiento(7);
  let crecimientoPts = 0;
  if (c7 !== null) crecimientoPts = Math.max(0, Math.min(40, Math.round((c7 / meta) * 40)));
  const p7 = postsEn(7).length;
  const consistenciaPts = Math.min(30, Math.round((p7 / 3) * 30));
  const eng = promedioEngagement();
  const engagementPts = eng === null ? 0 : Math.min(30, Math.round((eng / 5) * 30));
  const total = crecimientoPts + consistenciaPts + engagementPts;
  return { total, crecimientoPts, consistenciaPts, engagementPts, p7, eng, c7 };
}

function renderScore() {
  const s = calcularScore();
  $("#scoreValor").textContent = s.total;
  const deg = (s.total / 100) * 360;
  $("#scoreAnillo").style.background =
    `conic-gradient(var(--acento) 0deg, var(--acento-2) ${deg * .55}deg, rgba(255,255,255,.08) ${deg}deg)`;
  const nota = s.total >= 80 ? "Excelente" : s.total >= 60 ? "Bien" : s.total >= 40 ? "Mejorable" : "Empezando";
  $("#scoreNota").textContent = nota;
  $("#scoreDetalles").innerHTML = `
    <li>Crecimiento (40) <b>${s.crecimientoPts}</b></li>
    <li>Constancia (30) <b>${s.consistenciaPts}</b></li>
    <li>Engagement (30) <b>${s.engagementPts}</b></li>`;
  const orden = [
    [s.crecimientoPts, 40, `Todavía no hay crecimiento medible. Guarda snapshots a diario durante una semana.`],
    [s.consistenciaPts, 30, `Publicaste ${s.p7} vez/veces esta semana. Sube a 3-5 para despegar.`],
    [s.engagementPts, 30, `Tu engagement es ${s.eng === null ? "bajo" : s.eng.toFixed(1).replace(".",",") + "%"}: pide opinión al final y responde rápido.`],
  ].sort((a, b) => (a[0] / a[1]) - (b[0] / b[1]));
  $("#scoreConsejo").textContent = orden[0][2];
}

/* ---------------- insights ---------------- */
function renderInsights() {
  const out = [];
  const posts = state.posts;

  if (posts.length >= 3) {
    const mejor = mejorMomento();
    if (mejor) out.push({ i: "⏰", h: `Tu mejor momento: <b>${mejor.dia}</b> a las <b>${mejor.hora}h</b>. Ahí tus publicaciones rinden más (engagement medio ${mejor.er.toFixed(1).replace(".",",")}%).` });
  }
  if (posts.length >= 2) {
    const mejorPost = [...posts].filter(p => engagementDe(p) !== null)
      .sort((a, b) => engagementDe(b) - engagementDe(a))[0];
    if (mejorPost) out.push({ i: "🏆", h: `Tu mejor contenido: <b>«${esc(mejorPost.titulo)}»</b> con ${engagementDe(mejorPost).toFixed(1).replace(".",",")}% de engagement. Hazle continuación.` });

    const porFormato = {};
    posts.forEach(p => {
      const e = engagementDe(p);
      if (e === null) return;
      (porFormato[p.formato] ||= []).push(e);
    });
    const entradas = Object.entries(porFormato).map(([k, v]) => [k, v.reduce((a,b)=>a+b,0)/v.length]);
    if (entradas.length >= 2) {
      entradas.sort((a, b) => b[1] - a[1]);
      const mejor = entradas[0], peor = entradas[entradas.length - 1];
      out.push({ i: "🎬", h: `El formato <b>${NOMBRE_FORMATO[mejor[0]] || mejor[0]}</b> te da ${mejor[1].toFixed(1).replace(".",",")}% de engagement frente a ${peor[1].toFixed(1).replace(".",",")}% de <b>${NOMBRE_FORMATO[peor[0]] || peor[0]}</b>. Repite el que gana.` });
    }
  }

  const c7 = crecimiento(7);
  if (c7 !== null) {
    const meta = Math.max(1, Number(state.perfil.meta) || 50);
    if (c7 > 0) {
      const dias = Math.max(1, Math.ceil((totalVivo() * 0.1) / (c7 / 7)));
      out.push({ i: "📈", h: `Vas <b>+${fmt(c7)}</b> seguidores en 7 días. Al ritmo actual ganarías ~${fmt(c7)} por semana (${((c7/meta)*100).toFixed(0)}% de tu meta).` });
      void dias;
    } else if (c7 === 0) {
      out.push({ i: "🧊", h: `<b>Cero crecimiento en 7 días.</b> La receta: 3 publicaciones + 10 comentarios diarios en tu nicho.` });
    } else {
      out.push({ i: "📉", h: `Perdiste <b>${fmt(Math.abs(c7))}</b> seguidores. Normal tras purgas de cuentas falsas: enfócate en contenido, no en número.` });
    }
  }
  const p7 = postsEn(7).length;
  out.push({ i: "🗓", h: p7 === 0 ? `Esta semana no has publicado. Empieza con <b>1 pieza hoy</b>: el algoritmo premia la constancia.` :
    `Esta semana publicaste <b>${p7}</b> ${p7 === 1 ? "vez" : "veces"}. Lo ideal son 3-5.` });

  $("#insightsPanel").innerHTML = out.slice(0, 5).map(x =>
    `<div class="insight"><i>${x.i}</i><div>${x.h}</div></div>`).join("");
}

const NOMBRE_FORMATO = {
  short: "Short / Reel / TikTok", largo: "Video largo", imagen: "Imagen / carrusel",
  historia: "Historia", directo: "Directo",
};
const DIAS = ["Lunes","Martes","Miércoles","Jueves","Viernes","Sábado","Domingo"];

function mejorMomento() {
  const buckets = {}; // "d.h" -> {er:sum, n}
  state.posts.forEach(p => {
    const d = new Date(p.fecha);
    if (isNaN(d)) return;
    const e = engagementDe(p);
    const key = `${(d.getDay() + 6) % 7}.${Math.floor(d.getHours() / 2)}`;
    (buckets[key] ||= { sum: 0, n: 0 });
    buckets[key].sum += (e || 0); buckets[key].n++;
  });
  let mejor = null;
  Object.entries(buckets).forEach(([k, v]) => {
    if (v.n < 1) return;
    const er = v.sum / v.n;
    if (!mejor || er > mejor.er) mejor = { er, n: v.n, ...k2obj(k) };
  });
  return mejor;
}
const k2obj = k => {
  const [d, h] = k.split(".").map(Number);
  return { dia: DIAS[d], hora: String(h * 2).padStart(2, "0") + ":00", d, h };
};

/* ============================================================
   GRÁFICA
   ============================================================ */
let rangoGrafica = 30, puntosGrafica = [], hoverGrafica = -1, animGrafica = 0, animReq = 0;

function renderGrafica() {
  puntosGrafica = serieCrecimiento(rangoGrafica);
  const vacio = $("#graficaVacio");
  const hay = puntosGrafica.length >= 2;
  vacio.style.display = hay ? "none" : "block";
  $("#grafica").style.display = hay ? "block" : "none";
  if (!hay) {
    $("#leyendaGrafica").innerHTML = "";
    return;
  }
  dibujarGrafica(true);
}

function dibujarGrafica(animar = false) {
  const canvas = $("#grafica");
  if (!canvas || !puntosGrafica.length || puntosGrafica.length < 2) return;
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || canvas.parentElement.clientWidth;
  const h = 240;
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const pad = { t: 18, r: 14, b: 26, l: 44 };
  const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
  const vals = puntosGrafica.map(p => p.v);
  let min = Math.min(...vals), max = Math.max(...vals);
  if (min === max) { min -= Math.max(1, max * 0.02); max += Math.max(1, max * 0.02); }
  const margen = (max - min) * 0.12;
  min -= margen; max += margen;

  const X = i => pad.l + (iw * i) / (puntosGrafica.length - 1);
  const Y = v => pad.t + ih - ((v - min) / (max - min)) * ih;

  // rejilla + etiquetas Y
  ctx.font = "11px system-ui, sans-serif";
  ctx.textBaseline = "middle";
  for (let i = 0; i <= 4; i++) {
    const y = pad.t + (ih * i) / 4;
    ctx.strokeStyle = "rgba(255,255,255,.07)";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
    const v = max - ((max - min) * i) / 4;
    ctx.fillStyle = "rgba(154,160,181,.85)";
    ctx.textAlign = "right";
    ctx.fillText(compact(v), pad.l - 8, y);
  }

  // etiquetas X (primera, mitad, última)
  ctx.textAlign = "center"; ctx.textBaseline = "top";
  const idxs = [0, Math.floor((puntosGrafica.length - 1) / 2), puntosGrafica.length - 1];
  [...new Set(idxs)].forEach(i => {
    ctx.fillStyle = "rgba(154,160,181,.85)";
    ctx.fillText(fechaLarga(puntosGrafica[i].f), X(i), h - pad.b + 8);
  });

  const prog = animar ? animGrafica : 1;
  const hasta = Math.max(1, Math.ceil((puntosGrafica.length - 1) * prog));

  // área
  ctx.save();
  ctx.beginPath();
  ctx.rect(pad.l - 2, 0, iw + 4, h);
  ctx.clip();
  ctx.beginPath();
  ctx.moveTo(X(0), Y(puntosGrafica[0].v));
  for (let i = 1; i <= hasta; i++) ctx.lineTo(X(i), Y(puntosGrafica[i].v));
  const grad = ctx.createLinearGradient(0, pad.t, 0, h - pad.b);
  grad.addColorStop(0, "rgba(124,92,255,.42)");
  grad.addColorStop(1, "rgba(255,77,157,0)");
  ctx.lineTo(X(hasta), h - pad.b); ctx.lineTo(X(0), h - pad.b); ctx.closePath();
  ctx.fillStyle = grad; ctx.fill();
  ctx.restore();

  // línea
  ctx.beginPath();
  ctx.moveTo(X(0), Y(puntosGrafica[0].v));
  for (let i = 1; i <= hasta; i++) ctx.lineTo(X(i), Y(puntosGrafica[i].v));
  const lg = ctx.createLinearGradient(0, 0, w, 0);
  lg.addColorStop(0, "#7c5cff"); lg.addColorStop(1, "#ff4d9d");
  ctx.strokeStyle = lg; ctx.lineWidth = 2.6; ctx.lineJoin = "round"; ctx.lineCap = "round";
  ctx.stroke();

  // punto final
  const li = hasta;
  ctx.beginPath(); ctx.arc(X(li), Y(puntosGrafica[li].v), 5, 0, Math.PI * 2);
  ctx.fillStyle = "#ff4d9d"; ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = 2; ctx.stroke();

  // hover
  if (hoverGrafica >= 0 && hoverGrafica < puntosGrafica.length) {
    const i = hoverGrafica, p = puntosGrafica[i];
    ctx.strokeStyle = "rgba(255,255,255,.28)"; ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(X(i), pad.t); ctx.lineTo(X(i), h - pad.b); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(X(i), Y(p.v), 5.5, 0, Math.PI * 2);
    ctx.fillStyle = "#fff"; ctx.fill();
    const txt = `${fechaLarga(p.f)} · ${fmt(p.v)}`;
    ctx.font = "600 12px system-ui, sans-serif";
    const tw = ctx.measureText(txt).width + 16;
    let tx = X(i) - tw / 2;
    tx = Math.max(4, Math.min(w - tw - 4, tx));
    const ty = Math.max(2, Y(p.v) - 34);
    ctx.fillStyle = "rgba(23,23,38,.96)";
    ctx.strokeStyle = "rgba(255,255,255,.14)";
    ctx.beginPath(); ctx.roundRect(tx, ty, tw, 25, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(txt, tx + tw / 2, ty + 12.5);
  }

  // leyenda
  const primero = puntosGrafica[0], ultimo = puntosGrafica[puntosGrafica.length - 1];
  const totalCrec = ultimo.v - primero.v;
  $("#leyendaGrafica").innerHTML =
    `<span><i style="background:linear-gradient(90deg,#7c5cff,#ff4d9d)"></i>Seguidores totales</span>` +
    `<span>Inicio: <b>${fmt(primero.v)}</b></span>` +
    `<span>Ahora: <b>${fmt(ultimo.v)}</b></span>` +
    `<span style="color:${totalCrec >= 0 ? "var(--ok)" : "var(--mal)"}">Variación: <b>${totalCrec >= 0 ? "+" : ""}${fmt(totalCrec)}</b></span>`;
}

function animarGrafica() {
  cancelAnimationFrame(animReq);
  animGrafica = 0;
  const t0 = performance.now();
  const paso = t => {
    const p = Math.min(1, (t - t0) / 650);
    animGrafica = 1 - Math.pow(1 - p, 3);
    dibujarGrafica(false);
    if (p < 1) animReq = requestAnimationFrame(paso);
  };
  animReq = requestAnimationFrame(paso);
}

function bindGrafica() {
  const canvas = $("#grafica");
  const buscarIdx = ev => {
    const r = canvas.getBoundingClientRect();
    const w = r.width;
    const padL = 44, padR = 14;
    const x = ev.clientX - r.left;
    const n = puntosGrafica.length;
    if (n < 2) return -1;
    const i = Math.round(((x - padL) / (w - padL - padR)) * (n - 1));
    return Math.max(0, Math.min(n - 1, i));
  };
  canvas.addEventListener("mousemove", ev => {
    const i = buscarIdx(ev);
    if (i !== hoverGrafica) { hoverGrafica = i; dibujarGrafica(false); }
  });
  canvas.addEventListener("mouseleave", () => { hoverGrafica = -1; dibujarGrafica(false); });
  canvas.addEventListener("touchstart", ev => {
    if (!ev.touches[0]) return;
    hoverGrafica = buscarIdx(ev.touches[0]); dibujarGrafica(false);
  }, { passive: true });

  $$("#rangoGrafica button").forEach(b => b.addEventListener("click", () => {
    $$("#rangoGrafica button").forEach(x => x.classList.remove("activo"));
    b.classList.add("activo");
    rangoGrafica = Number(b.dataset.rango);
    hoverGrafica = -1;
    renderGrafica(); animarGrafica();
  }));
}

/* ============================================================
   CUENTAS
   ============================================================ */
function renderCuentas() {
  const box = $("#listaCuentas");
  if (!state.cuentas.length) {
    box.innerHTML = `<p class="vacio">Ninguna cuenta todavía.</p>`;
  } else {
    box.innerHTML = state.cuentas.map(cuentaHTML).join("");
    bindCuentas(box);
  }
  // select de cuentas para publicaciones
  const sel = $("#postCuenta");
  const actual = sel.value;
  sel.innerHTML = state.cuentas.length
    ? state.cuentas.map(c => `<option value="${c.id}">${esc(c.usuario)} (${(REDES[c.red] || REDES.otro).nombre})</option>`).join("")
    : `<option value="">— añade una cuenta primero —</option>`;
  if ([...sel.options].some(o => o.value === actual)) sel.value = actual;
}

function snapshot(silencioso = false) {
  const f = hoy();
  state.snapshots[f] = state.snapshots[f] || {};
  state.cuentas.forEach(c => { state.snapshots[f][c.id] = Number(c.seguidores) || 0; });
  if (!silencioso) toast("📸 Snapshot guardado para hoy");
}

function autoSnapshot() {
  if (!state.cuentas.length) return;
  const f = hoy();
  const ayer = sumarDias(f, -1);
  const hayReciente = state.snapshots[f] || state.snapshots[ayer];
  if (!hayReciente) snapshot(true);
}

function bindCuentasForm() {
  $("#formCuenta").addEventListener("submit", e => {
    e.preventDefault();
    const red = $("#cuentaRed").value;
    let usuario = $("#cuentaUsuario").value.trim();
    if (!usuario) return;
    if (!usuario.startsWith("@")) usuario = "@" + usuario;
    const seg = Math.max(0, Math.floor(Number($("#cuentaSeguidores").value) || 0));
    if (state.cuentas.some(c => c.red === red && c.usuario.toLowerCase() === usuario.toLowerCase())) {
      toast("Esa cuenta ya está añadida", true); return;
    }
    state.cuentas.push({ id: uid(), red, usuario, seguidores: seg });
    snapshot(true);
    guardar(); renderTodo();
    $("#formCuenta").reset();
    toast(`Cuenta ${usuario} guardada`);
  });

  $("#btnSnapshot").addEventListener("click", () => {
    snapshot();
    $("#snapEstado").textContent = "guardado " + new Date().toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
    $("#snapEstado").className = "estado ok";
    guardar(); renderTodo();
  });
}

/* ============================================================
   YOUTUBE — conexión real con la API oficial
   ============================================================ */
async function yt(url) {
  let res;
  try { res = await fetch(url); }
  catch (e) { throw new Error("Sin conexión con Google. Revisa tu red."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const m = data.error && data.error.errors && data.error.errors[0] && data.error.errors[0].reason;
    if (m === "quotaExceeded") throw new Error("Se agotó la cuota diaria de la API (vuelve mañana).");
    if (m === "keyInvalid" || res.status === 400) throw new Error("Clave de API inválida.");
    if (res.status === 403) throw new Error("Clave sin permiso para YouTube Data API v3.");
    throw new Error((data.error && data.error.message) || "Error al consultar YouTube.");
  }
  return data;
}

function ytKey() { return localStorage.getItem(KEY_YT) || $("#ytKey").value.trim(); }

async function buscarCanal(q, key) {
  if (/^UC[\w-]{22}$/.test(q)) return q;
  const busca = await yt(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=channel&maxResults=1&q=${encodeURIComponent(q)}&key=${key}`);
  const it = busca.items && busca.items[0];
  if (!it || !it.id || !it.id.channelId) throw new Error("No encontré ese canal. Prueba con el ID (empieza con UC).");
  return it.id.channelId;
}

async function leerCanal(channelId, key) {
  const data = await yt(`https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&id=${channelId}&key=${key}`);
  const c = data.items && data.items[0];
  if (!c) throw new Error("Canal no encontrado.");
  return c;
}

async function leerVideos(channelId, key) {
  const s = await yt(`https://www.googleapis.com/youtube/v3/search?part=snippet&channelId=${channelId}&order=date&maxResults=12&type=video&key=${key}`);
  const ids = (s.items || []).map(i => i.id && i.id.videoId).filter(Boolean);
  if (!ids.length) return [];
  const v = await yt(`https://www.googleapis.com/youtube/v3/videos?part=statistics,contentDetails,snippet&id=${ids.join(",")}&key=${key}`);
  return v.items || [];
}

const durSeg = iso => {
  const m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || "");
  if (!m) return 0;
  return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
};

async function conectaryt() {
  const key = $("#ytKey").value.trim();
  const q = $("#ytCanal").value.trim();
  const estado = $("#ytEstado");
  const btn = $("#btnYtConectar");
  if (!key) { estado.textContent = "Pega tu clave de la API."; estado.className = "estado error"; return; }
  if (!q) { estado.textContent = "Escribe tu @usuario o ID de canal."; estado.className = "estado error"; return; }
  btn.disabled = true; estado.textContent = "Consultando YouTube…"; estado.className = "estado";
  try {
    localStorage.setItem(KEY_YT, key);
    const channelId = await buscarCanal(q, key);
    const canal = await leerCanal(channelId, key);
    const st = canal.statistics || {};
    const sn = canal.snippet || {};

    let cuenta = state.cuentas.find(c => c.channelId === channelId);
    const seg = Number(st.subscriberCount) || 0;
    if (!cuenta) {
      cuenta = { id: uid(), red: "youtube", usuario: "@" + (sn.customUrl || q.replace(/^@/, "")),
                 seguidores: seg, channelId, vistas: Number(st.viewCount) || 0,
                 videos: Number(st.videoCount) || 0, avatar: sn.thumbnails && sn.thumbnails.default && sn.thumbnails.default.url };
      state.cuentas.push(cuenta);
    } else {
      cuenta.seguidores = seg; cuenta.vistas = Number(st.viewCount) || 0; cuenta.videos = Number(st.videoCount) || 0;
      cuenta.usuario = "@" + (sn.customUrl || cuenta.usuario.replace(/^@/, ""));
    }

    // últimos videos → publicaciones reales
    let nuevos = 0;
    try {
      const vids = await leerVideos(channelId, key);
      vids.forEach(v => {
        if (state.posts.some(p => p.ytId === v.id)) return;
        const stt = v.statistics || {};
        const segs = durSeg(v.contentDetails && v.contentDetails.duration);
        state.posts.push({
          id: uid(), ytId: v.id, cuenta: cuenta.id, red: "youtube",
          titulo: (v.snippet && v.snippet.title) || "(sin título)",
          fecha: aLocalInput(v.snippet && v.snippet.publishedAt),
          formato: segs > 0 && segs <= 65 ? "short" : "largo",
          vistas: Number(stt.viewCount) || 0, likes: Number(stt.likeCount) || 0,
          comentarios: Number(stt.commentCount) || 0, compartidos: 0,
        });
        nuevos++;
      });
    } catch (e) { /* los videos son opcionales */ }

    snapshot(true);
    guardar(); renderTodo();
    estado.textContent = `✔ ${sn.title || cuenta.usuario} · ${fmt(seg)} suscriptores${nuevos ? ` · +${nuevos} videos importados` : ""}`;
    estado.className = "estado ok";
    toast("YouTube conectado con datos reales ✔");
  } catch (e) {
    estado.textContent = e.message; estado.className = "estado error";
  } finally { btn.disabled = false; }
}

async function sincronizarYt(cuenta) {
  const key = ytKey();
  if (!key) { toast("Pega tu clave de la API en la tarjeta de YouTube", true); irA("cuentas"); return; }
  try {
    const canal = await leerCanal(cuenta.channelId, key);
    cuenta.seguidores = Number(canal.statistics.subscriberCount) || 0;
    cuenta.vistas = Number(canal.statistics.viewCount) || 0;
    cuenta.videos = Number(canal.statistics.videoCount) || 0;
    snapshot(true); guardar(); renderTodo();
    toast(`Sincronizado: ${fmt(cuenta.seguidores)} suscriptores`);
  } catch (e) { toast(e.message, true); }
}

/* ============================================================
   CONTENIDO
   ============================================================ */
function renderContenido() {
  const sel = $("#postCuenta");
  if (!sel.options.length || (state.cuentas.length && ![...sel.options].some(o => o.value === state.cuentas[0].id))) renderCuentas();

  // tabla
  const tbody = $("#tablaPosts tbody");
  const posts = [...state.posts].sort((a, b) => (b.fecha || "").localeCompare(a.fecha || ""));
  $("#postsCount").textContent = posts.length;
  $("#tablaVacio").style.display = posts.length ? "none" : "block";
  tbody.innerHTML = posts.map(p => {
    const c = state.cuentas.find(c => c.id === p.cuenta);
    const red = REDES[(p.red) || (c && c.red)] || REDES.otro;
    const e = engagementDe(p);
    const clase = e === null ? "" : e >= 5 ? "alto" : e >= 2 ? "medio" : "bajo";
    return `<tr>
      <td>${fechaLarga(p.fecha)}</td>
      <td><span class="badge" style="background:${red.color}22;color:${red.color}">${red.emo} ${esc(c ? c.usuario : red.nombre)}</span></td>
      <td>${esc(p.titulo)}</td>
      <td class="num">${fmt(p.vistas)}</td>
      <td class="num eng ${clase}">${e === null ? "—" : e.toFixed(1).replace(".", ",") + "%"}</td>
      <td class="num"><button class="icon-btn" data-del="${p.id}" title="Eliminar">🗑</button></td>
    </tr>`;
  }).join("");
  $$("#tablaPosts [data-del]").forEach(b => b.addEventListener("click", () => {
    state.posts = state.posts.filter(p => p.id !== b.dataset.del);
    guardar(); renderTodo(); toast("Publicación eliminada");
  }));

  renderTopPosts();
  renderHeatmap();
}

function renderTopPosts() {
  const box = $("#topPosts");
  const top = state.posts.filter(p => engagementDe(p) !== null)
    .sort((a, b) => engagementDe(b) - engagementDe(a)).slice(0, 5);
  if (!top.length) { box.innerHTML = `<p class="vacio">Añade vistas y likes para ver tu ranking.</p>`; return; }
  box.innerHTML = top.map((p, i) => `
    <div class="top-item">
      <span class="top-pos">${i + 1}</span>
      <div class="top-txt"><b>${esc(p.titulo)}</b><small>${fechaLarga(p.fecha)} · ${compact(p.vistas)} vistas</small></div>
      <span class="top-val">${engagementDe(p).toFixed(1).replace(".", ",")}%</span>
    </div>`).join("");
}

function renderHeatmap() {
  const box = $("#heatmapCaja");
  if (state.posts.length < 3) {
    box.innerHTML = `<p class="vacio">Se llenará con tus publicaciones (mínimo 3).</p>`;
    return;
  }
  const celdas = Array.from({ length: 7 }, () => Array(12).fill(null));
  state.posts.forEach(p => {
    const d = new Date(p.fecha); if (isNaN(d)) return;
    const e = engagementDe(p) ?? 0;
    const dia = (d.getDay() + 6) % 7;
    const slot = Math.floor(d.getHours() / 2);
    const c = celdas[dia][slot] || { sum: 0, n: 0 };
    c.sum += e; c.n++; celdas[dia][slot] = c;
  });
  let max = 0;
  celdas.forEach(f => f.forEach(c => { if (c) max = Math.max(max, c.sum / c.n); }));
  if (max <= 0) max = 1;

  const cortos = ["L", "M", "X", "J", "V", "S", "D"];
  let html = `<div class="heat"><span></span>${cortos.map(d => `<span class="h-lbl" style="justify-content:center">${d}</span>`).join("")}`;
  for (let s = 0; s < 12; s++) {
    html += `<span class="h-lbl">${String(s * 2).padStart(2, "0")}h</span>`;
    for (let d = 0; d < 7; d++) {
      const c = celdas[d][s];
      if (!c) { html += `<span class="h-celda"></span>`; continue; }
      const er = c.sum / c.n;
      const op = 0.35 + 0.65 * (er / max);
      html += `<span class="h-celda dato" style="opacity:${op.toFixed(2)}" title="${DIAS[d]} ${String(s*2).padStart(2,"0")}:00 — ${c.n} pub. · ${er.toFixed(1).replace(".",",")}% engagement"></span>`;
    }
  }
  html += `</div><div class="heat-escala"><i style="background:rgba(255,255,255,.06)"></i> sin datos <i class="dato" style="background:linear-gradient(135deg,#7c5cff,#ff4d9d)"></i> más engagement</div>`;
  box.innerHTML = html;
}

function bindPostForm() {
  $("#formPost").addEventListener("submit", e => {
    e.preventDefault();
    const cuenta = $("#postCuenta").value;
    if (!cuenta) { toast("Primero añade una cuenta", true); return; }
    const fecha = $("#postFecha").value;
    if (!fecha) return;
    const c = state.cuentas.find(c => c.id === cuenta);
    state.posts.push({
      id: uid(), cuenta, red: c ? c.red : "otro",
      titulo: $("#postTitulo").value.trim() || "(sin título)",
      fecha, formato: $("#postFormato").value,
      vistas: Math.max(0, Number($("#postVistas").value) || 0),
      likes: Math.max(0, Number($("#postLikes").value) || 0),
      comentarios: Math.max(0, Number($("#postComent").value) || 0),
      compartidos: Math.max(0, Number($("#postShares").value) || 0),
    });
    guardar();
    $("#formPost").reset();
    $("#postCuenta").value = cuenta;
    $("#postFecha").value = aLocalInput(new Date().toISOString());
    renderTodo();
    toast("Publicación añadida al registro ✔");
  });
}

/* ============================================================
   PLAN
   ============================================================ */
function renderPlan() {
  $("#metaSemanal").value = state.perfil.meta;
  $("#nicho").value = state.perfil.nicho;
  $("#nichoNombre").textContent = NICHOS[state.perfil.nicho] || "General";

  // progreso semanal
  const c7 = crecimiento(7);
  const meta = Math.max(1, Number(state.perfil.meta) || 50);
  const val = c7 === null ? 0 : Math.max(0, c7);
  const pct = Math.min(100, (val / meta) * 100);
  $("#barraMeta").style.width = pct + "%";
  $("#metaTexto").textContent = `${fmt(val)} / ${fmt(meta)}`;
  $("#metaNota").textContent = c7 === null
    ? "Guarda tu primer snapshot para empezar a medir la semana."
    : pct >= 100 ? "🎯 ¡Meta cumplida! Sube el objetivo o dedica tiempo a afinar el contenido."
    : `Te faltan ${fmt(Math.max(0, meta - val))} para tu meta. Realista: 1-3% de crecimiento semanal es sano.`;

  // checklist de hoy
  const f = hoy();
  const hechos = state.checks[f] || [];
  $("#checklistHoy").innerHTML = CHECKS_HOY.map((t, i) =>
    `<li data-i="${i}" class="${hechos.includes(i) ? "hecho" : ""}">
       <span class="tick">✓</span><span>${esc(t)}</span>
     </li>`).join("");
  $$("#checklistHoy li").forEach(li => li.addEventListener("click", () => {
    const i = Number(li.dataset.i);
    const arr = state.checks[f] || [];
    const idx = arr.indexOf(i);
    if (idx >= 0) arr.splice(idx, 1); else arr.push(i);
    state.checks[f] = arr;
    state.streak = { last: hoy(), count: calcularRacha() };
    guardar(); renderPlan();
    if ((state.checks[f] || []).length >= 4) toast("🔥 ¡Día completado! Racha de " + state.streak.count + " días");
  }));
  $("#rachaValor").textContent = calcularRacha();

  renderPlanDias();
  $("#reglas").innerHTML = REGLAS.map(r => `<li>${r}</li>`).join("");
}

function calcularRacha() {
  const cuenta = f => (state.checks[f] || []).length >= 4;
  let n = 0, d = hoy();
  if (!cuenta(d)) d = sumarDias(d, -1);
  while (cuenta(d)) { n++; d = sumarDias(d, -1); }
  return n;
}

function numeroSemana() {
  const d = new Date();
  const inicio = new Date(d.getFullYear(), 0, 1);
  return Math.floor(((d - inicio) / 86400000 + inicio.getDay() + 1) / 7);
}

function renderPlanDias() {
  const nicho = state.perfil.nicho;
  const banco = IDEAS[nicho] || IDEAS.general;
  const inicio = numeroSemana() * 10 + Number(state.seed || 0);
  const hoyIdx = (new Date().getDay() + 6) % 7;
  const formatos = [
    ["short", "Short / Reel"], ["imagen", "Carrusel"], ["short", "Short / Reel"],
    ["largo", "Video largo"], ["historia", "Historia"], ["short", "Short / Reel"], ["imagen", "Carrusel"],
  ];
  let html = "";
  for (let i = 0; i < 7; i++) {
    const diaIdx = (hoyIdx + i) % 7;
    const idea = banco[(inicio + i) % banco.length];
    const tip = TIPS[(inicio + i) % TIPS.length];
    const [fmt2, nombreFmt] = formatos[(inicio + i) % formatos.length];
    void fmt2;
    html += `
    <div class="dia">
      <div class="dia-cab"><b>${DIAS[diaIdx]}</b><span class="badge">${i === 0 ? "HOY · " : ""}${nombreFmt}</span></div>
      <h4>${esc(idea)}</h4>
      <p>${tip}</p>
    </div>`;
  }
  $("#planDias").innerHTML = html;
}

function bindPlan() {
  $("#metaSemanal").addEventListener("change", e => {
    state.perfil.meta = Math.max(1, Math.floor(Number(e.target.value) || 50));
    guardar(); renderPlan(); renderScore();
  });
  $("#nicho").addEventListener("change", e => {
    state.perfil.nicho = e.target.value; guardar(); renderPlan(); toast("Plan adaptado a " + NICHOS[e.target.value]);
  });
  $("#btnIdeas").addEventListener("click", () => {
    state.seed = Number(state.seed || 0) + 1; guardar(); renderPlanDias(); toast("Nuevas ideas 🔄");
  });
}

/* ============================================================
   EXPORTAR / IMPORTAR
   ============================================================ */
function bindDatos() {
  $("#btnExportar").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `crece-${hoy()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast("Datos exportados ⬇");
  });
  $("#btnImportar").addEventListener("click", () => $("#fileImportar").click());
  $("#fileImportar").addEventListener("change", e => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const d = JSON.parse(r.result);
        if (!d || !Array.isArray(d.cuentas)) throw new Error("formato");
        if (!confirm("¿Reemplazar tus datos actuales por los de este archivo?")) return;
        state = Object.assign(defecto(), d);
        guardar(); renderTodo();
        toast("Datos importados ✔");
      } catch (err) { toast("Archivo no válido", true); }
    };
    r.readAsText(file);
    e.target.value = "";
  });
}

/* ============================================================
   PWA — instalar en el celular
   ============================================================ */
function bindPwa() {
  const btn = $("#btnInstalar");
  if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) btn.style.display = "none";

  let pedido = null;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); pedido = e; });

  btn.addEventListener("click", async () => {
    if (pedido) {
      pedido.prompt();
      const r = await pedido.userChoice;
      pedido = null;
      if (r && r.outcome === "accepted") toast("Instalando Crece… 📲");
      return;
    }
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    toast(ios
      ? "En Safari: toca ⬆ Compartir → «Añadir a pantalla de inicio»"
      : "Menú ⋮ → «Instalar aplicación» o «Añadir a pantalla de inicio»", false);
  });

  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

/* ============================================================
   INIT
   ============================================================ */
function renderTodo() {
  renderPanel();
  renderCuentas();
  renderContenido();
  renderPlan();
}

function init() {
  $$(".tab").forEach(b => b.addEventListener("click", () => irA(b.dataset.tab)));
  $$("[data-ir]").forEach(b => b.addEventListener("click", () => irA(b.dataset.ir)));

  const savedKey = localStorage.getItem(KEY_YT);
  if (savedKey) { $("#ytKey").value = savedKey; $("#ytKey").placeholder = "guardada en tu navegador"; }

  $("#btnYtConectar").addEventListener("click", conectaryt);
  $("#ytCanal").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); conectaryt(); } });

  bindCuentasForm();
  bindPostForm();
  bindPlan();
  bindDatos();
  bindGrafica();
  bindPwa();

  $("#postFecha").value = aLocalInput(new Date().toISOString());

  autoSnapshot();
  guardar();
  renderTodo();

  // si hay servidor local, los datos también viven en crecer/crece-datos.json
  cargarRemoto().then(cargado => {
    if (!cargado) return;
    renderTodo();
    setTimeout(animarGrafica, 60);
    toast("Datos cargados desde crece-datos.json");
  });

  // animar curva al entrar
  setTimeout(animarGrafica, 120);

  let rt;
  window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => dibujarGrafica(false), 140); });
}

document.addEventListener("DOMContentLoaded", init);
})();
