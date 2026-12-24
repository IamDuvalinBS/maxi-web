// Assets (solo owners): pantalla propia. Firestore: assets/{id}/items/{item}/partes/{n}
const AS = { lista: null, id: null, items: null, url: {}, max: 12, hoja: null, sube: null, ts: false };
const AS_MAX = 4 * 1024 * 1024, AS_TROZO = 900000, AS_OK = /^(image\/(gif|jpeg|png|webp)|video\/mp4)$/;
const asRef = id => db.collection('assets').doc(id);
const asGrupos = () => db.collection('assets').doc('_sec').collection('items'); // secciones (mismas reglas que assets)
const asEnSec = sec => (AS.lista || []).filter(c => ((AS.grupos || []).some(g => g.id === c.sec) ? c.sec : '') === sec);
const asPeso = b => b < 1048576 ? Math.ceil(b / 1024) + ' KB' : (b / 1048576).toFixed(1) + ' MB';
const asMedia = it => !AS.url[it.id] ? `<i class="asw" data-w="${it.id}"></i>` : it.tipo === 'video/mp4' ? `<video src="${AS.url[it.id]}" autoplay loop muted playsinline></video>` : `<img src="${AS.url[it.id]}" alt="" decoding="async">`;

// ───────── velocidad: cargas en paralelo, caché en el dispositivo, sin redibujar de más ─────────
AS.cargando = {}; AS.tipo = {};
const asLS = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || 'null'); localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} return null; };
const asCh = () => window.caches ? caches.open('as-blobs-v1').catch(() => null) : Promise.resolve(null);   // los archivos ya vistos quedan guardados: reabrir es instantáneo
async function asPool(lista, n, fn) { // hace varias tareas a la vez (n) en vez de una por una
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, lista.length) }, async () => { while (i < lista.length) { const x = lista[i++]; try { await fn(x); } catch (_) {} } }));
}
function asArchivo(id, it) {
  if (AS.url[it.id]) return Promise.resolve();
  AS.tipo[it.id] = it.tipo;
  return AS.cargando[it.id] ||= (async () => {       // si ya se está bajando, se espera ese mismo (no se baja dos veces)
    try {
      const ch = await asCh(); let blob = null;
      const guardado = ch && await ch.match('/_as/' + it.id).catch(() => null);
      if (guardado) blob = await guardado.blob();
      if (!blob) {
        const s = await asRef(id).collection('items').doc(it.id).collection('partes').get();
        if (it.partes && s.size < it.partes) throw new Error('incompleto');
        blob = new Blob(s.docs.sort((a, b) => a.id - b.id).map(d => d.data().d.toUint8Array()), { type: it.tipo });
        if (ch) ch.put('/_as/' + it.id, new Response(blob, { headers: { 'content-type': it.tipo } })).catch(() => {});
      }
      AS.url[it.id] = URL.createObjectURL(blob);
    } finally { delete AS.cargando[it.id]; }
  })();
}
function asOlvida(itemId) { // un archivo borrado o reemplazado sale también del caché del dispositivo
  if (AS.url[itemId]) { URL.revokeObjectURL(AS.url[itemId]); delete AS.url[itemId]; }
  asCh().then(ch => ch && ch.delete('/_as/' + itemId)).catch(() => {});
}
// Cuando llega un archivo se cambia SOLO su hueco gris (no se redibuja toda la pantalla ni se reinician los demás videos)
function asPatch(itemId) {
  if (!asRoot || !AS.url[itemId]) return;
  const hueco = `<i class="asw" data-w="${itemId}"></i>`, media = asMedia({ id: itemId, tipo: AS.tipo[itemId] });
  const els = asRoot.querySelectorAll(`[data-w="${itemId}"]`);
  if (!els.length) return;
  els.forEach(el => { el.outerHTML = media; });
  for (const el of [asRoot.children[0], asRoot.children[2]]) if (el && el._h) el._h = el._h.split(hueco).join(media);
  asVis();
}
// Los videos fuera de pantalla se pausan (con muchos GIFs el teléfono se trababa)
let asIo;
function asVis() {
  if (!asRoot || !('IntersectionObserver' in window)) return;
  asIo ||= new IntersectionObserver(es => es.forEach(e => { const v = e.target; if (!v.isConnected) { asIo.unobserve(v); return; } if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }), { rootMargin: '150px' });
  asRoot.querySelectorAll('video').forEach(v => { if (!v._io) { v._io = 1; asIo.observe(v); } });
}

