// Premium de 15 días: se consigue en Misiones con una misión difícil de juegos PATROCINADORES.
// Desbloquea los comandos NSFW (+18) del bot y los comandos premium que vengan. Lo guarda y lo verifica el worker (/api/premium):
// aquí solo se muestra el avance y se piden las acciones. Las reglas (minutos, juegos, días) se cambian en worker.js → PREMIUM.
let PR = null, prCargando = false, prFalla = false, prBusy = false;
const prAhora = () => Date.now() + ((PR && PR.off) || 0);

async function prFetch(accion, post) {
  const tk = await fb.currentUser.getIdToken();
  const r = await fetch('/api/premium' + (accion ? '/' + accion : ''), { method: post ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + tk } });
  return await r.json().catch(() => ({ ok: false }));
}
const prGuarda = j => { PR = { uid: user.uid, hasta: j.hasta || 0, mision: j.mision || null, reglas: j.reglas || (PR && PR.reglas), off: (j.ahora || Date.now()) - Date.now() }; };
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
const prError = j => ({ activo: 'Ya tienes premium activo.', sinmision: 'Primero empieza la misión.', incompleta: 'Todavía no completas la misión. El avance se guarda cada minuto, espera un momento e inténtalo otra vez.', sesion: 'Vuelve a iniciar sesión.', rapido: 'Muy rápido, espera un momento.' }[j && j.e] || 'No se pudo conectar con el servidor. Inténtalo de nuevo.');

function premiumCard() {
  if (!user || !perfil) return '';
  const hd = `<b>${ic('crown', 18)} Premium · 15 días</b>`;
  const intro = `<p class="mu">Desbloquea los comandos <b>NSFW (+18)</b> del bot y los comandos premium que vienen. Se consigue con una misión difícil de juegos PATROCINADORES y dura 15 días; al vencer puedes repetirla.</p>`;
  const vincula = waLink === false ? `<div class="mr"><span class="mu">Para usarlo en WhatsApp vincula tu número.</span><a class="btn sec sm" href="#perfil">Vincular</a></div>` : '';
  if (typeof owner !== 'undefined' && owner) return `<section class="card ms"><div class="mt">${hd}</div>${intro}<div class="mr"><span class="ok">${ic('crown', 14)} Owner: premium permanente</span></div></section>`;
  prCarga();
  if (!PR || PR.uid !== user.uid) return `<section class="card ms"><div class="mt">${hd}</div>${intro}<div class="mr"><span class="mu">${prFalla ? 'No se pudo cargar tu premium.' : 'Cargando…'}</span>${prFalla ? '<button class="btn sec sm" data-a="premiumre">Reintentar</button>' : ''}</div></section>`;
  const r = PR.reglas, resta = PR.hasta - prAhora();
  if (resta > 0) return `<section class="card ms"><div class="mt">${hd}<span class="ok">${ic('check', 14)} Activo</span></div>${intro}<div class="mr"><span>Te quedan <b>${prQueda(resta)}</b> de premium.</span></div>${vincula}</section>`;
  if (!PR.mision) return `<section class="card ms"><div class="mt">${hd}<span class="mu">difícil</span></div>${intro}<p><b>La misión:</b> juega <b>${r.minutos} minutos</b> en juegos patrocinadores y prueba al menos <b>${r.juegos} juegos distintos</b> (mínimo ${r.minPorJuego} min en cada uno).</p><div class="mr"><button class="btn" data-a="premiumini"${prBusy ? ' disabled' : ''}>Empezar misión</button></div>${vincula}</section>`;
  const p = prProg(PR.mision, r), min = Math.min(r.minutos, p.min), ju = Math.min(r.juegos, p.juegos);
  return `<section class="card ms"><div class="mt">${hd}<span class="mu">en curso</span></div>${intro}
    <div class="mt"><span>Minutos en patrocinadores</span><span class="mu">${Math.floor(min)}/${r.minutos}</span></div><div class="jbar"><div style="transform:scaleX(${min / r.minutos})"></div></div>
    <div class="mt" style="margin-top:10px"><span>Juegos distintos (${r.minPorJuego}+ min c/u)</span><span class="mu">${ju}/${r.juegos}</span></div><div class="jbar"><div style="transform:scaleX(${ju / r.juegos})"></div></div>
    <div class="mr">${p.ok ? `<span class="ok">${ic('check', 14)} Misión completa</span><button class="btn" data-a="premiumrec"${prBusy ? ' disabled' : ''}>Reclamar premium</button>` : '<a class="btn sm" href="#juegos">Jugar ahora</a>'}</div>${vincula}</section>`;
}

MODS.push(async a => {
  if (a !== 'premiumini' && a !== 'premiumrec' && a !== 'premiumre') return false;
  if (prBusy) return true;
  if (a === 'premiumre') { PR = null; prFalla = false; prCarga(); render(); return true; }
  prBusy = true; render();
  try {
    await gStats();                                  // sube lo jugado hasta ahora para que el servidor lo vea
    const j = await prFetch(a === 'premiumini' ? 'iniciar' : 'reclamar', true);
    if (j.ok) {
      prGuarda(j);
      toast(a === 'premiumini' ? '¡Misión iniciada! Juega con los patrocinadores.' : '¡Premium activado por ' + PR.reglas.dias + ' días!');
    } else {
      if (j.hasta !== undefined && j.reglas) prGuarda(j);
      toast(prError(j));
    }
  } catch (e) { toast(prError(null)); }
  prBusy = false; render(); return true;
});
