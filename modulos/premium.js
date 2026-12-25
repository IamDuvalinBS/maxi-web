// Premium de 15 días: se consigue en Misiones con una misión difícil de juegos PATROCINADORES.
// Desbloquea los comandos NSFW (+18) del bot y los comandos premium que vengan. Lo guarda y lo verifica el worker (/api/premium):
// aquí solo se muestra el avance y se piden las acciones. Las reglas (minutos, juegos, días) se cambian en worker.js → PREMIUM y PREMIUM_KEKE.
// El de KekeBot es aparte (solo minutos). Solo puede haber una misión en curso a la vez.
let PR = null, prCargando = false, prFalla = false, prBusy = false;
const prAhora = () => Date.now() + ((PR && PR.off) || 0);

async function prFetch(accion, post) {
  const tk = await fb.currentUser.getIdToken();
  const r = await fetch('/api/premium' + (accion ? '/' + accion : ''), { method: post ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + tk } });
  return await r.json().catch(() => ({ ok: false }));
}
const prGuarda = j => { PR = { uid: user.uid, hasta: j.hasta || 0, hastaKeke: j.hastaKeke || 0, hoy: j.hoy, mision: j.mision || null, pausa: j.pausa || {}, reglas: j.reglas || (PR && PR.reglas), keke: j.reglasKeke || (PR && PR.keke), off: (j.ahora || Date.now()) - Date.now() }; };
function prCarga() {
  if (!user || !fb || prCargando || prFalla || (PR && PR.uid === user.uid)) return;
  prCargando = true;
  prFetch('').then(j => { if (j.ok) prGuarda(j); else prFalla = true; }).catch(() => { prFalla = true; }).finally(() => { prCargando = false; renderSoon(); });
}
// Avance de la misión con lo que llevas jugado ahora menos lo que llevabas al empezarla
function prProg(m, r) {
  const s = stats(), b = (m && m.base) || {}; let min = 0, juegos = 0;
  for (const k of r.sponsors) { const d = Math.max(0, ((s.pj && s.pj[k]) || 0) - (b[k] || 0)); min += d; if (d >= r.minPorJuego) juegos++; }
  return { min, juegos, ok: min >= r.minutos && juegos >= r.juegos };
}
const prQueda = ms => { const d = Math.floor(ms / 86400000), h = Math.floor(ms % 86400000 / 3600000), m = Math.ceil(ms % 3600000 / 60000); return d > 0 ? d + ' d ' + h + ' h' : h > 0 ? h + ' h ' + m + ' min' : m + ' min'; };
const prError = j => ({ activo: 'Ya tienes premium activo.', sinmision: 'Primero empieza la misión.', incompleta: 'Todavía no completas la misión. El avance se guarda cada minuto, espera un momento e inténtalo otra vez.', sesion: 'Vuelve a iniciar sesión.', rapido: 'Muy rápido, espera un momento.', ocupado: 'Ya tienes otra misión en curso. Termínala o páusala.', hoyya: 'Hoy ya está completo. Vuelve mañana.', faltanmin: 'Todavía faltan minutos. El avance se guarda cada minuto, espera un momento e inténtalo otra vez.' }[j && j.e] || 'No se pudo conectar con el servidor. Inténtalo de nuevo.');

const prBarra = (txt, v, max) => `<div class="mt" style="margin-top:10px"><span>${txt}</span><span class="mu">${Math.floor(v)}/${max}</span></div><div class="jbar"><div style="transform:scaleX(${v / max})"></div></div>`;
const prBoton = (a, txt, cls = 'btn') => `<button class="${cls}" data-a="${a}"${prBusy ? ' disabled' : ''}>${txt}</button>`;

