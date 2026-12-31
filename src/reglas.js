// Reglas del semáforo del panel. Todos los límites están acá: para ajustarlos alcanza con cambiar estos números.
export const REGLAS = {
  minimo: 10,        // con menos aparatos (o sesiones, en «Anda bien») se muestra «Faltan datos»
  solo: 10,          // segundos: una sesión más corta «solo abrió»
  desde: '2026-12-29', // fecha propuesta para empezar a contar
  avisos: 3,         // cuántas cosas para mejorar se muestran como máximo
  // porcentajes redondeados: desde bien = «Bien»; desde atencion = «Atención»; menos = «Mal»
  empiezan: {bien: 60, atencion: 40},
  terminan: {bien: 60, atencion: 40},
  vuelven: {bien: 25, atencion: 10},
  // «Anda bien»: hasta bien = «Bien»; hasta atencion = «Atención»; más = «Mal». Los dos primeros, en milisegundos, siguen lo que recomienda Google.
  abrir: {bien: 2500, atencion: 4000},
  responder: {bien: 200, atencion: 500},
  errores: {bien: 2, atencion: 5}, // porcentaje de sesiones con algún error, en la versión publicada. Con una sola sesión, a lo sumo «Atención»
  preguntas: 20      // respuestas que necesita una pregunta para aparecer en «Preguntas que más se fallan»
};
export const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
// 'ok', 'at', 'mal' o 'no' (faltan datos)
export const estado = (k, a, b) => b < REGLAS.minimo ? 'no' : pct(a, b) >= REGLAS[k].bien ? 'ok' : pct(a, b) >= REGLAS[k].atencion ? 'at' : 'mal';

const cu = (n, a, b) => n + ' ' + (n === 1 ? a : b);
const nota = (k, a, b, x, y) => b < REGLAS.minimo
  ? (b ? `${a} de ${cu(b, 'aparato', 'aparatos')}. ` : 'Todavía ninguno. ') + `Se evalúa desde ${REGLAS.minimo}.`
  : `${a} de ${b} aparatos, ${pct(a, b)} %.` + (y >= REGLAS.minimo ? ` Antes, ${pct(x, y)} %.` : '');

/* si anda bien, por tipo de aparato. F: una fila por sesión {disp, abrir, toque, er, u} */
const ORDEN = ['tv', 'cel', 'pc', 'tab'], hasta = (k, x) => x <= REGLAS[k].bien ? 'ok' : x <= REGLAS[k].atencion ? 'at' : 'mal', PEOR = {no: 0, ok: 1, at: 2, mal: 3};
// el valor que no superan 3 de cada 4 sesiones, redondeado como se muestra
const tres = (L, r) => L.length ? Math.round([...L].sort((a, b) => a - b)[Math.ceil(L.length * .75) - 1] / r) * r : null;
// V: la versión publicada. Los errores se juzgan solo con esa, para no marcar lo que ya se corrigió; ne son sus sesiones
export function salud(F, V) {
  return ORDEN.map(d => {
    const X = F.filter(x => x.disp === d), A = X.filter(x => x.abrir !== null).map(x => x.abrir), T = X.filter(x => x.toque !== null).map(x => x.toque), C = V ? X.filter(x => x.v === V) : X, E = C.filter(x => x.er).length, u = f => new Set(X.filter(f).map(x => x.u)).size, m = REGLAS.minimo;
    const abrir = tres(A, 100), toque = tres(T, 10);
    return {d, n: X.length, ne: C.length, abrir, toque, er: E, ea: A.length < m ? 'no' : hasta('abrir', abrir), et: T.length < m ? 'no' : hasta('responder', toque), ee: C.length < m ? 'no' : E === 1 && hasta('errores', pct(E, C.length)) === 'mal' ? 'at' : hasta('errores', pct(E, C.length)),
      ua: u(x => x.abrir > REGLAS.abrir.bien), ut: u(x => x.toque > REGLAS.responder.bien), ue: new Set(C.filter(x => x.er).map(x => x.u)).size};
  }).filter(x => x.n);
}
const NOM = {tv: 'televisores', cel: 'celulares', pc: 'computadoras', tab: 'tablets'}, coma = (n, d) => n.toFixed(d).replace('.', ',');
export const seg = {abrir: x => coma(x / 1000, 1) + ' s', toque: x => coma(x / 1000, 2) + ' s'};
const frases = x => [x.ea !== 'ok' && x.ea !== 'no' && [x.ea, `En ${NOM[x.d]} abre en ${seg.abrir(x.abrir)}.`], x.et !== 'ok' && x.et !== 'no' && [x.et, `En ${NOM[x.d]} responde en ${seg.toque(x.toque)}.`], x.ee !== 'ok' && x.ee !== 'no' && [x.ee, `En ${NOM[x.d]} hubo errores en ${x.er} de ${x.ne} sesiones.`]].filter(Boolean);
// toma el peor resultado de cualquier tipo de aparato que tenga datos
function anda(S) {
  const todos = S.flatMap(x => [x.ea, x.et, x.ee]), e = todos.reduce((a, b) => PEOR[b] > PEOR[a] ? b : a, 'no');
  if (e === 'no') { const n = S.reduce((t, x) => t + x.n, 0); return {e, p: n ? `${cu(n, 'sesión medida', 'sesiones medidas')}. Se evalúa desde ${REGLAS.minimo} por tipo de aparato.` : 'Todavía no hay sesiones medidas.'}; }
  if (e === 'ok') { const m = (k, c) => Math.max(...S.filter(x => x[c] !== 'no').map(x => x[k])), a = m('abrir', 'ea'), t = m('toque', 'et'); return {e, p: [isFinite(a) && `Abre en ${seg.abrir(a)} o menos`, isFinite(t) && `responde en ${seg.toque(t)} o menos`].filter(Boolean).join(' y ').replace(/^r/, 'R') + (isFinite(a) || isFinite(t) ? '. ' : '') + (S.some(x => x.er) ? 'Hubo pocos errores.' : 'No hubo errores.')}; }
  return {e, p: S.flatMap(frases).sort((a, b) => PEOR[b[0]] - PEOR[a[0]]).slice(0, 3).map(x => x[1]).join(' ')};
}