async function asCarga() {
  try {
    if (!AS.lista) { const c = asLS('as_lista'); if (c && c.l) { AS.grupos = c.g || []; AS.lista = c.l; asPinta(); } }   // muestra lo último que viste al instante
    const [s, g] = await Promise.all([db.collection('assets').get(), asGrupos().get()]);
    const antes = new Map((AS.lista || []).map(c => [c.id, c.portada]));
    AS.grupos = g.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.creado - b.creado);
    AS.lista = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.id.localeCompare(b.id)).map(c => ({ ...c, portada: antes.get(c.id) }));
    asPinta();
    await asPool(AS.lista, 6, async c => {   // portadas de varias carpetas a la vez
      const vieja = c.portada;
      if (vieja) asArchivo(c.id, vieja).then(() => asPatch(vieja.id)).catch(() => {});
      const p = await asRef(c.id).collection('items').limit(1).get();
      if (p.empty) { if (c.portada) { c.portada = null; asPinta(); } return; }
      const nueva = { id: p.docs[0].id, ...p.docs[0].data() };
      if (vieja && vieja.id === nueva.id) { c.portada = nueva; return; }
      c.portada = nueva; await asArchivo(c.id, nueva); asPinta();
    });
    asLS('as_lista', { g: AS.grupos, l: AS.lista });
  } catch (e) { AS.lista = AS.lista || []; toast(errMsg(e)); asPinta(); }
}
async function asAbre(id) {
  if (AS.id !== id) { AS.id = id; AS.items = asLS('as_it_' + id); AS.max = 12; if (AS.items) asMiniaturas(); }
  asPinta();
  try {
    const s = await asRef(id).collection('items').get();
    if (AS.id !== id) return;
    AS.items = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.creado - a.creado);
    asLS('as_it_' + id, AS.items);
    asPinta(); asMiniaturas();
  } catch (e) { AS.items = AS.items || []; toast(errMsg(e)); asPinta(); }
}
async function asMiniaturas() {
  const id = AS.id, falta = (AS.items || []).slice(0, AS.max).filter(it => !AS.url[it.id]);
  await asPool(falta, 5, async it => {       // 5 miniaturas a la vez, cada una aparece apenas llega
    if (AS.id !== id) return;
    await asArchivo(id, it);
    if (AS.id === id) asPatch(it.id);
  });
}
async function asSube(files) {
  const id = AS.id, lista = [...files], validos = lista.filter(f => AS_OK.test(f.type) && f.size <= (f.type === 'image/gif' ? 5 * AS_MAX : AS_MAX));
  if (validos.length < lista.length) toast('GIF hasta 20 MB; MP4 o imagen hasta 4 MB.');
  // Copia TODOS los archivos a la memoria de inmediato. En el acceso directo de Chrome (app instalada) el permiso para leer
  // el archivo elegido se pierde si esperas (por ejemplo mientras se convierte el GIF anterior) y sale "The requested file could not be read".
  const buenos = [], ilegibles = [];
  await Promise.all(validos.map(f => f.arrayBuffer().then(
    ab => buenos.push(new File([ab], f.name, { type: f.type, lastModified: f.lastModified })),
    () => ilegibles.push(f.name))));
  if (ilegibles.length) toast('No pude leer ' + ilegibles.join(', ') + '. Elígelo de nuevo desde Archivos o Galería (no desde Recientes ni la nube).');
  if (!buenos.length) return;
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

// ───────── Mejorar a Full HD (en el teléfono) ─────────
const asMedida = (w, h) => { const e = Math.min(1920 / Math.max(w, h), 1080 / Math.min(w, h)); return { e, W: Math.round(w * e / 2) * 2, H: Math.round(h * e / 2) * 2 }; };
function asLienzo(W, H) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  return [c, x];
}
async function asFotoHD(blob) {
  const img = await createImageBitmap(blob), m = asMedida(img.width, img.height);
  if (m.e <= 1.05) return null;
  const [c, x] = asLienzo(m.W, m.H); x.drawImage(img, 0, 0, m.W, m.H);
  const src = x.getImageData(0, 0, m.W, m.H), out = x.createImageData(m.W, m.H), d = src.data, o = out.data, fila = m.W * 4;
  o.set(d);
  for (let y = 1; y < m.H - 1; y++) for (let i = y * fila + 4; i < (y + 1) * fila - 4; i++) {
    if (i % 4 !== 3) o[i] = d[i] * 2 - (d[i - 4] + d[i + 4] + d[i - fila] + d[i + fila]) / 4; // enfoque
  }
  x.putImageData(out, 0, 0);
  for (const q of [.92, .84, .72]) {
    const r = await new Promise(ok => c.toBlob(ok, 'image/webp', q));
    if (r && r.size <= AS_MAX) return r;
  }
  return null;
}
async function asVideoHD(blob) {
  if (!window.VideoEncoder) throw new Error('Este navegador no puede convertir videos. Usa Chrome actualizado.');
  await asLib();
  const v = document.createElement('video'), url = URL.createObjectURL(blob);
  let enc;
  try {
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    await new Promise((ok, mal) => { v.onloadeddata = ok; v.onerror = () => mal(new Error('video dañado')); v.src = url; });
    const dur = v.duration, m = asMedida(v.videoWidth, v.videoHeight), fps = 24;
    if (m.e <= 1.05 || !(dur > 0 && dur <= 20)) return null;
    const cfg = { codec: 'avc1.640028', width: m.W, height: m.H, framerate: fps, bitrate: Math.round(Math.min(8e6, 3.3 * 8388608 / dur)) };
    if (!(await VideoEncoder.isConfigSupported(cfg)).supported) throw new Error('Este teléfono no puede codificar Full HD');
    const mux = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: 'avc', width: m.W, height: m.H }, fastStart: 'in-memory' });
    let fallo;
    enc = new VideoEncoder({ output: (c, meta) => mux.addVideoChunk(c, meta), error: e => fallo = e });
    enc.configure(cfg);
    const [c, x] = asLienzo(m.W, m.H), total = Math.max(1, Math.round(dur * fps));
    for (let i = 0; i < total; i++) {
      const t = Math.min(dur - .001, i / fps + .001);
      if (Math.abs(v.currentTime - t) > .0005) await new Promise(ok => { v.onseeked = ok; v.currentTime = t; });
      x.drawImage(v, 0, 0, m.W, m.H);
      const cuadro = new VideoFrame(c, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
      enc.encode(cuadro, { keyFrame: i % 48 === 0 }); cuadro.close();
      if (enc.encodeQueueSize > 8) await enc.flush();
    }
    await enc.flush();
    if (fallo) throw fallo;
    mux.finalize();
    const r = new Blob([mux.target.buffer], { type: 'video/mp4' });
    return r.size <= AS_MAX ? r : null;
  } finally { if (enc && enc.state !== 'closed') enc.close(); URL.revokeObjectURL(url); }
}
async function asMejora() {
  const id = AS.id, lista = (AS.items || []).filter(it => !it.hd);
  if (!lista.length) { toast('Todo en esta carpeta ya está revisado'); return; }
  let hechos = 0, igual = 0, error = '';
  for (let n = 0; n < lista.length; n++) {
    const it = lista[n];
    AS.hd = { n: n + 1, de: lista.length }; asPinta();
    try {
      await asArchivo(id, it);
      let blob = await (await fetch(AS.url[it.id])).blob();
      if (it.tipo === 'image/gif') blob = await asComprime(new File([blob], 'a.gif', { type: it.tipo }));
      if (blob.type === 'image/gif') { igual++; continue; }
      const f = blob.type === 'video/mp4' ? await asVideoHD(blob) : await asFotoHD(blob);
      const viejo = asRef(id).collection('items').doc(it.id);
      if (!f) { await viejo.update({ hd: true }); it.hd = true; igual++; continue; }
      const b = new Uint8Array(await f.arrayBuffer()), ref = asRef(id).collection('items').doc(), lote = db.batch();
      const partes = Math.ceil(b.length / AS_TROZO);
      for (let i = 0; i < partes; i++) lote.set(ref.collection('partes').doc(String(i)), { d: firebase.firestore.Blob.fromUint8Array(b.slice(i * AS_TROZO, (i + 1) * AS_TROZO)) });
      lote.set(ref, { tipo: f.type, peso: f.size, partes, por: user.uid, creado: it.creado, hd: true });
      for (let i = 0; i < it.partes; i++) lote.delete(viejo.collection('partes').doc(String(i)));
      lote.delete(viejo);
      await lote.commit(); asOlvida(it.id); hechos++;
    } catch (e) { error = errMsg(e); }
  }
  AS.hd = null;
  toast(`HD: ${hechos} mejorados, ${igual} sin cambios${error ? '. Error: ' + error : ''}`);
  asCarga(); if (AS.id === id) asAbre(id);
}