// Una tarjeta por bot: 'mambo' o 'keke'
function prTarjeta(bot) {
  const keke = bot === 'keke', dias = keke ? 10 : 15;
  const hd = `<b>${ic('crown', 18)} Premium ${keke ? 'KekeBot' : 'Mambo'} · ${dias} días</b>`;
  const intro = `<p class="mu">${keke ? 'Comandos premium de KekeBot.' : 'Comandos +18 y premium de Mambo.'}</p>`;
  const caja = (estado, cuerpo) => `<section class="card ms"><div class="mt">${hd}${estado}</div>${intro}${cuerpo}</section>`;
  const vincula = waLink === false ? `<div class="mr"><span class="mu">Falta tu WhatsApp.</span><a class="btn sec sm" href="#perfil">Vincular</a></div>` : '';
  if (typeof owner !== 'undefined' && owner) return caja('', `<div class="mr"><span class="ok">${ic('crown', 14)} Owner: premium permanente</span></div>`);
  prCarga();
  if (!PR || PR.uid !== user.uid) return caja('', `<div class="mr"><span class="mu">${prFalla ? 'No se pudo cargar tu premium.' : 'Cargando…'}</span>${prFalla ? '<button class="btn sec sm" data-a="premiumre">Reintentar</button>' : ''}</div>`);
  const r = PR.reglas, k = PR.keke, m = PR.mision, resta = (keke ? PR.hastaKeke : PR.hasta) - prAhora();
  if (resta > 0) return caja(`<span class="ok">${ic('check', 14)} Activo</span>`, `<div class="mr"><span>Te quedan <b>${prQueda(resta)}</b> de premium.</span></div>${vincula}`);
  const texto = keke
    ? `<p>Juega <b>${k.minutos} min</b> en patrocinadores.</p>`
    : `<p>Juega <b>${r.minutos} min</b> en <b>${r.juegos} juegos</b> patrocinadores (${r.minPorJuego} min mínimo en cada uno).</p>`;
  const otra = m && (m.bot || 'mambo') !== bot;
  if (!m || otra) return caja(`<span class="mu">${otra ? 'en espera' : PR.pausa[bot] ? 'en pausa' : keke ? 'fácil' : 'difícil'}</span>`,
    texto + (otra ? `<p class="mu">Primero termina o pausa la de <b>${keke ? 'Mambo' : 'KekeBot'}</b>.</p>` : `<div class="mr">${prBoton(keke ? 'premiumkeke' : 'premiumini', PR.pausa[bot] ? 'Continuar misión' : 'Empezar misión')}</div>`) + vincula);
  const p = prProg(m, r), jugar = '<a class="btn sm" href="#juegos">Jugar ahora</a>';
  let cuerpo;
  if (keke) {
    const min = p.min + 20 * (m.sellos || 0), listo = min >= k.minutos;
    cuerpo = prBarra('Minutos', Math.min(k.minutos, min), k.minutos) + `<div class="mr">${listo ? prBoton('premiumsello', 'Reclamar premium') : jugar}</div>`;
  } else {
    cuerpo = prBarra('Minutos', Math.min(r.minutos, p.min), r.minutos) + prBarra('Juegos', Math.min(r.juegos, p.juegos), r.juegos)
      + `<div class="mr">${p.ok ? `<span class="ok">${ic('check', 14)} Misión completa</span>${prBoton('premiumrec', 'Reclamar premium')}` : jugar}</div>`;
  }
  return caja('<span class="mu">en curso</span>', `${cuerpo}<div class="mr">${prBoton('premiumcancel', 'Pausar misión', 'btn sec sm')}</div>${vincula}`);
}
// Un solo (?) arriba de Misiones que explica el sistema premium; perfil.js recuerda si está abierto (data-mis)
function prAyuda() {
  if (!user || !PR || !PR.reglas || !PR.keke) return '';
  const r = PR.reglas, k = PR.keke;
  return `<details class="ayuda" data-mis="ayuda"${misAbierta.ayuda ? ' open' : ''}><summary aria-label="Cómo funciona el premium">?</summary><div>
    <p><b>Premium:</b> completa una misión jugando y desbloquea comandos premium del bot.</p>
    <p><b>Mambo (${r.dias} días):</b> ${r.minutos} min y ${r.juegos} juegos distintos, ${r.minPorJuego} min mínimo en cada uno.</p>
    <p><b>KekeBot (${k.dias} días):</b> ${k.minutos} min. En un día o en varios.</p>
    <p>Solo avanzas en juegos patrocinadores y con la misión activa. Solo una misión a la vez.</p>
    <p><b>Empezar / Continuar:</b> activa la misión.<br><b>Jugar ahora:</b> te lleva a los juegos.<br><b>Pausar:</b> guarda tu avance; lo que juegues en pausa no cuenta.<br><b>Reclamar premium:</b> lo activa al completar.<br><b>Vincular:</b> conecta tu WhatsApp para usarlo en el bot.</p></div></details>`;
}
function premiumCard() {
  if (!user || !perfil) return '';
  return prTarjeta('mambo') + prTarjeta('keke');
}

const PR_ACC = { premiumini: 'iniciar?bot=mambo', premiumkeke: 'iniciar?bot=keke', premiumrec: 'reclamar', premiumsello: 'sello', premiumcancel: 'cancelar' };
MODS.push(async a => {
  if (!PR_ACC[a] && a !== 'premiumre') return false;
  if (prBusy) return true;
  if (a === 'premiumre') { PR = null; prFalla = false; prCarga(); render(); return true; }
  prBusy = true; render();
  try {
    await gStats();                                  // sube lo jugado hasta ahora para que el servidor lo vea
    const j = await prFetch(PR_ACC[a], true);
    if (j.ok) {
      prGuarda(j);
      toast(a === 'premiumrec' ? '¡Premium Mambo activado por ' + PR.reglas.dias + ' días!'
        : a === 'premiumsello' ? '¡Premium KekeBot activado por ' + PR.keke.dias + ' días!'
        : a === 'premiumcancel' ? 'Misión en pausa. Tu avance está guardado.' : '¡Misión iniciada! Juega con los patrocinadores.');
    } else {
      if (j.hasta !== undefined && j.reglas) prGuarda(j);
      toast(prError(j));
    }
  } catch (e) { toast(prError(null)); }
  prBusy = false; render(); return true;
});
