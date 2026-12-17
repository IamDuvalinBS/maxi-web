// Métricas en vivo: quién está activo y quién entró en el último minuto.
// Firestore: presencia/{uid} = { ini, t, exp }  (un solo doc por persona, se REEMPLAZA en cada entrada)
//  - ini: cuándo entró   - t: último latido (cada 30 s)   - exp: +1 día (activa TTL en Firebase para que se borre solo)
let vvN = null, vvE = 0, vvUid = null, vvHb = 0, vvPo = 0;
const VV_VENTANA = 60000; // 1 minuto

async function vvConteo(campo) {
  const u = firebase.auth().currentUser; if (!u) return null;
  const tk = await u.getIdToken(), corte = new Date(Date.now() - VV_VENTANA).toISOString();
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${C.firebase.projectId}/databases/(default)/documents:runAggregationQuery`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tk },
    body: JSON.stringify({ structuredAggregationQuery: { aggregations: [{ alias: 'n', count: {} }], structuredQuery: { from: [{ collectionId: 'presencia' }], where: { fieldFilter: { field: { fieldPath: campo }, op: 'GREATER_THAN', value: { timestampValue: corte } } } } } })
  });
  if (!r.ok) return null;
  const j = await r.json(); return Number(j[0] && j[0].result && j[0].result.aggregateFields.n.integerValue) || 0;
}
async function vvLeer() {
  if (document.hidden || !user) return;
  try {
    const [a, e] = await Promise.all([vvConteo('t'), vvConteo('ini')]);
    if (a === null) return;
    if (a !== vvN || e !== vvE) { vvN = a; vvE = e; if (document.body.dataset.p === 'inicio') renderSoon(); }
  } catch (_) {}
}
function vvLatido() {
  if (!db || !user || document.hidden) return;
  db.collection('presencia').doc(user.uid).set({ t: firebase.firestore.FieldValue.serverTimestamp(), exp: new Date(Date.now() + 864e5) }, { merge: true }).catch(() => {});
}
function vivoStart() {
  if (!db || !user || vvUid === user.uid) return;
  vivoStop(); vvUid = user.uid;
  const ts = firebase.firestore.FieldValue.serverTimestamp();
  db.collection('presencia').doc(user.uid).set({ ini: ts, t: ts, exp: new Date(Date.now() + 864e5) }).catch(() => {}); // set sin merge = reemplaza el doc
  vvHb = setInterval(vvLatido, 30000); vvPo = setInterval(vvLeer, 20000);
  setTimeout(vvLeer, 1500);
}
function vivoStop() { clearInterval(vvHb); clearInterval(vvPo); vvUid = null; vvN = null; vvE = 0; }
document.addEventListener('visibilitychange', () => { if (!document.hidden) { vvLatido(); vvLeer(); } });

function vivoCard() {
  if (vvN === null) return '';
  return `<div class="vivo" role="status"><i></i><b>${vvN}</b><span>activos</span><em>·</em><b>${vvE}</b><span>entraron</span><small>últ. min</small></div>`;
}