// Pasa un solo GIF/foto a otra carpeta. Todo va en un lote: o se mueve completo o no cambia nada
async function asLlevar(itemId, destino) {
  const origen = AS.id, it = (AS.items || []).find(x => x.id === itemId);
  if (!it || destino === origen || AS.moviendo) return;
  AS.moviendo = true; toast('Moviendo…');
  try {
    const viejo = asRef(origen).collection('items').doc(itemId), nuevo = asRef(destino).collection('items').doc(itemId);
    const s = await viejo.collection('partes').get();
    if (s.size < it.partes) throw new Error('El archivo está incompleto, no se movió');
    const { id, ...datos } = it, lote = db.batch(), mas = n => firebase.firestore.FieldValue.increment(n);
    s.docs.forEach(d => { lote.set(nuevo.collection('partes').doc(d.id), d.data()); lote.delete(d.ref); });
    lote.set(nuevo, { ...datos, por: user.uid });
    lote.delete(viejo);
    lote.update(asRef(origen), { n: mas(-1) });
    lote.update(asRef(destino), { n: mas(1) });
    await lote.commit();
    AS.hoja = null;
    AS.items = AS.items.filter(x => x.id !== itemId); asLS('as_it_' + origen, AS.items);
    toast('Movido a ' + asNom(asDe(destino)));
    asCarga(); if (AS.id === origen) asAbre(origen);
  } finally { AS.moviendo = false; }
}
function asDestinos() {
  const gs = [...(AS.grupos || []), { id: '', nombre: 'Sin sección' }];
  return gs.map(g => {
    const cs = asEnSec(g.id).filter(c => c.id !== AS.id);
    return cs.length ? `<p>${esc(g.nombre)}</p>${cs.map(c => `<button class="asbtn full" data-a="asllevar" data-id="${esc(c.id)}">${esc(asNom(c))}</button>`).join('')}` : '';
  }).join('') || '<p>No hay otra carpeta. Crea una primero.</p>';
}

