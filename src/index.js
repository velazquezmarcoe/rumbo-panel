// Servicio del panel. /t recibe visitas, /c comentarios, y el resto es la página de Marco.
// Se entra con la clave hasta vincular una cuenta de Google; desde ahí, solo con esa cuenta.
import {PANEL, ENTRADA, CLAVE, GOOGLE} from './pagina.js';
import {APPS} from './apps.js';
import {VERSIONES} from './versiones.js';
import {REGLAS, luces, avisos, salud} from './reglas.js';
import {PREGUNTAS} from './preguntas.js';
import {TABLAS_IG, repasa, estado, prende} from './instagram.js';
export {Sala} from './sala.js';

const TABLAS = [
  'CREATE TABLE IF NOT EXISTS sesiones(s TEXT PRIMARY KEY,u TEXT NOT NULL,ini INTEGER NOT NULL,ult INTEGER NOT NULL,seg INTEGER NOT NULL,disp TEXT NOT NULL,en TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS ses_ult ON sesiones(ult)',
  'CREATE INDEX IF NOT EXISTS ses_u ON sesiones(u,ini)',
  'CREATE TABLE IF NOT EXISTS lugares(s TEXT NOT NULL,l TEXT NOT NULL,seg INTEGER NOT NULL,PRIMARY KEY(s,l)) WITHOUT ROWID',
  'CREATE TABLE IF NOT EXISTS comentarios(id TEXT PRIMARY KEY,t INTEGER NOT NULL,en TEXT NOT NULL,disp TEXT NOT NULL,m INTEGER NOT NULL,txt TEXT NOT NULL,firma TEXT NOT NULL,pub INTEGER NOT NULL,leido INTEGER NOT NULL DEFAULT 0)',
  'CREATE INDEX IF NOT EXISTS com_t ON comentarios(t)',
  // sesiones de tele, PC o tablet manejadas con celulares: cuántos hubo a la vez y cuánto tiempo
  'CREATE TABLE IF NOT EXISTS mandos(s TEXT NOT NULL,a TEXT NOT NULL,n INTEGER NOT NULL,seg INTEGER NOT NULL,PRIMARY KEY(s,a)) WITHOUT ROWID',
  'CREATE TABLE IF NOT EXISTS ajustes(k TEXT PRIMARY KEY,v TEXT NOT NULL)',
  // aparatos de Marco: siguen guardados, pero no entran en ninguna cuenta
  'CREATE TABLE IF NOT EXISTS mios(u TEXT PRIMARY KEY,t INTEGER NOT NULL)',
  // lo que se elige en el panel, como la fecha desde la que se cuenta
  'CREATE TABLE IF NOT EXISTS opciones(k TEXT PRIMARY KEY,v TEXT NOT NULL)',
  // si anda bien: por sesión y app, la versión y los milisegundos que tardó en abrir y en responder
  'CREATE TABLE IF NOT EXISTS salud(s TEXT NOT NULL,a TEXT NOT NULL,v TEXT NOT NULL,abrir INTEGER,toque INTEGER,PRIMARY KEY(s,a)) WITHOUT ROWID',
  'CREATE TABLE IF NOT EXISTS errores(s TEXT NOT NULL,x TEXT NOT NULL,l TEXT NOT NULL,v TEXT NOT NULL,n INTEGER NOT NULL,t INTEGER NOT NULL,PRIMARY KEY(s,x)) WITHOUT ROWID',
  // totales por pregunta: no se guarda ni qué aparato respondió ni cuándo
  'CREATE TABLE IF NOT EXISTS preguntas(k TEXT PRIMARY KEY,bien INTEGER NOT NULL,mal INTEGER NOT NULL,tiempo INTEGER NOT NULL) WITHOUT ROWID',
  // la pregunta de un toque al terminar una partida o un día
  'CREATE TABLE IF NOT EXISTS opiniones(id TEXT PRIMARY KEY,t INTEGER NOT NULL,en TEXT NOT NULL,disp TEXT NOT NULL,m INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS opi_t ON opiniones(t)',
  ...TABLAS_IG
];
// La primera vez no hay tablas: se crean solas y se repite el pedido.
const conTablas = async (db, f) => {
  try { return await f(); } catch (e) {
    if (!/no such table/i.test(String(e && e.message))) throw e;
    await db.batch(TABLAS.map(q => db.prepare(q)));
    return f();
  }
};
const ID = /^[a-z0-9]{12,32}$/, LUGAR = {test: x => { const m = /^([a-z]{2,12}):[a-z0-9-]{1,24}$/.exec(x); return !!m && (m[1] === 'web' || Object.hasOwn(APPS, m[1])); }}, DISP = ['cel', 'tab', 'pc', 'tv'];
const DIA = 86400, HUSO = 10800; // Argentina: tres horas menos, todo el año
const ahora = () => Math.floor(Date.now() / 1000);
const VERSION = /^\d{1,3}(\.\d{1,3}){1,2}$/;
const ent = (x, max) => Number.isFinite(x) && x >= 0 ? Math.min(Math.round(x), max) : 0;
const texto = (x, n) => typeof x === 'string' ? x.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, n) : '';
const json = (o, st = 200, h = {}) => new Response(JSON.stringify(o), {status: st, headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...h}});
const ip = r => r.headers.get('cf-connecting-ip') || 'x';
const pasa = async (lim, key) => !lim || (await lim.limit({key})).success;

