const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const NAV = [['inicio','home','Inicio','Menú'],['juegos','game','Juegos','Menú'],['misiones','target','Misiones','Menú'],['chats','chat','Chats','Social'],['noticias','news','Noticias','Social'],['bot','bot','Comandos','Social'],['api','bot','API de GIFs','Social'],['assets','crown','Assets','Owners'],['perfil','user','Mi perfil','Social']];
const ESTILOS = [['sticker', 'Sticker', '#6c47ff', '#ffc933'], ['neon', 'Neón', '#ff2e9a', '#17e4ff'], ['ocean', 'Océano', '#0284c7', '#5eead4'], ['sakura', 'Sakura', '#db2777', '#ffb3d1'], ['bosque', 'Bosque', '#15803d', '#bef264'], ['grafito', 'Grafito', '#4f46e5', '#f4f4f5']];
const VER = 'v5';
const estiloAct = () => document.documentElement.dataset.estilo || 'sticker';
function setEstilo(e) {
  const x = ESTILOS.find(s => s[0] === e); if (!x) return;
  document.documentElement.dataset.estilo = e; try { localStorage.setItem('estilo', e); } catch (_) {}
  const m = document.querySelector('meta[name=theme-color]'), bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(); if (m && bg) m.content = bg;
  render(); toast('Estilo: ' + x[1]);
}
const estiloCard = () => `<section class="card"><div class="ti">${ic('gift', 22)}<span>Estilo de la página</span></div><p class="mu">Elige cómo se ve todo. Se guarda en este dispositivo.</p><p class="mu" style="font-size:.74rem;margin-top:8px">Versión ${VER}</p><div class="esg">${ESTILOS.map(s => `<button class="es${s[0] === estiloAct() ? ' on' : ''}" data-a="estilo" data-e="${s[0]}"><i style="background:linear-gradient(135deg,${s[2]} 50%,${s[3]} 50%)"></i>${s[1]}</button>`).join('')}</div></section>`;
let fb = null, db = null, user = null, perfil = null, ready = false, pendingName = '', authMode = 'in';
try { if (window.firebase && C.firebase && C.firebase.apiKey) { firebase.initializeApp(C.firebase); fb = firebase.auth(); db = firebase.firestore(); try { db.enablePersistence({ synchronizeTabs: true }).catch(() => {}); } catch (_) {} } } catch (e) { fb = null; db = null; }

const page = () => { const h = location.hash.slice(1); return h.startsWith('chat/') ? 'chat' : h.startsWith('juego/') ? 'juego' : h.startsWith('noticia/') ? 'noticia' : h.startsWith('u/') ? 'u' : h === 'ia' ? 'ia' : h === 'canal' ? 'canal' : NAV.some(n => n[0] === h) ? h : 'inicio'; };
const nombre = () => (perfil && perfil.nombre) || (user && (user.displayName || (user.email || '').split('@')[0])) || '';
const foto = () => (perfil && perfil.avatar) || (user && user.photoURL) || '';
const avatar = px => `<span class="av${marcoCls()}" style="width:${px}px;height:${px}px;font-size:${px/2.5}px">${foto() ? `<img src="${esc(foto())}" alt="" referrerpolicy="no-referrer">` : inicial(nombre())}</span>`;
const logo = px => `<span class="lg"${px ? ` style="width:${px}px;height:${px}px"` : ''}>${C.logo ? `<img src="${esc(C.logo)}" alt="">` : esc(C.nombre[0])}</span>`;
const loginBtn = () => `<button class="btn" data-a="login"><img class="gimg" src="img/google.png" alt="" width="20" height="20">Entrar con Google</button>`;
const empty = (icon, t) => `<div class="em"><span class="emi">${ic(icon, 34)}</span><p>${t}</p></div>`;
const gate = t => `<section class="card gate"><h2>Inicia sesión</h2><p class="mu">${t}</p>${loginBtn()}</section>`;