// ───────── guía de la API (la ve cualquiera) ─────────
const asLink = id => `${location.origin}/api/assets/${id}?key=${AS.key || 'TU_API_KEY'}`;
const asAzar = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');
const asNom = c => c ? c.nombre || c.id : '';
const asDe = id => (AS.lista || []).find(c => c.id === id);
// Key del usuario (una, se crea sola) y lista de secciones
async function asMiKey() {
  if (AS.uid === user.uid) return;
  AS.uid = user.uid; AS.key = null; AS.secs = null;
  try {
    const q = await db.collection('apikeys').where('uid', '==', user.uid).limit(1).get();
    if (!q.empty) AS.key = q.docs[0].id;
    else { const k = 'mb_' + asAzar(24); await db.collection('apikeys').doc(k).set({ uid: user.uid, creado: Date.now() }); AS.key = k; }
    render(); asPinta();
    const r = await (await fetch('/api/assets?key=' + AS.key)).json();
    if (!r.ok) toast(r.error);
    AS.secs = r.secciones || [];
  } catch (e) { AS.uid = null; toast(errMsg(e)); return; }
  render(); asPinta();
}
const AS_LANG = { curl: 'cURL', js: 'JavaScript', ts: 'TypeScript', py: 'Python' };
const asCodigo = (id, l) => ({
  curl: `curl "${asLink(id)}" -o archivo`,
  js: `const res = await fetch('${asLink(id)}')\nconst archivo = Buffer.from(await res.arrayBuffer()) // tu gif o foto\nconst tipo = res.headers.get('content-type') // video/mp4, image/gif...`,
  ts: `const res = await fetch('${asLink(id)}')\nconst archivo: Buffer = Buffer.from(await res.arrayBuffer()) // tu gif o foto\nconst tipo: string = res.headers.get('content-type') ?? '' // video/mp4, image/gif...`,
  py: `import requests\n\nres = requests.get('${asLink(id)}')\narchivo = res.content  # tu gif o foto\ntipo = res.headers['content-type']  # video/mp4, image/gif...`
})[l];
const asColorea = c => c.split(/('[^'\n]*'|"[^"\n]*"|\/\/.*|#.*|\b(?:import|type|const|await|if|as|true|false)\b|\b\d+\b|\b[A-Za-z_]\w*(?=\())/).map((p, i) =>
  i % 2 ? `<span class="${/^(\/\/|#)/.test(p) ? 'cc' : /^['"]/.test(p) ? 'cs' : /^(import|type|const|await|if|as)$/.test(p) ? 'ck' : 'cf'}">${esc(p)}</span>` : esc(p)).join('');