async function leer(r) {
  if (+(r.headers.get('content-length') || 0) > 9000) return null;
  const t = await r.text();
  if (t.length > 9000) return null;
  try { const o = JSON.parse(t); return o && typeof o === 'object' ? o : null; } catch (e) { return null; }
}

async function visita(o, db) {
  if (!ID.test(o.u) || !ID.test(o.s) || !LUGAR.test(o.en) || !DISP.includes(o.disp)) return false;
  const n = ahora(), ult = n - ent(o.hu, 60 * DIA), ini = Math.min(ult, n - ent(o.hi, 60 * DIA)), seg = Math.min(ent(o.seg, DIA), ult - ini + 60);
  const L = Object.entries(o.l && typeof o.l === 'object' ? o.l : {}).filter(([k, v]) => LUGAR.test(k) && ent(v, DIA) > 0).slice(0, 60);
  const C = Object.entries(o.m && typeof o.m === 'object' ? o.m : {}).filter(([k, v]) => Object.hasOwn(APPS, k) && Array.isArray(v) && ent(v[0], 12) > 0).slice(0, 10);
  const H = Object.entries(o.h && typeof o.h === 'object' ? o.h : {}).filter(([k, v]) => Object.hasOwn(APPS, k) && Array.isArray(v) && VERSION.test(v[0]));
  const ms = (x, max) => Number.isFinite(x) && x > 0 && x <= max ? Math.round(x) : null;
  const E = (Array.isArray(o.er) ? o.er : []).filter(e => Array.isArray(e) && texto(e[0], 160) && LUGAR.test(e[1]) && ent(e[3], 9999) > 0).slice(0, 5);
  await db.batch([
    db.prepare('INSERT INTO sesiones(s,u,ini,ult,seg,disp,en) VALUES(?,?,?,?,?,?,?) ON CONFLICT(s) DO UPDATE SET ult=max(ult,excluded.ult),seg=max(seg,excluded.seg),en=excluded.en').bind(o.s, o.u, ini, ult, seg, o.disp, o.en),
    ...L.map(([k, v]) => db.prepare('INSERT INTO lugares(s,l,seg) VALUES(?,?,?) ON CONFLICT(s,l) DO UPDATE SET seg=max(seg,excluded.seg)').bind(o.s, k, ent(v, DIA))),
    ...C.map(([k, v]) => db.prepare('INSERT INTO mandos(s,a,n,seg) VALUES(?,?,?,?) ON CONFLICT(s,a) DO UPDATE SET n=max(n,excluded.n),seg=max(seg,excluded.seg)').bind(o.s, k, ent(v[0], 12), ent(v[1], DIA))),
    ...H.map(([k, v]) => db.prepare('INSERT INTO salud(s,a,v,abrir,toque) VALUES(?,?,?,?,?) ON CONFLICT(s,a) DO UPDATE SET v=excluded.v,abrir=COALESCE(abrir,excluded.abrir),toque=COALESCE(excluded.toque,toque)').bind(o.s, k, v[0], ms(v[1], 120000), ms(v[2], 60000))),
    // hasta cinco errores distintos por sesión
    ...E.map(e => db.prepare('INSERT INTO errores(s,x,l,v,n,t) SELECT ?1,?2,?3,?4,?5,?6 WHERE (SELECT COUNT(*) FROM errores WHERE s=?1 AND x<>?2)<5 ON CONFLICT(s,x) DO UPDATE SET n=max(n,excluded.n),t=max(t,excluded.t)').bind(o.s, texto(e[0], 160), e[1], VERSION.test(e[2]) ? e[2] : '', ent(e[3], 9999), ult))
  ]);
  return true;
}