/* de una app: h y a son los pasos de los últimos 7 días y de los 7 anteriores, acumulados; vh y va, [volvieron, entraron] */
export function luces(app, h, a, vh, va, S) {
  const T = app.textos, A = anda(S);
  return [
    {k: 'anda', q: 'Anda bien', e: A.e, p: A.p},
    {k: 'empiezan', q: T.empiezan, e: estado('empiezan', h[2], h[0]), p: nota('empiezan', h[2], h[0], a[2], a[0]), falta: h[0] - h[2]},
    {k: 'terminan', q: 'Terminan', e: estado('terminan', h[3], h[2]), p: nota('terminan', h[3], h[2], a[3], a[2]), falta: h[2] - h[3]},
    {k: 'vuelven', q: 'Vuelven', e: estado('vuelven', vh[0], vh[1]), p: nota('vuelven', vh[0], vh[1], va[0], va[1]), falta: vh[1] - vh[0]}
  ];
}

/* hasta tres avisos: primero lo que está en «Mal», después lo que afecta a más aparatos. Sin datos no hay aviso. */
export function avisos(L, apps) {
  const o = [];
  for (const {k, luces, h, vh, sal} of L) {
    // de cada medida de «Anda bien», un aviso con el peor tipo de aparato
    for (const [c, m, u, t] of [['ea', 'abrir', 'ua', 'tarda en abrir'], ['et', 'toque', 'ut', 'tarda en responder'], ['ee', 'er', 'ue', 'hay errores']]) {
      const X = sal.filter(x => x[c] === 'at' || x[c] === 'mal').sort((x, y) => PEOR[y[c]] - PEOR[x[c]] || y[u] - x[u]), x = X[0];
      if (!x) continue;
      const otro = c === 'ee' ? null : sal.filter(y => y.d !== x.d && y[c] !== 'no').sort((y, z) => y[m] - z[m])[0], R = REGLAS[{ea: 'abrir', et: 'responder'}[c]];
      o.push({app: k, e: x[c], n: X.reduce((s, y) => s + y[u], 0), luz: 'anda', t: `En ${NOM[x.d]} ${t}`, ir: 'sal-' + k, ver: c === 'ee' ? 'Ver los errores' : 'Ver cada aparato',
        p: c === 'ee' ? `Hubo errores en ${x.er} de ${x.ne} sesiones.` : `${seg[m](x[m])}${otro ? `, contra ${seg[m](otro[m])} en ${NOM[otro.d]}` : ''}. Lo recomendado es ${seg[m](R.bien)} o menos.`});
    }
    for (const l of luces) {
    if (l.k === 'anda' || l.e !== 'mal' && l.e !== 'at') continue;
    const T = apps[k].textos;
    o.push({app: k, e: l.e, n: l.falta, luz: l.k,
      t: {empiezan: T.noEmpiezan, terminan: T.noTerminan, vuelven: 'No vuelven otro día'}[l.k],
      p: {empiezan: `${l.falta} de ${h[0]} aparatos ${T.pEmpiezan}`, terminan: `${l.falta} de ${h[2]} aparatos ${T.pTerminan}`, vuelven: `${l.falta} de ${vh[1]} aparatos entraron un solo día en su primera semana.`}[l.k],
      ir: l.k === 'vuelven' ? 'vue-' + k : 'rec-' + k, ver: l.k === 'vuelven' ? 'Ver si vuelven' : 'Ver hasta dónde llegan'});
    }
  }
  return o.sort((x, y) => (y.e === 'mal') - (x.e === 'mal') || y.n - x.n).slice(0, REGLAS.avisos);
}