const brand = () => `<span class="nm">${esc(C.nombre)}</span> <span class="sf">${esc(C.sufijo)}</span>`;
const ERR = { 'auth/invalid-credential': 'Correo o contraseña incorrectos.', 'auth/wrong-password': 'Correo o contraseña incorrectos.', 'auth/user-not-found': 'Correo o contraseña incorrectos.', 'auth/email-already-in-use': 'Ese correo ya tiene cuenta. Toca Entrar.', 'auth/weak-password': 'La contraseña debe tener 6 caracteres o más.', 'auth/invalid-email': 'Correo no válido.', 'auth/operation-not-allowed': 'Este método no está activado en Firebase.', 'permission-denied': 'No tienes permiso para hacer esto.' };
const errMsg = e => ERR[e.code] || ('Error: ' + (e.message || e));
const field = (i, lb, id, ty, ph) => `<label class="fl2" for="${id}"><span class="fli">${ic(i, 16)}</span> ${lb}</label><input id="${id}" type="${ty}" placeholder="${ph}">`;
const authView = () => { const up = authMode === 'up'; return `<section class="auth-card"><div class="alogo">${logo(84)}</div>
  <h1>${up ? 'Crear cuenta' : 'Iniciar sesión'}</h1><p class="mu" style="text-align:center">${up ? 'Regístrate para entrar a ' + brand() : 'Accede a tu cuenta de ' + brand()}</p>
  ${up ? field('user', 'Nombre de usuario', 'us', 'text', 'tu_usuario') : ''}${field('mail', 'Correo', 'em', 'email', 'tu@correo.com')}${field('lock', 'Contraseña', 'pw', 'password', 'Mínimo 6 caracteres')}${up ? field('check', 'Confirmar contraseña', 'pw2', 'password', 'Repite la contraseña') : ''}
  <p id="am" class="am" role="alert"></p>
  <button class="btn big" data-a="${up ? 'mail-up' : 'mail-in'}">${up ? 'Crear cuenta' : 'Iniciar sesión'}</button>
  ${up ? '' : '<p style="text-align:center"><button class="lnk" data-a="reset">¿Olvidaste tu contraseña?</button></p>'}
  <div class="or"><span>${up ? 'O regístrate con' : 'O continúa con'}</span></div>
  <button class="btn sec big" data-a="login"><img class="gimg" src="img/google.png" alt="" width="20" height="20">Google</button>
  <p class="mu sw">${up ? '¿Ya tienes cuenta?' : '¿No tienes cuenta?'} <button class="lnk" data-a="mode">${up ? 'Iniciar sesión' : 'Crear cuenta'}</button></p></section>`; };
async function mailAuth(nuevo) {
  const g = id => ($(id) ? $(id).value : ''), em = g('#em').trim(), pw = g('#pw'), us = g('#us').trim().slice(0, 20), am = $('#am');
  const fail = m => { if (am) am.textContent = m; toast(m); };
  if (am) am.textContent = '';
  if (!em || !pw) return fail('Escribe tu correo y contraseña.');
  if (nuevo) {
    if (!us) return fail('Escribe un nombre de usuario.');
    if (pw.length < 6) return fail('La contraseña debe tener 6 caracteres o más.');
    if (pw !== g('#pw2')) return fail('Las contraseñas no coinciden.');
  }
  try {
    if (nuevo) {
      pendingName = us; const r = await fb.createUserWithEmailAndPassword(em, pw);
      try { await r.user.sendEmailVerification(); toast('Cuenta creada. Te enviamos un correo de verificación (revisa también spam).'); } catch (_) {}
    } else await fb.signInWithEmailAndPassword(em, pw);
  }
  catch (er) { fail(errMsg(er)); }
}
async function resetPw() {
  const em = ($('#em').value || '').trim();
  if (!em) return toast('Escribe tu correo arriba y vuelve a tocar.');
  try { await fb.sendPasswordResetEmail(em); toast('Si ese correo tiene una cuenta con contraseña, te llegará un mensaje. Revisa también spam.'); } catch (er) { toast(errMsg(er)); }
}
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 3500); }