// Preguntas de la trivia: solo suma a los totales de preguntas que existen.
async function totales(o, db) {
  const L = (Array.isArray(o.r) ? o.r : []).filter(x => Array.isArray(x) && Object.hasOwn(PREGUNTAS, x[0]) && ent(x[1], 200) + ent(x[2], 200) + ent(x[3], 200) > 0).slice(0, 60);
  if (!L.length) return false;
  await db.batch(L.map(x => db.prepare('INSERT INTO preguntas(k,bien,mal,tiempo) VALUES(?,?,?,?) ON CONFLICT(k) DO UPDATE SET bien=bien+excluded.bien,mal=mal+excluded.mal,tiempo=tiempo+excluded.tiempo').bind(x[0], ent(x[1], 200), ent(x[2], 200), ent(x[3], 200))));
  return true;
}

async function comentario(o, db) {
  if (o.q === 1) {
    if (!ID.test(o.id) || !LUGAR.test(o.en) || !DISP.includes(o.disp) || ![1, 2, 3].includes(o.m)) return false;
    if ((await db.prepare('SELECT COUNT(*) n FROM opiniones WHERE t>?').bind(ahora() - DIA).first()).n >= 5000) return false;
    await db.prepare('INSERT OR IGNORE INTO opiniones(id,t,en,disp,m) VALUES(?,?,?,?,?)').bind(o.id, ahora() - ent(o.hace, 60 * DIA), o.en, o.disp, o.m).run();
    return true;
  }
  const m = [1, 2, 3].includes(o.m) ? o.m : 0, txt = texto(o.txt, 1000);
  if (!ID.test(o.id) || !LUGAR.test(o.en) || !DISP.includes(o.disp) || !m && !txt) return false;
  const hoy = await db.prepare('SELECT COUNT(*) n FROM comentarios WHERE t>?').bind(ahora() - DIA).first();
  if (hoy.n >= 1000) return false;
  await db.prepare('INSERT OR IGNORE INTO comentarios(id,t,en,disp,m,txt,firma,pub) VALUES(?,?,?,?,?,?,?,?)').bind(o.id, ahora() - ent(o.hace, 60 * DIA), o.en, o.disp, m, txt, o.pub ? texto(o.firma, 60) : '', o.pub ? 1 : 0).run();
  return true;
}

const medianoche = f => Date.parse(f + 'T00:00:00Z') / 1000 + HUSO; // de un día de Argentina
const FECHA = {test: f => typeof f === 'string' && /^20\d\d-\d\d-\d\d$/.test(f) && !isNaN(Date.parse(f)) && new Date(f).toISOString().slice(0, 10) === f};
const glob = app => app ? app + ':*' : '*';

// Lo que cambia todo el tiempo: se pide cada 20 segundos y es barato. Un renglón por aparato, con lo último que hizo.
const enVivo = (db, app) => [
  db.prepare('SELECT u,disp,en,MAX(ult) ult,EXISTS(SELECT 1 FROM mios m WHERE m.u=x.u) mio FROM sesiones x WHERE ult>? AND en GLOB ? GROUP BY u ORDER BY ult DESC LIMIT 40').bind(ahora() - 120, glob(app)),
  db.prepare('SELECT COUNT(*) n FROM comentarios WHERE leido=0 AND en GLOB ?').bind(glob(app))
];
async function vivo(app, db) {
  const [a, b] = await db.batch(enVivo(db, app));
  return {vivo: a.results, sin: b.results[0].n};
}

/* de los pasos de una app (apps.js) a una cuenta: el más lejano que tocó cada aparato entre d0 y d1 */
const paso = (app, d0, d1, B) => {
  const P = APPS[app].pasos, c = P.map((p, i) => p.l ? `WHEN ${p.l.map(x => `l.l GLOB '${app}:${x}'`).join(' OR ')} THEN ${i}` : '').reverse().join(' ');
  return `SELECT p,COUNT(*) n FROM (SELECT x.u,MAX(COALESCE(CASE ${c} END,0)) p FROM ${B} x LEFT JOIN lugares l ON l.s=x.s AND l.l GLOB '${app}:*' WHERE x.ult>=${d0} AND x.ult<${d1} AND (x.en GLOB '${app}:*' OR l.l IS NOT NULL) GROUP BY x.u) GROUP BY p`;
};
// quien llegó a un paso también cuenta en los anteriores
const suma = L => [0, 1, 2, 3].map(i => L.reduce((t, x) => t + (x.p >= i ? x.n : 0), 0));
/* de los que entraron por primera vez hace entre a y b días, cuántos abrieron la app otro día dentro de los 7 siguientes */
const vuelta = (hoy, a, b, S) => `SELECT COUNT(*) t,COALESCE(SUM(v),0) v FROM (SELECT p.u,EXISTS(SELECT 1 FROM ${S} y WHERE y.u=p.u AND y.ini>=p.d+${DIA} AND y.ini<p.d+${8 * DIA}) v FROM (SELECT u,(MIN(ini)-${HUSO})/${DIA}*${DIA}+${HUSO} d FROM ${S} GROUP BY u) p WHERE p.d>=${hoy - b * DIA} AND p.d<=${hoy - a * DIA})`;

