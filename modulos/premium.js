// Premium de 15 días: se consigue en Misiones con una misión difícil de juegos PATROCINADORES.
// Desbloquea los comandos NSFW (+18) del bot y los comandos premium que vengan. Lo guarda y lo verifica el worker (/api/premium):
// aquí solo se muestra el avance y se piden las acciones. Las reglas (minutos, juegos, días) se cambian en worker.js → PREMIUM y PREMIUM_KEKE.
// El de KekeBot es aparte (sellos en días distintos). Solo puede haber una misión en curso a la vez.
let PR = null, prCargando = false, prFalla = false, prBusy = false;
const prAhora = () => Date.now() + ((PR && PR.off) || 0);

async function prFetch(accion, post) {
  const tk = await fb.currentUser.getIdToken();
  const r = await fetch('/api/premium' + (accion ? '/' + accion : ''), { method: post ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + tk } });
  return await r.json().catch(() => ({ ok: false }));
}
const prGuarda = j => { PR = { uid: user.uid, hasta: j.hasta || 0, hastaKeke: j.hastaKeke || 0, hoy: j.hoy, mision: j.mision || null, reglas: j.reglas || (PR && PR.reglas), keke: j.reglasKeke || (PR && PR.keke), off: (j.ahora || Date.now()) - Date.now() }; };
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
const prError = j => ({ activo: 'Ya tienes premium activo.', sinmision: 'Primero empieza la misión.', incompleta: 'Todavía no completas la misión. El avance se guarda cada minuto, espera un momento e inténtalo otra vez.', sesion: 'Vuelve a iniciar sesión.', rapido: 'Muy rápido, espera un momento.', ocupado: 'Ya tienes otra misión en curso. Termínala o abandónala.', hoyya: 'Ya pusiste el sello de hoy. Vuelve mañana.', faltanmin: 'Todavía faltan minutos. El avance se guarda cada minuto, espera un momento e inténtalo otra vez.' }[j && j.e] || 'No se pudo conectar con el servidor. Inténtalo de nuevo.');

const prBarra = (txt, v, max) => `<div class="mt" style="margin-top:10px"><span>${txt}</span><span class="mu">${Math.floor(v)}/${max}</span></div><div class="jbar"><div style="transform:scaleX(${v / max})"></div></div>`;
const prBoton = (a, txt, cls = 'btn') => `<button class="${cls}" data-a="${a}"${prBusy ? ' disabled' : ''}>${txt}</button>`;

// Una tarjeta por bot: 'mambo' o 'keke'
function prTarjeta(bot) {
  const keke = bot === 'keke', dias = keke ? 10 : 15;
  const hd = `<b>${ic('crown', 18)} Premium ${keke ? 'KekeBot' : 'Mambo'} · ${dias} días</b>`;
  const intro = `<p class="mu">${keke ? 'Comandos premium de <b>KekeBot</b>' : 'Comandos <b>+18</b> y premium de <b>Mambo</b>'} por ${dias} días. Puedes repetirla.</p>`;
  const caja = (estado, cuerpo) => `<section class="card ms"><div class="mt">${hd}${estado}</div>${intro}${cuerpo}</section>`;
  const vincula = waLink === false ? `<div class="mr"><span class="mu">Para usarlo en WhatsApp vincula tu número.</span><a class="btn sec sm" href="#perfil">Vincular</a></div>` : '';
  if (typeof owner !== 'undefined' && owner) return caja('', `<div class="mr"><span class="ok">${ic('crown', 14)} Owner: premium permanente</span></div>`);
  prCarga();
  if (!PR || PR.uid !== user.uid) return caja('', `<div class="mr"><span class="mu">${prFalla ? 'No se pudo cargar tu premium.' : 'Cargando…'}</span>${prFalla ? '<button class="btn sec sm" data-a="premiumre">Reintentar</button>' : ''}</div>`);
  const r = PR.reglas, k = PR.keke, m = PR.mision, resta = (keke ? PR.hastaKeke : PR.hasta) - prAhora();
  if (resta > 0) return caja(`<span class="ok">${ic('check', 14)} Activo</span>`, `<div class="mr"><span>Te quedan <b>${prQueda(resta)}</b> de premium.</span></div>${vincula}`);
  const texto = keke
    ? `<p><b>La misión:</b> junta <b>${k.sellos} sellos</b>. Ganas uno al jugar <b>${k.minutos} minutos</b> en juegos patrocinadores, máximo uno por día.</p>`
    : `<p><b>La misión:</b> juega <b>${r.minutos} minutos</b> en juegos patrocinadores y prueba al menos <b>${r.juegos} juegos distintos</b> (mínimo ${r.minPorJuego} min en cada uno).</p>`;
  const otra = m && (m.bot || 'mambo') !== bot;
  if (!m || otra) return caja(`<span class="mu">${otra ? 'en espera' : keke ? '3 días' : 'difícil'}</span>`,
    texto + (otra ? `<p class="mu">Termina o abandona la misión de <b>${keke ? 'Mambo' : 'KekeBot'}</b> para empezar esta.</p>` : `<div class="mr">${prBoton(keke ? 'premiumkeke' : 'premiumini', 'Empezar misión')}</div>`) + vincula);
  const p = prProg(m, r), jugar = '<a class="btn sm" href="#juegos">Jugar ahora</a>';
  let cuerpo;
  if (keke) {
    const sellos = m.sellos || 0, hoy = m.dia === PR.hoy, listo = p.min >= k.minutos;
    cuerpo = prBarra('Sellos', sellos, k.sellos) + (hoy ? '' : prBarra('Minutos para el sello de hoy', Math.min(k.minutos, p.min), k.minutos))
      + `<div class="mr">${hoy ? `<span class="ok">${ic('check', 14)} Sello de hoy puesto, vuelve mañana</span>${prBoton('premiumre', 'Actualizar', 'btn sec sm')}` : listo ? prBoton('premiumsello', 'Poner sello') : jugar}</div>`;
  } else {
    cuerpo = prBarra('Minutos en patrocinadores', Math.min(r.minutos, p.min), r.minutos) + prBarra(`Juegos distintos (${r.minPorJuego}+ min c/u)`, Math.min(r.juegos, p.juegos), r.juegos)
      + `<div class="mr">${p.ok ? `<span class="ok">${ic('check', 14)} Misión completa</span>${prBoton('premiumrec', 'Reclamar premium')}` : jugar}</div>`;
  }
  return caja('<span class="mu">en curso</span>', `${cuerpo}<div class="mr">${prBoton('premiumcancel', 'Abandonar misión', 'btn sec sm')}</div>${vincula}`);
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
  if (a === 'premiumcancel' && !confirm('¿Abandonar la misión? Se pierde el avance.')) return true;
  prBusy = true; render();
  try {
    await gStats();                                  // sube lo jugado hasta ahora para que el servidor lo vea
    const j = await prFetch(PR_ACC[a], true);
    if (j.ok) {
      prGuarda(j);
      toast(a === 'premiumrec' ? '¡Premium Mambo activado por ' + PR.reglas.dias + ' días!'
        : a === 'premiumsello' ? (j.mision ? '¡Sello puesto! Vuelve mañana.' : '¡Premium KekeBot activado por ' + PR.keke.dias + ' días!')
        : a === 'premiumcancel' ? 'Misión abandonada.' : '¡Misión iniciada! Juega con los patrocinadores.');
    } else {
      if (j.hasta !== undefined && j.reglas) prGuarda(j);
      toast(prError(j));
    }
  } catch (e) { toast(prError(null)); }
  prBusy = false; render(); return true;
});