function renderSide() {
  const cur = page() === 'noticia' ? 'noticias' : page() === 'chat' ? 'chats' : page();
  let h = `<div class="sh">${logo()}<b>${brand()}</b><button class="ib x" data-a="close" aria-label="Cerrar menú">${ic('close', 22)}</button></div>`;
  h += user ? `<div class="ub">${avatar(48)}<div><b>${esc(nombre())}${owner ? ' ' + vf() : ''}</b><small>${esc(user.email)}</small></div></div>` : `<div class="ub">${loginBtn()}</div>`;
  let g = '';
  NAV.forEach(n => { if (n[0] === 'assets' && !owner) return; if (n[3] !== g) { g = n[3]; h += `<div class="gl">${g}</div>`; } h += `<a class="nv${n[0] === cur ? ' on' : ''}" href="#${n[0]}"${n[0] === cur ? ' aria-current="page"' : ''}><span class="nvi">${ic(n[1], 20)}</span>${n[2]}</a>`; });
  h += `<div class="fl"><button class="nv" data-a="theme"><span class="nvi">${ic('theme', 20)}</span>Cambiar tema</button><button class="nv" data-a="estilo-next"><span class="nvi">${ic('gift', 20)}</span>Cambiar estilo</button>${user ? `<button class="nv" data-a="logout"><span class="nvi">${ic('logout', 20)}</span>Cerrar sesión</button>` : ''}</div>`;
  const sd = $('#side'); if (sd._h !== h) { sd._h = h; sd.innerHTML = h; }
}
function renderBar() {
  const b = $('#bar'); if (!b) return;
  const cur = page() === 'chat' ? 'chats' : page(), it = [['inicio', 'home', 'Inicio'], ['juegos', 'game', 'Juegos'], ['misiones', 'target', 'Misiones'], ['chats', 'chat', 'Chats']];
  const h = it.map(n => `<a href="#${n[0]}" class="${n[0] === cur ? 'on' : ''}"${n[0] === cur ? ' aria-current="page"' : ''}>${ic(n[1], 22)}<span>${n[2]}</span></a>`).join('') + `<button data-a="open" class="${it.some(n => n[0] === cur) ? '' : 'on'}" aria-label="Más opciones">${ic('menu', 22)}<span>Más</span></button>`;
  if (b._h !== h) { b._h = h; b.innerHTML = h; }
}
function renderTop() {
  const tp = $('#top'), th = `<button class="ib" id="burger" data-a="open" aria-label="Abrir menú">${ic('menu', 26)}</button>${logo()}<b>${brand()}</b><span class="sp"></span>` +
    (user ? `<a href="#perfil" aria-label="Mi perfil">${avatar(40)}</a>` : `<button class="btn sec" style="margin:0;padding:8px 14px" data-a="login">Entrar</button>`);
  if (tp._h !== th) { tp._h = th; tp.innerHTML = th; }
}
const ownersView = () => {
  const l = ownersL.length ? ownersL : (C.creadores || []).map(c => ({ nombre: c.nombre, avatar: c.foto }));
  return `<div class="ti">${ic('crown', 24, 'yl')}<span>Owners</span></div><section class="owners">` +
    (l.length ? l.map(o => `<${o.uid ? 'a' : 'div'} class="orb"${o.uid ? ` href="#u/${esc(o.uid)}"` : ''}><div class="rg"><span class="ph">${o.avatar && imgOk(o.avatar) ? `<img src="${esc(o.avatar)}" alt="" referrerpolicy="no-referrer">` : inicial(o.nombre)}</span></div><b>${esc(o.nombre || 'Owner')}</b><small>${ic('crown', 13)}Owner</small></${o.uid ? 'a' : 'div'}>`).join('') : `<p class="mu">Todavía no hay owners.</p>`) + `</section>`;
};
const PAGES = {
  inicio() {
    let h = '';
    if (!fb) h += `<section class="card note"><h2>Modo demo</h2><p class="mu">Falta conectar Firebase para que funcione el login con Google. Pega tus claves en config.js.</p></section>`;
    h += user ? `<section class="hero"><span class="hi">Hola,</span><h1>${esc(nombre())}</h1><p>Qué bueno verte de nuevo.</p><i class="sh1"></i><i class="sh2"></i><i class="sh3"></i></section>` : gate('Entra con Google para guardar tu perfil.');
    h += (typeof vivoCard === 'function' ? vivoCard() : '') + (typeof botCard === 'function' ? botCard() : '') + (typeof vivoChart === 'function' ? vivoChart() : '') + ownersView() + postsView();
    return h;
  },
  misiones: () => misionesView(),
  assets: () => assetsView(),
  api: () => apiView(),
  chats: () => chatsView(),
  ia: () => iaView(),
  canal: () => canalView(),
  chat: () => chatView(),
  juegos: () => juegosView(),
  juego: () => juegoView(),
  noticias: () => noticiasView(),
  noticia: () => noticiaView(),
  u: () => publicoView(),
  bot: () => botView(),
  perfil: () => perfilView() + (typeof waCard === 'function' ? waCard() : '') + (typeof avisosCard === 'function' ? avisosCard() : '') + estiloCard() + `<section class="card"><div class="ti">${ic('lock', 22)}<span>Cuenta privada</span></div><p class="mu">Tu correo solo lo ves tú.</p><p>${esc(user.email || '')}</p></section><section class="card pf"><div class="ti">${ic('gear', 22)}<span>Ajustes</span></div><label for="nom">Nombre de usuario</label><input id="nom" maxlength="20" value="${esc(nombre())}"><button class="btn" data-a="save">Guardar cambios</button>${owner ? `<label for="oid">Agregar owner por ID</label><input id="oid" inputmode="numeric" placeholder="ID del usuario"><button class="btn sec" data-a="addowner">Agregar owner</button>` : ''}</section>`
};
function renderFoot() {
  const f = $('#foot'); if (!f) return;
  f.textContent = C.derechos || `© ${new Date().getFullYear()} ${C.nombre} ${C.sufijo}. Todos los derechos reservados.`;
}
function render() {
  document.body.classList.toggle('auth', !!fb && !user);
  document.body.classList.toggle('inchat', ['chat', 'juego'].includes(page()));
  document.body.dataset.p = page();
  if (page() === 'juego' && window.JUEGO_ACTIVO === location.hash && $('#jg')) return;
  const v = $('#view');
  if (fb && !user) { v._h = null; v.innerHTML = ready ? authView() : ''; return; }
  renderSide(); renderTop(); renderBar();
  const h = PAGES[page()]();
  if (v._h === h) return;           // nada cambió: no se vuelve a dibujar (evita tirones)
  if (v._k !== location.hash) { v._k = location.hash; v.classList.add('nav'); clearTimeout(v._t); v._t = setTimeout(() => v.classList.remove('nav'), 340); }
  v._h = h; v.innerHTML = h;
}