// app: una de APPS, o '' para todas. El nombre ya viene validado, por eso puede ir dentro de la consulta.
async function datos(dias, app, db) {
  const f = await db.prepare("SELECT v FROM opciones WHERE k='desde'").first(), desde = f && FECHA.test(f.v) ? f.v : REGLAS.desde, d9 = medianoche(desde);
  const n = ahora(), hoy = Math.floor((n - HUSO) / DIA) * DIA + HUSO, fin = hoy + 2 * DIA, d0 = dias ? hoy - (dias - 1) * DIA : 0, dg = Math.max(d0, hoy - 89 * DIA), min = REGLAS.solo;
  // B: las sesiones que se cuentan. Quedan afuera los aparatos de Marco y lo anterior a la fecha elegida.
  const B = `(SELECT * FROM sesiones WHERE ini>=${d9} AND u NOT IN (SELECT u FROM mios))`;
  const de = a => a ? `(SELECT a.s,a.u,a.ini,a.ult,a.disp,a.en,(SELECT COALESCE(SUM(l.seg),0) FROM lugares l WHERE l.s=a.s AND l.l GLOB '${a}:*') seg FROM ${B} a WHERE a.en GLOB '${a}:*' OR EXISTS(SELECT 1 FROM lugares l WHERE l.s=a.s AND l.l GLOB '${a}:*'))` : B;
  const q = (s, ...v) => db.prepare(s).bind(...v), g = glob(app), S = de(app);
  const J = `FROM ${B} x JOIN lugares l ON l.s=x.s WHERE x.ult>=?1 AND l.l GLOB ?2`, mom = !!(app && APPS[app].momentos), D = " AND l.l GLOB '" + (mom ? app : 'x') + ":d[0-9]*-?'";
  const R = await db.batch([
    q(`SELECT COUNT(DISTINCT u) u,COUNT(*) s,COALESCE(SUM(seg),0) seg,COALESCE(SUM(seg>=${min}),0) sl,COALESCE(SUM(CASE WHEN seg>=${min} THEN seg END),0) segl FROM ${S} WHERE ult>=?`, d0),
    q(`SELECT seg FROM ${S} WHERE ult>=?1 AND seg>=${min} ORDER BY seg LIMIT 1 OFFSET (SELECT COUNT(*)/2 FROM ${S} WHERE ult>=?1 AND seg>=${min})`, d0),
    q(`SELECT COUNT(*) n FROM (SELECT u FROM ${S} GROUP BY u HAVING MIN(ini)>=?)`, d0),
    q(`SELECT date(ult-${HUSO},'unixepoch') d,COUNT(DISTINCT u) u,COUNT(*) s FROM ${S} WHERE ult>=? GROUP BY d ORDER BY d`, dg),
    q(`SELECT l.l,SUM(l.seg) seg,COUNT(DISTINCT x.u) u ${J} GROUP BY l.l ORDER BY seg DESC LIMIT 400`, d0, g),
    q(`SELECT substr(l.l,-1) k,SUM(l.seg) seg,COUNT(DISTINCT x.u) u ${J}${D} GROUP BY k`, d0, g),
    q(`SELECT CAST(substr(l.l,instr(l.l,':')+2) AS INTEGER) k,SUM(l.seg) seg,COUNT(DISTINCT x.u) u ${J}${D} GROUP BY k ORDER BY k`, d0, g),
    q(`SELECT substr(l.l,1,instr(l.l,':')-1) k,SUM(l.seg) seg,COUNT(DISTINCT x.u) u ${J} GROUP BY k ORDER BY seg DESC`, d0, g),
    q(`SELECT disp,COUNT(DISTINCT u) n FROM ${S} WHERE ult>=? GROUP BY disp ORDER BY n DESC`, d0),
    q('SELECT id,t,en,disp,m,txt,firma,pub,leido FROM comentarios WHERE en GLOB ? ORDER BY t DESC LIMIT 200', g),
    q(`SELECT COUNT(*) t,COALESCE(SUM(m.n=1),0) uno,COALESCE(SUM(m.n>1),0) mas,COALESCE(SUM(m.seg),0) seg,COALESCE(MAX(m.n),0) mx FROM ${S} x LEFT JOIN (SELECT s,MAX(n) n,SUM(seg) seg FROM mandos WHERE a GLOB ?2 GROUP BY s) m ON m.s=x.s WHERE x.ult>=?1 AND x.disp<>'cel'`, d0, app || '*'),
    q('SELECT en,m,COUNT(*) n FROM opiniones WHERE t>=?1 AND en GLOB ?2 GROUP BY en,m', Math.max(d0, d9), g),
    q('SELECT k,bien,mal,tiempo FROM preguntas WHERE bien+mal+tiempo>=? ORDER BY CAST(mal+tiempo AS REAL)/(bien+mal+tiempo) DESC,mal+tiempo DESC LIMIT 60', app && app !== 'arca' ? 1e9 : REGLAS.preguntas),
    q('SELECT m.u,m.t,(SELECT x.disp FROM sesiones x WHERE x.u=m.u ORDER BY x.ult DESC LIMIT 1) disp,(SELECT MAX(x.ult) FROM sesiones x WHERE x.u=m.u) ult FROM mios m ORDER BY m.t DESC LIMIT 50'),
    ...enVivo(db, app)
  ]);
  // el semáforo de todas las apps se calcula siempre: los avisos de «Todas» salen de ahí
  const K = Object.keys(APPS).filter(k => !app || k === app), A = await db.batch(K.flatMap(k => {
    const s = de(k), fin4 = APPS[k].pasos[3].l.map(x => `l.l GLOB '${k}:${x}'`).join(' OR ');
    return [
      q(paso(k, hoy - 6 * DIA, fin, B)), q(paso(k, hoy - 13 * DIA, hoy - 6 * DIA, B)), q(paso(k, d0, fin, B)),
      q(vuelta(hoy, 8, 14, s)), q(vuelta(hoy, 15, 21, s)),
      q(`SELECT en,COUNT(*) n FROM ${s} x WHERE ult>=? AND seg>=${min} AND en GLOB '${k}:*' AND NOT EXISTS(SELECT 1 FROM lugares l WHERE l.s=x.s AND (${fin4})) GROUP BY en ORDER BY n DESC,en`, d0),
      q(`SELECT COUNT(*) n FROM ${s} WHERE ult>=? AND seg<${min}`, d0),
      q(APPS[k].momentos ? `SELECT CAST(substr(l.l,${k.length + 3}) AS INTEGER) d,COUNT(DISTINCT x.u) n FROM ${B} x JOIN lugares l ON l.s=x.s WHERE l.l GLOB '${k}:d[0-9]*-e' GROUP BY d ORDER BY d` : APPS[k].logro ? `SELECT 1 d,COUNT(DISTINCT x.u) n FROM ${B} x JOIN lugares l ON l.s=x.s WHERE x.ult>=? AND l.l='${k}:${APPS[k].logro.l}'` : 'SELECT 1 d,0 n WHERE 0', ...(APPS[k].logro ? [d0] : [])),
      q(`SELECT x.disp,x.u,x.ult,h.v,h.abrir,h.toque,EXISTS(SELECT 1 FROM errores e WHERE e.s=x.s AND e.l GLOB '${k}:*') er FROM ${B} x JOIN salud h ON h.s=x.s AND h.a='${k}' WHERE x.ult>=? ORDER BY x.ult DESC LIMIT 20000`, hoy - 29 * DIA),
      q(`SELECT e.x,e.l,e.v,x.disp,x.u,SUM(e.n) n,MAX(e.t) t FROM ${B} x JOIN errores e ON e.s=x.s WHERE x.ult>=? AND e.l GLOB '${k}:*' GROUP BY e.x,e.l,e.v,x.disp,x.u ORDER BY t DESC LIMIT 500`, hoy - 6 * DIA)
    ];
  }));
  const luz = K.map((k, i) => {
    const [h, a, p, v, w, van, solo, via, sa, er] = A.slice(i * 10, i * 10 + 10).map(x => x.results), H = suma(h), V = [v[0].v, v[0].t], act = (VERSIONES.find(x => x.app === k) || {}).v, sal = salud(sa.filter(x => x.ult >= hoy - 6 * DIA), act);
    // antes y después de cada actualización, con los últimos 30 días
    const ver = [...new Set(sa.map(x => x.v))].sort((x, y) => { const p = x.split('.'), q = y.split('.'); return q[0] - p[0] || q[1] - p[1] || (q[2] || 0) - (p[2] || 0); }).slice(0, 6).map(v => ({v, s: salud(sa.filter(x => x.v === v))}));
    // un mismo error se junta, venga del aparato que venga
    const M = new Map();
    for (const e of er) { const m = M.get(e.x) || {x: e.x, n: 0, t: 0, l: {}, v: {}, d: {}}; m.n += e.n; m.t = Math.max(m.t, e.t); m.l[e.l] = (m.l[e.l] || 0) + e.n; if (e.v) m.v[e.v] = 1; (m.d[e.disp] = m.d[e.disp] || {})[e.u] = 1; M.set(e.x, m); }
    const fal = [...M.values()].map(m => ({...m, ya: !!act && !m.v[act], v: Object.keys(m.v), d: Object.fromEntries(Object.entries(m.d).map(([k, u]) => [k, Object.keys(u).length])), l: Object.entries(m.l).sort((x, y) => y[1] - x[1]).map(x => x[0]).slice(0, 3)})).sort((x, y) => y.n - x.n).slice(0, 12);
    return {k, h: H, vh: V, sal, ver, fal, luces: luces(APPS[k], H, suma(a), V, [w[0].v, w[0].t], sal), pasos: suma(p), van, solo: solo[0].n, via};
  });
  const r = R.map(x => x.results);
  return {t: n, app, cuenta: desde, propuesta: REGLAS.desde, desde: Math.max(dg, d9), hasta: hoy, res: r[0][0], med: r[1][0] ? r[1][0].seg : 0, nuevos: r[2][0].n, dias: r[3], lug: r[4], par: r[5], dia: r[6], apps: r[7], disp: r[8], com: r[9], man: r[10][0], opi: r[11], preg: r[12].map(x => ({q: PREGUNTAS[x.k] || null, b: x.bien, m: x.mal + x.tiempo, t: x.tiempo})).filter(x => x.q), mios: r[13], vivo: r[14], sin: r[15][0].n, salud: luz, mejoras: avisos(luz, APPS)};
}