function apiGuia() {
  const id = AS.id || AS.secs?.[0]?.id || 'ID', l = AS.lang || 'curl';
  const resp = `200 OK\ncontent-type: video/mp4\nx-asset-id: abc123\n\n(el archivo)`;
  const respJson = `{\n  "ok": true,\n  "id": "${id}",\n  "tipo": "video/mp4",\n  "url": "${location.origin}/api/assets/${id}/abc123?key=..."\n}`;
  return `<div class="apg"><h2>Guía de inicio</h2><p>Pide con el ID de una carpeta y tu key, y recibes un archivo al azar.</p>
    <div class="aplink"><span><b>Tu API key</b><code>${esc(AS.key || 'Creando…')}</code></span><button class="asbtn" data-a="apkey">Copiar</button></div>
    <h3>Carpetas</h3><div class="apsecs">${!AS.secs ? '<p>Cargando…</p>' : AS.secs.map(c => `<button data-a="apid" data-id="${esc(c.id)}"><b>${esc(c.nombre)}</b><code>ID: ${esc(c.id)}</code><small>${c.archivos} archivos · copiar ID</small></button>`).join('') || '<p>Aún no hay carpetas.</p>'}</div>
    <div class="apbox"><nav>${Object.entries(AS_LANG).map(([k, n]) => `<button class="${k === l ? 'on' : ''}" data-a="apl" data-l="${k}">${n}</button>`).join('')}<button data-a="apcopia" aria-label="Copiar código">⧉</button></nav><pre>${asColorea(asCodigo(id, l))}</pre></div>
    <div class="apbox"><header><b>● Lo que te responde</b><small>solo ejemplo</small></header><pre>${asColorea(resp)}</pre></div>
    <p>Te devuelve el archivo mismo, úsalo donde tu bot mande imágenes o videos. Si el <b>content-type</b> es video/mp4, mándalo como GIF.</p>
    <p>¿Solo quieres la dirección en vez del archivo? Agrega <b>&amp;json=1</b> al link y responde:</p>
    <div class="apbox"><header><b>● Con &amp;json=1</b><small>solo ejemplo</small></header><pre>${asColorea(respJson)}</pre></div></div>`;
}
const apiView = () => { queueMicrotask(asMiKey); return `<section class="card">${apiGuia()}</section>`; };
MODS.push(async (a, t) => {
  if (!['apl', 'apcopia', 'aplink', 'apkey', 'apid'].includes(a)) return false;
  if (a === 'apl') { AS.lang = t.dataset.l; render(); asPinta(); return true; }
  try { await navigator.clipboard.writeText(a === 'aplink' ? asLink(AS.id) : a === 'apkey' ? AS.key : a === 'apid' ? t.dataset.id : asCodigo(AS.id || AS.secs?.[0]?.id || 'ID', AS.lang || 'curl')); toast('Copiado'); } catch (_) { toast('No se pudo copiar'); }
  return true;
});

