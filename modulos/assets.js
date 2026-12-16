// Assets (solo owners): GIFs, videos e imágenes que el bot lee por ID.
// Firestore: assets/{id} -> items/{item} -> partes/{n}  (en trozos, sin Storage de pago)
const AS = { lista: null, id: null, items: null, url: {}, max: 12, ocupado: '' };
const AS_MAX = 4 * 1024 * 1024, AS_TROZO = 900000, AS_OK = /^(image\/(gif|jpeg|png|webp)|video\/mp4)$/;
const asRef = id => db.collection('assets').doc(id);
const asPinta = () => { if (page() === 'assets') render(); };

async function asCarga() {
  try {
    const s = await db.collection('assets').get();
    AS.lista = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.id.localeCompare(b.id));
  } catch (e) { AS.lista = []; toast(errMsg(e)); }
  asPinta();
}
async function asAbre(id) {
  AS.id = id; AS.items = null; AS.max = 12; asPinta();
  try {
    const s = await asRef(id).collection('items').get();
    AS.items = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.creado - a.creado);
  } catch (e) { AS.items = []; toast(errMsg(e)); }
  asPinta(); asMiniaturas();
}
async function asMiniaturas() {
  const id = AS.id;
  for (const it of (AS.items || []).slice(0, AS.max)) {
    if (AS.url[it.id]) continue;
    try {
      const s = await asRef(id).collection('items').doc(it.id).collection('partes').get();
      const trozos = s.docs.sort((a, b) => a.id - b.id).map(d => d.data().d.toUint8Array());
      AS.url[it.id] = URL.createObjectURL(new Blob(trozos, { type: it.tipo }));
    } catch (_) { continue; }
    if (AS.id !== id) return;
    asPinta();
  }
}
const asPeso = b => b < 1048576 ? Math.ceil(b / 1024) + ' KB' : (b / 1048576).toFixed(1) + ' MB';
async function asSube(files) {
  const id = AS.id, buenos = [...files].filter(f => AS_OK.test(f.type) && f.size <= (f.type === 'image/gif' ? 5 * AS_MAX : AS_MAX));
  if (buenos.length < files.length) toast('Algunos no entran: GIF hasta 20 MB; MP4 o imagen hasta 4 MB.');
  let n = 0;
  try {
    for (const original of buenos) {
      AS.ocupado = `Comprimiendo y subiendo ${n + 1} de ${buenos.length}`; asPinta();
      const f = await asComprime(original);
      if (f.size > AS_MAX) { toast(original.name + ' sigue pesando más de 4 MB, no se subió.'); continue; }
      const b = new Uint8Array(await f.arrayBuffer()), ref = asRef(id).collection('items').doc(), lote = db.batch();
      const partes = Math.ceil(b.length / AS_TROZO);
      for (let i = 0; i < partes; i++) lote.set(ref.collection('partes').doc(String(i)), { d: firebase.firestore.Blob.fromUint8Array(b.slice(i * AS_TROZO, (i + 1) * AS_TROZO)) });
      lote.set(ref, { tipo: f.type, peso: f.size, partes, por: user.uid, creado: Date.now() });
      lote.update(asRef(id), { n: firebase.firestore.FieldValue.increment(1) });
      await lote.commit(); n++;
      if (f !== original) toast(`Comprimido: ${asPeso(original.size)} → ${asPeso(f.size)}`);
    }
    if (n > 1) toast(n === 1 ? 'Archivo subido' : n + ' archivos subidos');
  } catch (e) { toast(errMsg(e)); }
  AS.ocupado = ''; await asCarga(); if (AS.id === id) asAbre(id);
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

// Ayuda con ejemplos de código
const asCodigo = (id, ts) => ts ? `// comandos/assets.ts
import type { WASocket, proto } from '@whiskeysockets/baileys'
import { getFirestore } from 'firebase-admin/firestore'
// @ts-ignore
import { asset } from './mambo-assets.mjs'

// Aquí van tus IDs: comando -> texto
const rutas: Record<string, string> = {
  '${id}': '¡${id}!',
}

export async function comandoAsset(
  sock: WASocket, m: proto.IWebMessageInfo, cmd: string
): Promise<boolean> {
  if (!(cmd in rutas)) return false
  const chat = m.key!.remoteJid!
  const msg = await asset(getFirestore(), cmd, rutas[cmd])
  await sock.sendMessage(chat, msg ?? { text: 'No hay archivos todavía' }, { quoted: m as any })
  return true
}` : `// comandos/assets.js
import { getFirestore } from 'firebase-admin/firestore'
import { asset } from './mambo-assets.mjs'

// Aquí van tus IDs: comando -> texto
const rutas = {
  '${id}': '¡${id}!',
}

export async function comandoAsset(sock, m, cmd) {
  if (!Object.hasOwn(rutas, cmd)) return false
  const chat = m.key.remoteJid
  const msg = await asset(getFirestore(), cmd, rutas[cmd])
  await sock.sendMessage(chat, msg ?? { text: 'No hay archivos todavía' }, { quoted: m })
  return true
}`;
const asUso = ext => `// En tu manejador de mensajes
import { comandoAsset } from './comandos/assets.${ext}'

const texto = m.message?.conversation || m.message?.extendedTextMessage?.text || ''
if (texto.startsWith('.')) {
  const cmd = texto.slice(1).split(' ')[0].toLowerCase()
  if (await comandoAsset(sock, m, cmd)) return
}`;
function asAyuda() {
  const id = AS.id || 'keke', ts = AS.ts;
  const bloque = c => `<div class="ascode"><button class="btn sm" data-a="ascopia">Copiar</button><pre>${esc(c)}</pre></div>`;
  return `<section class="card ashelp"><h2>Cómo usar Assets</h2>
    <ol><li>Escribe un ID (ejemplo: <b>${esc(id)}</b>) y toca Crear.</li><li>Abre la carpeta y sube tus GIFs.</li><li>Pon ese mismo ID en el código del bot.</li></ol>
    <p class="mu">Copia mambo-assets.mjs dentro de la carpeta comandos y conecta firebase-admin antes de usarlo. El bot manda un archivo al azar de la carpeta.</p>
    <div class="astabs"><button class="btn sm${ts ? ' sec' : ''}" data-a="asjs">JavaScript</button><button class="btn sm${ts ? '' : ' sec'}" data-a="asts">TypeScript</button></div>
    <h3>1. El comando</h3>${bloque(asCodigo(id, ts))}
    <h3>2. La ruta en el bot</h3>${bloque(asUso('js'))}
    <p class="mu">Para otro comando, crea su carpeta aquí y agrega una línea en rutas. En WhatsApp escribes .${esc(id)}</p></section>`;
}
const asBotonAyuda = () => `<button class="asq" data-a="asayuda" aria-label="Ayuda" aria-expanded="${!!AS.ayuda}">?</button>`;

function assetsView() {
  if (!owner) return `<section class="card"><p class="mu">Esta sección es solo para owners.</p></section>`;
  if (!AS.id) {
    if (!AS.lista) { if (!AS.pide) { AS.pide = true; asCarga(); } return '<p class="mu">Cargando…</p>'; }
    return `<div class="ti">${ic('crown', 24, 'yl')}<span>Assets del bot</span>${asBotonAyuda()}</div>${AS.ayuda ? asAyuda() : ''}
      <div class="asn"><b>.</b><input id="asid" maxlength="24" placeholder="keke" autocapitalize="off" autocomplete="off" aria-label="ID de la nueva sección"><button class="btn sm" data-a="asnew">Crear</button></div>
      <p class="mu">El ID es lo que el bot usa para encontrar los archivos.</p>
      <div class="asg">${AS.lista.map((s, i) => `<button class="asf c${i % 4}" data-a="asopen" data-id="${esc(s.id)}"><b>.${esc(s.id)}</b><small>${s.n || 0} archivos</small></button>`).join('') || empty('plus', 'Crea tu primera sección, por ejemplo keke.')}</div>`;
  }
  const l = AS.items;
  return `<div class="ti"><button class="btn sm sec" data-a="asback">Volver</button><span class="asc">.${esc(AS.id)}</span>${asBotonAyuda()}</div>${AS.ayuda ? asAyuda() : ''}
    <label class="asdrop">${ic('plus', 30)}<b>${AS.ocupado || 'Subir GIFs'}</b><small>Puedes elegir varios. Los GIFs se comprimen solos.</small><input id="asfile" type="file" multiple accept="image/gif,image/jpeg,image/png,image/webp,video/mp4"${AS.ocupado ? ' disabled' : ''}></label>
    ${!l ? '<p class="mu">Cargando…</p>' : `<div class="asm">${l.slice(0, AS.max).map(it => `<figure>${!AS.url[it.id] ? '<span class="mu">…</span>' : it.tipo === 'video/mp4' ? `<video src="${AS.url[it.id]}" autoplay loop muted playsinline></video>` : `<img src="${AS.url[it.id]}" alt="">`}<figcaption>${asPeso(it.peso)}</figcaption><button data-a="asdel" data-id="${it.id}" aria-label="Borrar archivo">${ic('trash', 18)}</button></figure>`).join('')}</div>
    ${l.length > AS.max ? '<button class="btn sec" data-a="asmore">Ver más</button>' : ''}
    ${l.length ? '' : `<button class="lnk" data-a="asdrop">Eliminar esta sección vacía</button>`}`}`;
}

document.addEventListener('change', e => { if (e.target.id === 'asfile' && e.target.files.length) asSube(e.target.files); });
MODS.push(async (a, t) => {
  if (!a.startsWith('as')) return false;
  if (!owner) return true;
  try {
    if (a === 'asayuda') { AS.ayuda = !AS.ayuda; asPinta(); }
    else if (a === 'asjs' || a === 'asts') { AS.ts = a === 'asts'; asPinta(); }
    else if (a === 'ascopia') { await navigator.clipboard.writeText(t.nextElementSibling.textContent); toast('Código copiado'); }
    else if (a === 'asnew') {
      const id = $('#asid').value.trim().toLowerCase().replace(/^\./, '');
      if (!/^[a-z0-9_-]{2,24}$/.test(id)) { toast('ID de 2 a 24 caracteres: letras, números, - o _'); return true; }
      if ((await asRef(id).get()).exists) toast('Ese ID ya existe, te lo abro.');
      else await asRef(id).set({ n: 0, por: user.uid, creado: Date.now() });
      await asCarga(); asAbre(id);
    }
    else if (a === 'asopen') asAbre(t.dataset.id);
    else if (a === 'asback') { AS.id = null; asPinta(); }
    else if (a === 'asmore') { AS.max += 12; asPinta(); asMiniaturas(); }
    else if (a === 'asdel') {
      if (!t.dataset.seguro) { t.dataset.seguro = 1; t.classList.add('si'); toast('Toca otra vez para borrar.'); return true; }
      const it = AS.items.find(x => x.id === t.dataset.id), ref = asRef(AS.id).collection('items').doc(it.id), lote = db.batch();
      for (let i = 0; i < it.partes; i++) lote.delete(ref.collection('partes').doc(String(i)));
      lote.delete(ref); lote.update(asRef(AS.id), { n: firebase.firestore.FieldValue.increment(-1) });
      await lote.commit(); await asCarga(); asAbre(AS.id);
    }
    else if (a === 'asdrop') { await asRef(AS.id).delete(); AS.id = null; await asCarga(); }
  } catch (e) { toast(errMsg(e)); }
  return true;
});