/* clave: la cookie lleva el vencimiento firmado con la misma clave, así cambiarla cierra todas las sesiones */
const cod = new TextEncoder();
const firma = async (k, t) => {
  const c = await crypto.subtle.importKey('raw', cod.encode(k), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', c, cod.encode(t)))].map(x => x.toString(16).padStart(2, '0')).join('');
};
const igual = (a, b) => { let d = a.length ^ b.length; for (let i = 0; i < Math.min(a.length, b.length); i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const de64 = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

/* cuenta de Google vinculada. El sello la ata a la clave actual: si Marco pierde la cuenta, cambia PANEL_CLAVE en Cloudflare y vuelve a entrar con la clave nueva. */
const dueno = async (db, k) => {
  const f = await conTablas(db, () => db.prepare("SELECT v FROM ajustes WHERE k='dueno'").first());
  if (!f) return '';
  const [sub, sello] = f.v.split('.');
  return igual(sello || '', await firma(k, 'dueno.' + sub)) ? sub : '';
};
const galleta = async (k, modo, sub) => {
  const dur = (modo === 'g' ? 7 : 1) * DIA, v = ahora() + dur;
  return `panel=${v}.${modo}.${await firma(k, `panel.${v}.${modo}.${sub}`)}; Path=/; Max-Age=${dur}; HttpOnly; Secure; SameSite=Strict`;
};
// con una cuenta vinculada, las sesiones abiertas con clave dejan de valer
const adentro = async (r, k, sub) => {
  const m = /(?:^|; )panel=(\d{1,12})\.([gc])\.([0-9a-f]{64})/.exec(r.headers.get('cookie') || '');
  return !!m && +m[1] > ahora() && m[2] === (sub ? 'g' : 'c') && igual(m[3], await firma(k, `panel.${m[1]}.${m[2]}.${sub}`));
};

/* identidad de Google: firma, destinatario, emisor, vencimiento y número de un solo pedido */
let llaves = {t: 0, k: []};
const llave = async kid => {
  const busca = () => llaves.k.find(x => x.kid === kid);
  if (llaves.t < Date.now() || !busca() && llaves.t - Date.now() < 3300e3) {
    const r = await fetch('https://www.googleapis.com/oauth2/v3/certs');
    if (!r.ok) throw new Error('certs ' + r.status);
    const m = /max-age=(\d+)/.exec(r.headers.get('cache-control') || '');
    llaves = {t: Date.now() + Math.min(m ? +m[1] : 3600, 3600) * 1000, k: (await r.json()).keys || []};
  }
  return busca();
};
const numero = async k => { const v = ahora() + 900 + '-' + crypto.randomUUID().slice(0, 8); return v + '-' + await firma(k, 'num.' + v); };
const quien = async (t, env, k) => {
  const p = String(t || '').split('.');
  if (p.length !== 3 || t.length > 4000) return '';
  try {
    const h = JSON.parse(new TextDecoder().decode(de64(p[0]))), o = JSON.parse(new TextDecoder().decode(de64(p[1])));
    if (h.alg !== 'RS256' || o.aud !== env.GOOGLE_ID || !['accounts.google.com', 'https://accounts.google.com'].includes(o.iss) || !(o.exp > ahora()) || !/^\d{5,40}$/.test(o.sub)) return '';
    const n = /^((\d+)-[0-9a-f]{8})-([0-9a-f]{64})$/.exec(o.nonce || '');
    if (!n || +n[2] < ahora() || !igual(n[3], await firma(k, 'num.' + n[1]))) return '';
    const j = await llave(h.kid);
    if (!j) return '';
    const c = await crypto.subtle.importKey('jwk', {kty: j.kty, n: j.n, e: j.e, alg: 'RS256', ext: true}, {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', c, de64(p[2]), cod.encode(p[0] + '.' + p[1])) ? o.sub : '';
  } catch (e) { console.error('google', e && e.message); return ''; }
};

const G = 'https://accounts.google.com/gsi/';
const pagina = (h, st = 200) => {
  const nonce = crypto.randomUUID().replace(/-/g, '');
  return new Response(h.replaceAll('__N__', nonce), {status: st, headers: {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'strict-origin-when-cross-origin', 'cross-origin-opener-policy': 'same-origin-allow-popups', 'x-content-type-options': 'nosniff', 'content-security-policy': `default-src 'none';style-src 'unsafe-inline' ${G}style;script-src 'nonce-${nonce}' ${G}client;connect-src 'self' ${G};frame-src ${G};img-src data:;form-action 'self';base-uri 'none';frame-ancestors 'none'`}});
};
const boton = async (env, k, hacer) => GOOGLE.replace('__ID__', env.GOOGLE_ID || '').replace('__NUM__', await numero(k)).replaceAll('__HACER__', hacer);
const conGoogle = env => /^[\w-]+\.apps\.googleusercontent\.com$/.test(env.GOOGLE_ID || '');

export default {
  // cada dos minutos: respuestas de Instagram
  async scheduled(ev, env) {
    try { await conTablas(env.DB, () => repasa(env, env.DB)); } catch (e) { console.error('instagram', e && e.message); }
  },
  async fetch(r, env) {
    const p = new URL(r.url).pathname, db = env.DB;
    try {
      if (p === '/t' || p === '/c' || p === '/p') {
        const de = r.headers.get('origin') || '', cors = {'access-control-allow-origin': env.ORIGEN.split(',').includes(de) ? de : env.ORIGEN.split(',')[0], 'vary': 'Origin'};
        if (r.method !== 'POST' || !env.ORIGEN.split(',').includes(de)) return json({ok: false}, 403, cors);
        if (!await pasa(p === '/c' ? env.TOPE_LENTO : env.TOPE, p + ip(r))) return json({ok: false}, 429, cors);
        const o = await leer(r), ok = !!o && await conTablas(db, () => p === '/t' ? visita(o, db) : p === '/p' ? totales(o, db) : comentario(o, db));
        return json({ok}, ok ? 200 : 400, cors);
      }
      if (p === '/sala') {
        const u = new URL(r.url).searchParams, c = u.get('c') || '', rol = u.get('r');
        if ((r.headers.get('upgrade') || '').toLowerCase() !== 'websocket') return json({ok: false}, 426);
        if (!env.ORIGEN.split(',').includes(r.headers.get('origin') || '') || !/^[A-HJ-NP-Z2-9]{6}$/.test(c) || !(rol === 'cel' || rol === 'tv' && /^[A-HJ-NP-Z2-9]{16}$/.test(u.get('k') || ''))) return json({ok: false}, 403);
        if (!await pasa(env.TOPE, 'sala' + ip(r))) return json({ok: false}, 429);
        return env.SALAS.get(env.SALAS.idFromName(c)).fetch(r);
      }
      const k = env.PANEL_CLAVE || '', entrada = (msj, st, cuerpo) => pagina(ENTRADA.replace('__CUERPO__', () => cuerpo).replace('__MSJ__', msj), st);
      if (k.length < 12) return entrada('Falta la clave del panel, o tiene menos de 12 letras. Se cambia en Cloudflare: Workers, rumbo-panel, Configuración, Variables y secretos, PANEL_CLAVE.', 503, '');
      // los pedidos que cambian algo tienen que salir del propio panel
      if (r.method === 'POST' && r.headers.get('origin') !== new URL(r.url).origin) return json({ok: false}, 403);
      const sub = await dueno(db, k), dentro = await adentro(r, k, sub);
      if (p === '/entrar' && r.method === 'POST' && !sub) {
        if (!await pasa(env.TOPE_LENTO, 'clave' + ip(r))) return entrada('Demasiados intentos. Esperá un minuto y probá de nuevo.', 429, CLAVE);
        const c = String((await r.formData()).get('clave') || '').slice(0, 200);
        if (!igual(await firma(k, 'c' + c), await firma(k, 'c' + k))) return entrada('Esa clave no es. Probá de nuevo.', 401, CLAVE);
        return new Response(null, {status: 303, headers: {location: '/', 'set-cookie': await galleta(k, 'c', '')}});
      }
      if (p === '/google' && r.method === 'POST') {
        if (!conGoogle(env) || !await pasa(env.TOPE_LENTO, 'google' + ip(r))) return json({ok: false}, 429);
        const o = await leer(r), yo = o ? await quien(o.c, env, k) : '';
        if (!yo || (sub ? !igual(yo, sub) : !dentro)) return json({ok: false}, 401);
        if (!sub) await db.prepare("INSERT INTO ajustes(k,v) VALUES('dueno',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(yo + '.' + await firma(k, 'dueno.' + yo)).run();
        return json({ok: true}, 200, {'set-cookie': await galleta(k, 'g', yo)});
      }
      if (!dentro) return p === '/' ? entrada('', 200, sub ? await boton(env, k, 'entrar') : CLAVE) : json({ok: false}, 401);
      if (p === '/') return pagina(PANEL.replace('/*APPS*/', () => JSON.stringify(APPS)).replace('/*VERSIONES*/', () => JSON.stringify(VERSIONES)).replace('<!--AVISO-->', !sub && conGoogle(env) ? await boton(env, k, 'vincular') : ''));
      if (p === '/datos') {
        const u = new URL(r.url).searchParams, d = +u.get('dias'), a = u.get('app') || '', app = Object.hasOwn(APPS, a) ? a : '';
        return json(await conTablas(db, () => u.has('vivo') ? vivo(app, db) : datos([1, 7, 30].includes(d) ? d : 0, app, db)));
      }
      if (r.method === 'POST' && (p === '/leido' || p === '/borrar')) {
        const o = await leer(r);
        if (!o || !ID.test(o.id)) return json({ok: false}, 400);
        await (p === '/leido' ? db.prepare('UPDATE comentarios SET leido=? WHERE id=?').bind(o.v ? 1 : 0, o.id) : db.prepare('DELETE FROM comentarios WHERE id=?').bind(o.id)).run();
        return json({ok: true});
      }
      if (r.method === 'POST' && p === '/mio') {
        const o = await leer(r);
        if (!o || !ID.test(o.u)) return json({ok: false}, 400);
        await conTablas(db, () => (o.v ? db.prepare('INSERT OR IGNORE INTO mios(u,t) VALUES(?,?)').bind(o.u, ahora()) : db.prepare('DELETE FROM mios WHERE u=?').bind(o.u)).run());
        return json({ok: true});
      }
      if (r.method === 'POST' && p === '/desde') {
        const o = await leer(r);
        if (!o || !FECHA.test(o.f) || medianoche(o.f) > ahora()) return json({ok: false}, 400);
        await conTablas(db, () => db.prepare("INSERT INTO opciones(k,v) VALUES('desde',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(o.f).run());
        return json({ok: true});
      }
      if (p === '/ig') {
        if (r.method === 'GET') return json(await conTablas(db, () => estado(env, db)));
        const o = await leer(r);
        if (!o || r.method !== 'POST') return json({ok: false}, 400);
        return json(await conTablas(db, () => prende(env, db, !!o.v)));
      }
      if (r.method === 'POST' && p === '/salir') return new Response(null, {status: 303, headers: {location: '/', 'set-cookie': 'panel=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict'}});
      return json({ok: false}, 404);
    } catch (e) {
      console.error(e && e.message);
      return json({ok: false}, 500, ['/t', '/c', '/p'].includes(p) ? {'access-control-allow-origin': r.headers.get('origin') || ''} : {});
    }
  }
};
