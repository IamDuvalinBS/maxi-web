// Métricas en vivo por WebSocket (Durable Object en worker.js): el servidor avisa AL INSTANTE cuando alguien entra o sale.
// La gráfica se dibuja cada segundo en el propio dispositivo, sin consultar nada.
let vvA = null, vvR = 60000, vvWs = null, vvJ = [], vvTk = 0, vvPg = 0, vvRe = 0, vvOn = false, vvTry = 0;
const vvH = [];                    // historial en memoria: {t, a (activos), e (entraron)}
const VV_MAX = 900000;             // 15 min
const vvEnt = () => { const c = Date.now() - 60000; return vvJ.filter(t => t > c).length; };
function vvId() { try { let i = localStorage.getItem('vvid'); if (!i) { i = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('vvid', i); } return i; } catch (_) { return Math.random().toString(36).slice(2); } }

function vivoStart() {
  if (vvOn || !user) return; vvOn = true; vvTry = 0; vvConecta();
  vvTk = setInterval(vvTick, 1000);
}
function vivoStop() { vvOn = false; clearInterval(vvTk); clearInterval(vvPg); clearTimeout(vvRe); if (vvWs) { vvWs.onclose = null; try { vvWs.close(); } catch (_) {} } vvWs = null; vvA = null; vvJ = []; vvH.length = 0; }
function vvConecta() {
  if (!vvOn) return;
  try {
    const ws = vvWs = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/vivo?id=' + encodeURIComponent(user ? user.uid : vvId()));
    ws.onopen = () => { vvTry = 0; clearInterval(vvPg); vvPg = setInterval(() => { try { ws.send('p'); } catch (_) {} }, 25000); };
    ws.onmessage = e => { try { const d = JSON.parse(e.data), n = Date.now(); vvA = d.a; vvJ = (d.j || []).map(x => n - x); vvPinta(true); } catch (_) {} };
    ws.onclose = () => { clearInterval(vvPg); if (vvOn) { vvRe = setTimeout(vvConecta, Math.min(15000, 1000 * ++vvTry)); } };
  } catch (_) {}
}
function vvTick() {
  if (vvA === null) return;
  const n = Date.now(); vvH.push({ t: n, a: vvA, e: vvEnt() }); while (vvH.length && vvH[0].t < n - VV_MAX) vvH.shift();
  vvPinta(false);
}
// Actualiza solo la gráfica y la pastilla (no redibuja toda la página: sin tirones)
function vvPinta(nuevo) {
  if (document.hidden || document.body.dataset.p !== 'inicio') return;
  const c = document.getElementById('vvc'), p = document.getElementById('vvp');
  if (c) c.innerHTML = vvInner(); else if (nuevo || vvH.length < 3) renderSoon();
  if (p) p.innerHTML = vvPill();
}
MODS.push(async (a, t) => { if (a !== 'vvr') return false; vvR = Number(t.dataset.r) || 60000; vvPinta(false); return true; });
document.addEventListener('visibilitychange', () => { if (!document.hidden) vvPinta(true); });

const vvPill = () => `<i></i><b>${vvA}</b><span>activos</span><em>·</em><b>${vvEnt()}</b><span>entraron</span><small>últ. min</small>`;
function vivoCard() { return vvA === null ? '' : `<div class="vivo" id="vvp" role="status">${vvPill()}</div>`; }
function vivoChart() { return vvA === null ? '' : `<section class="card vvc" id="vvc">${vvInner()}</section>`; }

function vvInner() {
  const W = 600, H = 250, L = 40, R = 14, T = 12, B = 28, now = Date.now(), t0 = now - vvR;
  let pts = vvH.filter(p => p.t >= t0 - 3000);
  const paso = Math.ceil(pts.length / 160); if (paso > 1) pts = pts.filter((_, i) => i % paso === 0 || i === pts.length - 1);
  if (pts.length) pts = [{ t: pts[0].t - 1200, a: 0, e: 0 }, ...pts];
  const mx = Math.max(3, Math.ceil(Math.max(0, ...pts.map(p => Math.max(p.a, p.e))))), X = t => Math.max(L, L + (t - t0) / vvR * (W - L - R)), Y = v => T + (1 - v / mx) * (H - T - B);
  const ruta = k => pts.map((p, i) => { const x = X(p.t).toFixed(1), y = Y(p[k]).toFixed(1); if (!i) return `M${x} ${y}`; const px = X(pts[i - 1].t), py = Y(pts[i - 1][k]), m = ((px + +x) / 2).toFixed(1); return `C${m} ${py.toFixed(1)} ${m} ${y} ${x} ${y}`; }).join('');
  const last = pts[pts.length - 1] || { t: now, a: 0, e: 0 }, lx = X(last.t), base = (pts.find(p => p.a > 0) || {}).a;
  const dl = base ? Math.round((vvA - base) / base * 100) : null;
  const fmt = v => (Math.round(v * 10) / 10).toString().replace(/\.0$/, '');
  const grid = [0, 1, 2, 3].map(i => { const v = mx * i / 3, y = Y(v); return `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" class="vg"/><text x="${L - 8}" y="${y + 4}" text-anchor="end" class="vt">${fmt(v)}</text>`; }).join('');
  const mid = vvR === 60000 ? '-30 s' : '-' + fmt(vvR / 120000) + ' min', ini = vvR === 60000 ? '-60 s' : '-' + vvR / 60000 + ' min';
  const tabs = [[60000, '1 min'], [300000, '5 min'], [900000, '15 min']].map(x => `<button data-a="vvr" data-r="${x[0]}" class="${vvR === x[0] ? 'on' : ''}">${x[1]}</button>`).join('');
  return `<div class="vvh"><div><h3>Usuarios · Tiempo real</h3><span class="vvl"><i></i>EN VIVO</span></div><div class="vvb"><b>${vvA}</b><small>activos</small>${dl === null ? '' : `<em class="${dl < 0 ? 'dn' : 'up'}">${dl > 0 ? '+' : ''}${dl} %</em>`}</div></div>
  <div class="vvt2">${tabs}</div>
  <svg viewBox="0 0 ${W} ${H}" class="vvs" role="img" aria-label="Usuarios activos en tiempo real">${grid}
  ${pts.length ? `<path d="${ruta('a')}L${lx.toFixed(1)} ${H - B}L${X(pts[0].t).toFixed(1)} ${H - B}Z" class="va"/><path d="${ruta('e')}" class="ve"/><path d="${ruta('a')}" class="vl2"/><circle cx="${lx.toFixed(1)}" cy="${Y(last.a).toFixed(1)}" r="6" class="vd"/>` : ''}
  <text x="${L}" y="${H - 6}" class="vt">${ini}</text><text x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle" class="vt">${mid}</text><text x="${W - R}" y="${H - 6}" text-anchor="end" class="vt">ahora</text></svg>
  <div class="vvk"><span><i class="c1"></i>Activos</span><span><i class="c2"></i>Entraron (últ. min)</span></div>`;
}
