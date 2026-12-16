// Assets (solo owners): pantalla propia. Firestore: assets/{id}/items/{item}/partes/{n}
const AS = { lista: null, id: null, items: null, url: {}, max: 12, hoja: null, sube: null, ts: false };
const AS_MAX = 4 * 1024 * 1024, AS_TROZO = 900000, AS_OK = /^(image\/(gif|jpeg|png|webp)|video\/mp4)$/;
const asRef = id => db.collection('assets').doc(id);
const asPeso = b => b < 1048576 ? Math.ceil(b / 1024) + ' KB' : (b / 1048576).toFixed(1) + ' MB';
const asMedia = it => !AS.url[it.id] ? '<i class="asw"></i>' : it.tipo === 'video/mp4' ? `<video src="${AS.url[it.id]}" autoplay loop muted playsinline></video>` : `<img src="${AS.url[it.id]}" alt="">`;

async function asArchivo(id, it) {
  if (AS.url[it.id]) return;
  const s = await asRef(id).collection('items').doc(it.id).collection('partes').get();
  AS.url[it.id] = URL.createObjectURL(new Blob(s.docs.sort((a, b) => a.id - b.id).map(d => d.data().d.toUint8Array()), { type: it.tipo }));
}
async function asCarga() {
  try {
    const s = await db.collection('assets').get();
    AS.lista = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.id.localeCompare(b.id));
    asPinta();
    for (const c of AS.lista) { // portada de cada carpeta
      const p = await asRef(c.id).collection('items').limit(1).get();
      if (p.empty) { c.portada = null; continue; }
      c.portada = { id: p.docs[0].id, ...p.docs[0].data() };
      await asArchivo(c.id, c.portada); asPinta();
    }
  } catch (e) { AS.lista = AS.lista || []; toast(errMsg(e)); asPinta(); }
}
async function asAbre(id) {
  if (AS.id !== id) { AS.id = id; AS.items = null; AS.max = 12; }
  asPinta();
  try {
    const s = await asRef(id).collection('items').get();
    if (AS.id !== id) return;
    AS.items = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.creado - a.creado);
    asPinta(); asMiniaturas();
  } catch (e) { AS.items = []; toast(errMsg(e)); asPinta(); }
}
async function asMiniaturas() {
  const id = AS.id;
  for (const it of (AS.items || []).slice(0, AS.max)) {
    try { await asArchivo(id, it); } catch (_) { continue; }
    if (AS.id !== id) return;
    asPinta();
  }
}
async function asSube(files) {
  const id = AS.id, buenos = [...files].filter(f => AS_OK.test(f.type) && f.size <= (f.type === 'image/gif' ? 5 * AS_MAX : AS_MAX));
  if (buenos.length < files.length) toast('GIF hasta 20 MB; MP4 o imagen hasta 4 MB.');
  let n = 0, antes = 0, despues = 0;
  try {
    for (const original of buenos) {
      AS.sube = { n: n + 1, de: buenos.length }; asPinta();
      const f = await asComprime(original);
      if (f.size > AS_MAX) { toast(original.name + ' pesa más de 4 MB, no se subió.'); continue; }
      const b = new Uint8Array(await f.arrayBuffer()), ref = asRef(id).collection('items').doc(), lote = db.batch();
      const partes = Math.ceil(b.length / AS_TROZO);
      for (let i = 0; i < partes; i++) lote.set(ref.collection('partes').doc(String(i)), { d: firebase.firestore.Blob.fromUint8Array(b.slice(i * AS_TROZO, (i + 1) * AS_TROZO)) });
      lote.set(ref, { tipo: f.type, peso: f.size, partes, por: user.uid, creado: Date.now() });
      lote.update(asRef(id), { n: firebase.firestore.FieldValue.increment(1) });
      await lote.commit(); n++; antes += original.size; despues += f.size;
    }
    if (n) toast(`Listo: ${asPeso(antes)} → ${asPeso(despues)}`);
  } catch (e) { toast(errMsg(e)); }
  AS.sube = null; asCarga(); if (AS.id === id) asAbre(id);
}