const newId = () => String(Math.floor(1e9 + Math.random() * 9e9));
// Lee primero la caché del dispositivo (instantáneo) y luego el servidor (actualizado)
async function leeRapido(q, cb) {
  try { const c = await q.get({ source: 'cache' }); if (!c.empty) cb(c); } catch (_) {}
  cb(await q.get());
}
let rq = 0;
function renderSoon() { // junta varios render() seguidos en uno y no borra lo que la persona está escribiendo
  cancelAnimationFrame(rq);
  rq = requestAnimationFrame(() => { const a = document.activeElement; if (a && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return; render(); });
}
async function loadPerfil() {
  if (!db || !user) return;
  const ref = db.collection('perfiles').doc(user.uid);
  try {
    try { const c = await ref.get({ source: 'cache' }); if (c.exists) { perfil = c.data(); render(); } } catch (_) {}
    loadPosts(); loadChats(); loadNews(); loadOwners(); if (typeof vivoStart === 'function') vivoStart(); if (typeof escuchaBot === 'function') { escuchaBot(); escuchaWA(); }           // todo en paralelo
    const [d] = await Promise.all([ref.get(), checkOwner()]);
    if (d.exists) { perfil = d.data(); if (!perfil.idn) { perfil.idn = newId(); await ref.set({ idn: perfil.idn }, { merge: true }); } }
    else { perfil = { nombre: (pendingName || nombre()).slice(0, 20), idn: newId() }; await ref.set({ ...perfil, creado: firebase.firestore.FieldValue.serverTimestamp() }); }
    render();
  } catch (e) { toast(errMsg(e)); }
}
function setUser(u) { if (typeof vivoStop === 'function' && (!u || (user && user.uid !== u.uid))) vivoStop(); user = u || null; perfil = null; if (chatsUnsub) { chatsUnsub(); chatsUnsub = null; } chats = []; if (typeof botUn !== 'undefined' && botUn) { botUn(); botUn = null; botEst = null; } if (typeof soltarWA === 'function') soltarWA(); if (typeof avReset === 'function') avReset(); render(); if (user) setTimeout(loadPerfil, 0); }

const setMenu = on => document.body.classList.toggle('menu', on);
document.addEventListener('click', async e => {
  if (e.target.closest('.nv[href]')) setMenu(false);
  const t = e.target.closest('[data-a]'); if (!t) return;
  const a = t.dataset.a;
  for (const m of MODS) if (await m(a, t)) return;
  if (a === 'open') setMenu(true);
  else if (a === 'close') setMenu(false);
  else if (a === 'soon') toast('Las publicaciones llegarán pronto.');
  else if (a === 'estilo') setEstilo(t.dataset.e);
  else if (a === 'estilo-next') { const i = ESTILOS.findIndex(x => x[0] === estiloAct()); setEstilo(ESTILOS[(i + 1) % ESTILOS.length][0]); }
  else if (a === 'theme') {
    const d = document.documentElement, v = d.dataset.theme === 'light' ? 'dark' : 'light';
    d.dataset.theme = v; try { localStorage.setItem('tema', v); } catch (_) {}
  }
  else if (a === 'login') {
    if (!fb) return toast('Falta configurar Firebase: pega tus claves en config.js.');
    if (window.MamboApp) return MamboApp.google();
    try { await fb.signInWithPopup(new firebase.auth.GoogleAuthProvider()); }
    catch (er) {
      if (er.code === 'auth/popup-blocked' || er.code === 'auth/operation-not-supported-in-this-environment') fb.signInWithRedirect(new firebase.auth.GoogleAuthProvider());
      else if (er.code !== 'auth/popup-closed-by-user' && er.code !== 'auth/cancelled-popup-request') toast('No se pudo iniciar sesión: ' + er.message);
    }
  }
  else if (a === 'mode') { authMode = authMode === 'in' ? 'up' : 'in'; render(); }
  else if (a === 'reset') await resetPw();
  else if (a === 'mail-in' || a === 'mail-up') await mailAuth(a === 'mail-up');
  else if (a === 'logout') {
    try { await fb.signOut(); toast('Sesión cerrada'); } catch (er) { toast('No se pudo cerrar sesión: ' + er.message); }
  }
  else if (a === 'save') {
    const n = ($('#nom').value || '').trim().slice(0, 30);
    if (!n) return toast('Escribe un nombre.');
    try { await db.collection('perfiles').doc(user.uid).set({ nombre: n, avatar: foto() || null }, { merge: true }); }
    catch (er) { return toast('No se pudo guardar: ' + er.message); }
    perfil = { ...perfil, nombre: n }; render(); toast('Cambios guardados');
  }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });
const esCampo = n => { n = n && n.nodeType === 1 ? n : n && n.parentElement; return !!(n && n.closest && n.closest('input,textarea,[contenteditable="true"]')); };
document.addEventListener('selectstart', e => { if (!esCampo(e.target)) e.preventDefault(); });
document.addEventListener('contextmenu', e => { if (!esCampo(e.target)) e.preventDefault(); });
document.addEventListener('dragstart', e => { if (!esCampo(e.target)) e.preventDefault(); });
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); }, { passive: true });