// ───────── pantalla ─────────
const asX = a => `<button class="asi" data-a="${a}" aria-label="Cerrar">${ic('close', 22)}</button>`;
const asCab = (izq, titulo) => `<header>${izq}<b>${titulo}</b><span class="sp"></span><button class="asi q" data-a="asayuda" aria-label="Ayuda">?</button></header>`;
const asVolver = '<button class="asi" data-a="asback" aria-label="Volver">‹</button>';
function asCuerpo() {
  const l = AS.lista;
  if (!AS.id && AS.sec == null) {
    const gs = [...(AS.grupos || [])]; if (asEnSec('').length) gs.push({ id: '', nombre: 'Sin sección' });
    return `${asCab(`<a class="asi" href="#inicio" aria-label="Salir">${ic('close', 22)}</a>${logo()}`, brand())}
    <div class="asscroll"><div class="ti">${ic('crown', 24, 'yl')}<span>Assets del bot</span></div><p>${l ? `${(AS.grupos || []).length} secciones, ${l.length} carpetas, ${l.reduce((n, c) => n + (c.n || 0), 0)} archivos` : 'Abriendo…'}</p>
    <div class="assecs">${gs.map((g, i) => { const cs = asEnSec(g.id), ps = cs.filter(c => c.portada).slice(0, 3); return `<button class="ascard t${i % 5}" data-a="assec" data-id="${esc(g.id)}"><span class="astxt"><b>${esc(g.nombre)}</b><small>${cs.length} carpetas · ${cs.reduce((n, c) => n + (c.n || 0), 0)} archivos</small></span><span class="asfan">${ps.length ? ps.map(c => `<i>${asMedia(c.portada)}</i>`).join('') : `<em>${esc([...g.nombre][0])}</em>`}</span></button>`; }).join('')}</div>
    ${l && !gs.length ? '<p>Crea tu primera sección, por ejemplo Keke.</p>' : ''}</div>
    <button class="asfab" data-a="asnueva">${ic('plus', 22)} Nueva sección</button>`;
  }
  if (!AS.id) {
    const cs = asEnSec(AS.sec), g = (AS.grupos || []).find(x => x.id === AS.sec);
    return `${asCab(asVolver, esc(g ? g.nombre : 'Sin sección'))}
    <div class="asscroll"><div class="asg2">${cs.map((c, i) => `<button class="asfo t${i % 5}" data-a="asopen" data-id="${esc(c.id)}">${c.portada ? asMedia(c.portada) : `<em>${esc([...asNom(c)][0])}</em>`}<span><b>${esc(asNom(c))}</b><small>${c.n || 0} archivos · ID ${esc(c.id)}</small></span></button>`).join('')}</div>
    ${cs.length ? '' : `<p>Sección vacía. Crea una carpeta de GIFs o fotos.</p>${g ? '<button class="asbtn" data-a="asdropsec">Eliminar sección</button>' : ''}`}</div>
    ${g ? `<button class="asfab" data-a="asnueva">${ic('plus', 22)} Nueva carpeta</button>` : ''}`;
  }
  const it_ = AS.items;
  return `${asCab(asVolver, esc(asNom(asDe(AS.id)) || AS.id))}
  <div class="asscroll"><div class="aplink"><span><b>ID: ${esc(AS.id)}</b><code>${esc(asLink(AS.id))}</code></span><button class="asbtn" data-a="aplink">Copiar</button></div><button class="asmover" data-a="asmover">Mover a otra sección</button>${it_?.length ? `<button class="asmover" data-a="ashd">${AS.hd ? `Mejorando ${AS.hd.n} de ${AS.hd.de}, no salgas` : 'Mejorar todo a Full HD'}</button>` : ''}${!it_ ? '<p>Cargando…</p>' : `<div class="asm">${it_.slice(0, AS.max).map(it => `<button data-a="asver" data-id="${it.id}">${asMedia(it)}<small>${asPeso(it.peso)}</small></button>`).join('')}</div>
  ${it_.length > AS.max ? '<button class="asbtn" data-a="asmore">Ver más</button>' : ''}${it_.length ? '' : '<p>Carpeta vacía. Sube tu primer GIF.</p><button class="asbtn" data-a="asdrop">Eliminar carpeta</button>'}`}</div>
  <label class="asfab">${AS.sube ? `<i class="aspin"></i> Subiendo ${AS.sube.n} de ${AS.sube.de}` : `${ic('plus', 22)} Subir GIFs<input id="asfile" type="file" multiple accept="image/gif,image/jpeg,image/png,image/webp,video/mp4">`}</label>`;
}
function asHoja() {
  const h = AS.hoja, id = AS.id || 'keke';
  if (h === 'nueva') { const q = AS.sec == null ? 'sección' : 'carpeta'; return `${asX('ascierra')}<h2>Nueva ${q}</h2><div class="asn"><input id="asid" maxlength="24" placeholder="Nombre, ej: Keke" autocomplete="off" enterkeyhint="done" aria-label="Nombre"></div><button class="asbtn full" data-a="asnew">Crear ${q}</button>`; }
  if (h === 'mover') return `${asX('ascierra')}<h2>Mover a</h2>${(AS.grupos || []).map(g => `<button class="asbtn full" data-a="asponer" data-id="${esc(g.id)}">${esc(g.nombre)}</button>`).join('') || '<p>Primero crea una sección.</p>'}`;
  if (h === 'destino') return `${asX('ascierra')}<h2>Cambiar a carpeta</h2>${asDestinos()}`;
  if (h === 'ayuda') return `${asX('ascierra')}${apiGuia()}`;
  const it = h && AS.items && AS.items.find(x => x.id === h);
  return it ? `${asX('ascierra')}<div class="asbig">${asMedia(it)}</div><p>${asPeso(it.peso)}</p><button class="asbtn full" data-a="ascambia" data-id="${it.id}">Cambiar carpeta</button><button class="asbtn full red" data-a="asdel" data-id="${it.id}">Borrar</button>` : '';
}
// Cada capa abierta (carpeta, panel) suma un paso al historial para que "atrás" solo cierre esa capa
let asHist = 0, asIgnora = false;
function asAtras() {
  if (page() !== 'assets') return;
  const quiero = (AS.sec != null ? 1 : 0) + (AS.id ? 1 : 0) + (AS.hoja ? 1 : 0);
  while (asHist < quiero) { history.pushState({ as: ++asHist }, ''); }
  if (asHist > quiero) { const n = quiero - asHist; asHist = quiero; asIgnora = true; history.go(n); }
}
addEventListener('popstate', () => {
  if (asIgnora) { asIgnora = false; return; }
  if (!asHist || page() !== 'assets') return;
  asHist--;
  if (AS.hoja) AS.hoja = null; else if (AS.id) AS.id = null; else AS.sec = null;
  asPinta();
});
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
  asAtras();
  const bs = getComputedStyle(document.body);
  asRoot.style.background = bs.background;
  const [main, , hoja] = asRoot.children, a = asCuerpo(), b = asHoja();
  if (main._h !== a) { const y = main.querySelector('.asscroll')?.scrollTop; main._h = a; main.innerHTML = a; if (y) main.querySelector('.asscroll').scrollTop = y; }
  if (b && hoja._h !== b) { hoja._h = b; hoja.innerHTML = b; } // la hoja no se redibuja mientras escribes
  if (!b) hoja._h = null;
  hoja.className = 'assheet' + (b ? ' on' : '') + (AS.hoja === 'codigo' ? ' code' : '');
  asVis();
}
function assetsView() {
  if (!owner) return `<section class="card"><p class="mu">Esta sección es solo para owners.</p></section>`;
  queueMicrotask(() => { asMiKey(); asPinta(); if (!AS.lista && !AS.pide) { AS.pide = true; asCarga(); } });
  return '';
}
addEventListener('hashchange', () => { if (page() !== 'assets') { AS.hoja = null; AS.id = null; AS.sec = null; asHist = 0; } asPinta(); });
document.addEventListener('change', e => { if (e.target.id === 'asfile' && e.target.files.length) { const fs = [...e.target.files]; asSube(fs); e.target.value = ''; } });
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.id === 'asid') document.querySelector('[data-a=asnew]').click();
  if (e.key === 'Escape' && AS.hoja) { AS.hoja = null; asPinta(); }
});
MODS.push(async (a, t) => {
  if (!a.startsWith('as')) return false;
  if (!owner) return true;
  try {
    if (a === 'asayuda') { AS.hoja = 'ayuda'; asMiKey(); }
    else if (a === 'asnueva') AS.hoja = 'nueva';
    else if (a === 'ascierra') AS.hoja = null;
    else if (a === 'asjs' || a === 'asts') { AS.ts = a === 'asts'; AS.hoja = 'codigo'; }
    else if (a === 'ascopia') { await navigator.clipboard.writeText(asCodigo(AS.id || 'keke', AS.ts)); toast('Código copiado'); }
    else if (a === 'asver') AS.hoja = t.dataset.id;
    else if (a === 'asnew') {
      const nombre = $('#asid').value.trim();
      if ([...nombre].length < 2) { toast('Escribe al menos 2 caracteres'); return true; }
      const enSec = AS.sec != null, ya = (enSec ? asEnSec(AS.sec) : AS.grupos || []).some(x => asNom(x).toLowerCase() === nombre.toLowerCase());
      if (ya) { toast('Ya existe ese nombre'); return true; }
      const id = asAzar(8), datos = { nombre, por: user.uid, creado: Date.now() };
      if (enSec) await asRef(id).set({ ...datos, sec: AS.sec, n: 0 }); else await asGrupos().doc(id).set(datos);
      AS.hoja = null; document.activeElement.blur(); await asCarga(); if (enSec) asAbre(id); else AS.sec = id;
    }
    else if (a === 'assec') AS.sec = t.dataset.id;
    else if (a === 'asmover') AS.hoja = 'mover';
    else if (a === 'asponer') { await asRef(AS.id).update({ sec: t.dataset.id }); AS.sec = t.dataset.id; AS.hoja = null; toast('Carpeta movida'); await asCarga(); }
    else if (a === 'asdropsec') { await asGrupos().doc(AS.sec).delete(); AS.sec = null; await asCarga(); }
    else if (a === 'asopen') asAbre(t.dataset.id);
    else if (a === 'asback') { if (AS.id) AS.id = null; else AS.sec = null; }
    else if (a === 'ashd') {
      if (AS.hd) return true;
      if (!t.dataset.seguro) { t.dataset.seguro = 1; t.textContent = 'Reemplaza los originales. Toca otra vez'; return true; }
      asMejora();
    }
    else if (a === 'ascambia') { AS.mueve = t.dataset.id; AS.hoja = 'destino'; }
    else if (a === 'asllevar') await asLlevar(AS.mueve, t.dataset.id);
    else if (a === 'asmore') { AS.max += 12; asMiniaturas(); }
    else if (a === 'asdel') {
      if (!t.dataset.seguro) { t.dataset.seguro = 1; t.textContent = 'Toca otra vez para borrar'; return true; }
      const it = AS.items.find(x => x.id === t.dataset.id), ref = asRef(AS.id).collection('items').doc(it.id), lote = db.batch();
      for (let i = 0; i < it.partes; i++) lote.delete(ref.collection('partes').doc(String(i)));
      lote.delete(ref); lote.update(asRef(AS.id), { n: firebase.firestore.FieldValue.increment(-1) });
      await lote.commit(); asOlvida(it.id); AS.hoja = null; asCarga(); asAbre(AS.id);
    }
    else if (a === 'asdrop') { await asRef(AS.id).delete(); AS.id = null; asCarga(); }
    asPinta();
  } catch (e) { toast(errMsg(e)); }
  return true;
});