// GIF -> MP4 en el teléfono: misma resolución y tiempos, muchísimo menos peso
let asMux;
const asLib = () => window.Mp4Muxer ? Promise.resolve() : (asMux ||= new Promise((ok, mal) => {
  const s = document.createElement('script');
  s.src = 'https://cdn.jsdelivr.net/npm/mp4-muxer@5.1.3/build/mp4-muxer.min.js';
  s.onload = ok; s.onerror = () => { asMux = null; s.remove(); mal(); }; document.head.append(s);
}));
async function asComprime(f) {
  if (f.type !== 'image/gif' || !window.ImageDecoder || !window.VideoEncoder) return f;
  let dec, enc;
  try {
    await asLib();
    dec = new ImageDecoder({ data: await f.arrayBuffer(), type: f.type });
    await dec.tracks.ready; await dec.completed;
    const total = dec.tracks.selectedTrack.frameCount;
    if (total < 2) return f;
    let img = (await dec.decode({ frameIndex: 0 })).image;
    const w = img.displayWidth, h = img.displayHeight, W = w + (w % 2), H = h + (h % 2);
    const fps = 1e6 / (img.duration || 1e5);
    const cfg = { width: W, height: H, bitrate: Math.round(Math.min(8e6, Math.max(8e5, W * H * fps * .35))), framerate: fps };
    for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42001f']) {
      if ((await VideoEncoder.isConfigSupported({ ...cfg, codec })).supported) { cfg.codec = codec; break; }
    }
    if (!cfg.codec) return f;
    const mux = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: 'avc', width: W, height: H }, fastStart: 'in-memory' });
    let fallo;
    enc = new VideoEncoder({ output: (c, meta) => mux.addVideoChunk(c, meta), error: e => fallo = e });
    enc.configure(cfg);
    const lienzo = document.createElement('canvas'); lienzo.width = W; lienzo.height = H;
    const ctx = lienzo.getContext('2d');
    for (let i = 0, t = 0; i < total; i++) {
      if (i) img = (await dec.decode({ frameIndex: i })).image;
      const dur = img.duration || 1e5;
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); ctx.drawImage(img, 0, 0); img.close();
      const cuadro = new VideoFrame(lienzo, { timestamp: t, duration: dur });
      enc.encode(cuadro, { keyFrame: i % 60 === 0 }); cuadro.close(); t += dur;
    }
    await enc.flush();
    if (fallo) return f;
    mux.finalize();
    const mp4 = new Blob([mux.target.buffer], { type: 'video/mp4' });
    return mp4.size < f.size ? mp4 : f;
  } catch (_) { return f; }
  finally { if (enc && enc.state !== 'closed') enc.close(); if (dec) dec.close(); }
}

// ───────── ejemplo general: cómo cualquier bot saca los GIFs de la página ─────────
const asCodigo = (id, ts) => `// PASO 1: conecta tu bot al mismo Firebase de la página (solo una vez)
import { readFileSync } from 'node:fs'
import { initializeApp, cert } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
${ts ? "import type { WASocket } from '@whiskeysockets/baileys'\n" : ''}
// La llave se descarga en Firebase. Guárdala fuera del repo
const llave = JSON.parse(readFileSync('../llave-firebase.json', 'utf8'))
initializeApp({ credential: cert(llave) })
const db = getFirestore()

// PASO 2: trae un archivo al azar de la carpeta que pidas
${ts ? 'async function traerGif(id: string) {' : 'async function traerGif(id) {'}
  const lista = await db.collection('assets').doc(id).collection('items').get()
  if (lista.empty) return null
  const item = lista.docs[Math.floor(Math.random() * lista.size)]

  // El archivo está guardado en trozos: se ordenan y se unen
  const partes = await item.ref.collection('partes').get()
  const archivo = Buffer.concat(
    partes.docs.sort((a, b) => Number(a.id) - Number(b.id)).map(p => p.data().d)
  )
  return item.data().tipo === 'video/mp4'
    ? { video: archivo, gifPlayback: true }
    : { image: archivo }
}

// PASO 3: llámalo desde cualquier comando, cambiando el ID
${ts ? 'export async function responder(sock: WASocket, chat: string) {' : 'export async function responder(sock, chat) {'}
  const gif = await traerGif('${id}') // el nombre de tu carpeta
  await sock.sendMessage(chat, gif ?? { text: 'Carpeta vacía' })
}`;
const asColorea = c => c.split(/(\/\/.*|'[^'\n]*'|\b(?:import|type|from|export|default|async|await|const|return|satisfies)\b|\b[A-Za-z_]\w*(?=\())/).map((p, i) =>
  i % 2 ? `<span class="${p[0] === '/' ? 'cc' : p[0] === "'" ? 'cs' : /^(import|type|from|export|default|async|await|const|return|satisfies)$/.test(p) ? 'ck' : 'cf'}">${esc(p)}</span>` : esc(p)).join('');