try { const s = localStorage.getItem('tema'); if (s) document.documentElement.dataset.theme = s; } catch (_) {}
renderFoot(); render();
if (fb) fb.onAuthStateChanged(u => { ready = true; setUser(u); });
document.addEventListener('change', e => {
  if (e.target.id !== 'fi' || !e.target.files[0]) return;
  const im = new Image();
  im.onload = async () => {
    const c = document.createElement('canvas'); c.width = c.height = 160;
    const s = Math.min(im.width, im.height);
    c.getContext('2d').drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, 160, 160);
    const url = c.toDataURL('image/jpeg', 0.8);
    try { await db.collection('perfiles').doc(user.uid).set({ avatar: url }, { merge: true }); perfil = { ...perfil, avatar: url }; render(); toast('Foto actualizada'); }
    catch (er) { toast(errMsg(er)); }
  };
  im.onerror = () => toast('No se pudo leer la imagen.');
  im.src = URL.createObjectURL(e.target.files[0]);
});

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) navigator.serviceWorker.register('sw.js').catch(() => {});

// Teclado: el chat siempre mide justo lo que queda visible, así el campo de texto nunca queda tapado
if (window.visualViewport) {
  const vv = window.visualViewport; let raf = 0;
  const ajusta = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
    const st = document.documentElement.style;
    st.setProperty('--vvh', vv.height + 'px'); st.setProperty('--vvt', vv.offsetTop + 'px');
    if (document.body.classList.contains('inchat')) {
      if (window.scrollY) window.scrollTo(0, 0);
      const m = document.getElementById('msgs'); if (m && m._peg !== false) m.scrollTop = m.scrollHeight;
    }
  }); };
  vv.addEventListener('resize', ajusta); vv.addEventListener('scroll', ajusta); ajusta();
}
document.addEventListener('focusin', e => {
  if (!e.target || !/^(cm|iam)$/.test(e.target.id)) return;
  [60, 250, 500].forEach(ms => setTimeout(() => {
    window.scrollTo(0, 0);
    const cf = e.target.closest('.chatfull'), m = cf && cf.querySelector('.msgs'); if (m) m.scrollTop = m.scrollHeight;
  }, ms));
});

if ('serviceWorker' in navigator && navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { if (window._rl) return; window._rl = 1; location.reload(); });