// ───────── pantalla ─────────
const asX = a => `<button class="asi" data-a="${a}" aria-label="Cerrar">${ic('close', 22)}</button>`;
function asCuerpo() {
  if (!AS.id) {
    const l = AS.lista;
    return `<header><a class="asi" href="#inicio" aria-label="Salir">${ic('close', 22)}</a>${logo()}<b>${brand()}</b><span class="sp"></span><button class="asi q" data-a="asayuda" aria-label="Ayuda">?</button></header>
    <div class="asscroll"><div class="ti">${ic('crown', 24, 'yl')}<span>Assets del bot</span></div><p>${l ? `${l.length} carpetas, ${l.reduce((n, c) => n + (c.n || 0), 0)} archivos` : 'Abriendo…'}</p>
    <div class="asg">${(l || []).map(c => `<button class="asf" data-a="asopen" data-id="${esc(c.id)}"><span>${c.portada ? asMedia(c.portada) : `<em>${esc(c.id[0])}</em>`}</span><b>.${esc(c.id)}</b><small>${c.n || 0} archivos</small></button>`).join('')}</div>
    ${l && !l.length ? '<p>Todavía no hay carpetas. Crea la primera, por ejemplo keke.</p>' : ''}</div>
    <button class="asfab" data-a="asnueva">${ic('plus', 22)} Nueva carpeta</button>`;
  }
  const l = AS.items;
  return `<header><button class="asi" data-a="asback" aria-label="Volver">‹</button><b>.${esc(AS.id)}</b><button class="asi q" data-a="asayuda" aria-label="Ayuda">?</button></header>
  <div class="asscroll">${!l ? '<p>Cargando…</p>' : `<div class="asm">${l.slice(0, AS.max).map(it => `<button data-a="asver" data-id="${it.id}">${asMedia(it)}<small>${asPeso(it.peso)}</small></button>`).join('')}</div>
  ${l.length > AS.max ? '<button class="asbtn" data-a="asmore">Ver más</button>' : ''}${l.length ? '' : '<p>Carpeta vacía. Sube tu primer GIF.</p><button class="asbtn" data-a="asdrop">Eliminar carpeta</button>'}`}</div>
  <label class="asfab">${AS.sube ? `<i class="aspin"></i> Subiendo ${AS.sube.n} de ${AS.sube.de}` : `${ic('plus', 22)} Subir GIFs<input id="asfile" type="file" multiple accept="image/gif,image/jpeg,image/png,image/webp,video/mp4">`}</label>`;
}
function asHoja() {
  const h = AS.hoja, id = AS.id || 'keke';
  if (h === 'nueva') return `${asX('ascierra')}<h2>Nueva carpeta</h2><div class="asn"><b>.</b><input id="asid" maxlength="24" placeholder="keke" autocapitalize="off" autocomplete="off" enterkeyhint="done" aria-label="ID"></div><p>Ese será el comando del bot.</p><button class="asbtn full" data-a="asnew">Crear carpeta</button>`;
  if (h === 'ayuda') return `${asX('ascierra')}<h2>¿Cómo saca el bot los GIFs?</h2><p>La página los guarda y el bot los lee de la misma base de datos. Sirve con cualquier comando.</p>
    <ol class="aspasos"><li><b>Aquí en la página</b>Crea una carpeta. Su nombre es el ID, por ejemplo ${esc(id)}.</li><li><b>En Firebase</b>Descarga la llave en Configuración del proyecto, Cuentas de servicio. No la subas a GitHub.</li><li><b>En tu bot</b>Conéctalo con esa llave, pide la carpeta por su ID y manda lo que te devuelva.</li></ol>
    <p>Mira el ejemplo completo y adáptalo a tu forma de escribir comandos:</p>
    <button class="ascard" data-a="asjs"><i>JS</i>Ejemplo en JavaScript</button><button class="ascard" data-a="asts"><i>TS</i>Ejemplo en TypeScript</button>`;
  if (h === 'codigo') return `<div class="asbar">${asX('asayuda')}<b>Ejemplo en ${AS.ts ? 'TypeScript' : 'JavaScript'}</b><button class="asi" data-a="ascopia" aria-label="Copiar">⧉</button></div><pre>${asColorea(asCodigo(id, AS.ts))}</pre>`;
  const it = h && AS.items && AS.items.find(x => x.id === h);
  return it ? `${asX('ascierra')}<div class="asbig">${asMedia(it)}</div><p>${asPeso(it.peso)}</p><button class="asbtn full red" data-a="asdel" data-id="${it.id}">Borrar</button>` : '';
}
let asRoot;
function asPinta() {
  const ver = page() === 'assets' && user && owner;
  if (!asRoot) {
    if (!ver) return;
    asRoot = document.createElement('div'); asRoot.id = 'as';
    asRoot.innerHTML = '<div class="asmain"></div><div class="asveil" data-a="ascierra"></div><div class="assheet" role="dialog"></div>';
    document.body.append(asRoot);
  }
  asRoot.hidden = !ver;
  if (!ver) return;
  const bs = getComputedStyle(document.body);
  asRoot.style.background = bs.background;
  const [main, , hoja] = asRoot.children, a = asCuerpo(), b = asHoja();
  if (main._h !== a) { const y = main.querySelector('.asscroll')?.scrollTop; main._h = a; main.innerHTML = a; if (y) main.querySelector('.asscroll').scrollTop = y; }
  if (b && hoja._h !== b) { hoja._h = b; hoja.innerHTML = b; } // la hoja no se redibuja mientras escribes
  if (!b) hoja._h = null;
  hoja.className = 'assheet' + (b ? ' on' : '') + (AS.hoja === 'codigo' ? ' code' : '');
}
function assetsView() {
  if (!owner) return `<section class="card"><p class="mu">Esta sección es solo para owners.</p></section>`;
  queueMicrotask(() => { asPinta(); if (!AS.lista && !AS.pide) { AS.pide = true; asCarga(); } });
  return '';
}
addEventListener('hashchange', () => { AS.hoja = null; asPinta(); });
document.addEventListener('change', e => { if (e.target.id === 'asfile' && e.target.files.length) asSube(e.target.files); });
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'asid') document.querySelector('[data-a=asnew]').click();
  if (e.key === 'Escape' && AS.hoja) { AS.hoja = null; asPinta(); }
});
MODS.push(async (a, t) => {
  if (!a.startsWith('as')) return false;
  if (!owner) return true;
  try {
    if (a === 'asayuda') AS.hoja = 'ayuda';
    else if (a === 'asnueva') AS.hoja = 'nueva';
    else if (a === 'ascierra') AS.hoja = null;
    else if (a === 'asjs' || a === 'asts') { AS.ts = a === 'asts'; AS.hoja = 'codigo'; }
    else if (a === 'ascopia') { await navigator.clipboard.writeText(asCodigo(AS.id || 'keke', AS.ts)); toast('Código copiado'); }
    else if (a === 'asver') AS.hoja = t.dataset.id;
    else if (a === 'asnew') {
      const id = $('#asid').value.trim().toLowerCase().replace(/^\./, '');
      if (!/^[a-z0-9_-]{2,24}$/.test(id)) { toast('ID de 2 a 24 caracteres: letras, números, - o _'); return true; }
      if ((await asRef(id).get()).exists) toast('Ese ID ya existe, te lo abro.');
      else await asRef(id).set({ n: 0, por: user.uid, creado: Date.now() });
      AS.hoja = null; document.activeElement.blur(); asCarga(); asAbre(id);
    }
    else if (a === 'asopen') asAbre(t.dataset.id);
    else if (a === 'asback') { AS.id = null; }
    else if (a === 'asmore') { AS.max += 12; asMiniaturas(); }
    else if (a === 'asdel') {
      if (!t.dataset.seguro) { t.dataset.seguro = 1; t.textContent = 'Toca otra vez para borrar'; return true; }
      const it = AS.items.find(x => x.id === t.dataset.id), ref = asRef(AS.id).collection('items').doc(it.id), lote = db.batch();
      for (let i = 0; i < it.partes; i++) lote.delete(ref.collection('partes').doc(String(i)));
      lote.delete(ref); lote.update(asRef(AS.id), { n: firebase.firestore.FieldValue.increment(-1) });
      await lote.commit(); AS.hoja = null; asCarga(); asAbre(AS.id);
    }
    else if (a === 'asdrop') { await asRef(AS.id).delete(); AS.id = null; asCarga(); }
    asPinta();
  } catch (e) { toast(errMsg(e)); }
  return true;
});
