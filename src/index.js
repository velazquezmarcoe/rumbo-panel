// Servicio del panel. /t recibe visitas, /c comentarios, y el resto es la página de Marco, con clave.
import {PANEL, ENTRADA} from './pagina.js';

const TABLAS = [
  'CREATE TABLE IF NOT EXISTS sesiones(s TEXT PRIMARY KEY,u TEXT NOT NULL,ini INTEGER NOT NULL,ult INTEGER NOT NULL,seg INTEGER NOT NULL,disp TEXT NOT NULL,en TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS ses_ult ON sesiones(ult)',
  'CREATE INDEX IF NOT EXISTS ses_u ON sesiones(u,ini)',
  'CREATE TABLE IF NOT EXISTS lugares(s TEXT NOT NULL,l TEXT NOT NULL,seg INTEGER NOT NULL,PRIMARY KEY(s,l)) WITHOUT ROWID',
  'CREATE TABLE IF NOT EXISTS comentarios(id TEXT PRIMARY KEY,t INTEGER NOT NULL,en TEXT NOT NULL,disp TEXT NOT NULL,m INTEGER NOT NULL,txt TEXT NOT NULL,firma TEXT NOT NULL,pub INTEGER NOT NULL,leido INTEGER NOT NULL DEFAULT 0)',
  'CREATE INDEX IF NOT EXISTS com_t ON comentarios(t)'
];
// La primera vez no hay tablas: se crean solas y se repite el pedido.
const conTablas = async (db, f) => {
  try { return await f(); } catch (e) {
    if (!/no such table/i.test(String(e && e.message))) throw e;
    await db.batch(TABLAS.map(q => db.prepare(q)));
    return f();
  }
};
const ID = /^[a-z0-9]{12,32}$/, LUGAR = /^(arca|viaje|web):[a-z0-9-]{1,24}$/, DISP = ['cel', 'tab', 'pc', 'tv'];
const DIA = 86400, HUSO = 10800; // Argentina: tres horas menos, todo el año
const ahora = () => Math.floor(Date.now() / 1000);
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
  await db.batch([
    db.prepare('INSERT INTO sesiones(s,u,ini,ult,seg,disp,en) VALUES(?,?,?,?,?,?,?) ON CONFLICT(s) DO UPDATE SET ult=max(ult,excluded.ult),seg=max(seg,excluded.seg),en=excluded.en').bind(o.s, o.u, ini, ult, seg, o.disp, o.en),
    ...L.map(([k, v]) => db.prepare('INSERT INTO lugares(s,l,seg) VALUES(?,?,?) ON CONFLICT(s,l) DO UPDATE SET seg=max(seg,excluded.seg)').bind(o.s, k, ent(v, DIA)))
  ]);
  return true;
}

async function comentario(o, db) {
  const m = [1, 2, 3].includes(o.m) ? o.m : 0, txt = texto(o.txt, 1000);
  if (!ID.test(o.id) || !LUGAR.test(o.en) || !DISP.includes(o.disp) || !m && !txt) return false;
  const hoy = await db.prepare('SELECT COUNT(*) n FROM comentarios WHERE t>?').bind(ahora() - DIA).first();
  if (hoy.n >= 1000) return false;
  await db.prepare('INSERT OR IGNORE INTO comentarios(id,t,en,disp,m,txt,firma,pub) VALUES(?,?,?,?,?,?,?,?)').bind(o.id, ahora() - ent(o.hace, 60 * DIA), o.en, o.disp, m, txt, o.pub ? texto(o.firma, 60) : '', o.pub ? 1 : 0).run();
  return true;
}

async function datos(dias, db) {
  const n = ahora(), hoy = Math.floor((n - HUSO) / DIA) * DIA + HUSO, d0 = dias ? hoy - (dias - 1) * DIA : 0, dg = Math.max(d0, hoy - 89 * DIA);
  const q = (s, ...v) => db.prepare(s).bind(...v);
  const R = await db.batch([
    q('SELECT en,disp,COUNT(DISTINCT u) n FROM sesiones WHERE ult>? GROUP BY en,disp ORDER BY n DESC', n - 120),
    q('SELECT COUNT(DISTINCT u) u,COUNT(*) s,COALESCE(SUM(seg),0) seg,COALESCE(SUM(seg>=10),0) sl,COALESCE(SUM(CASE WHEN seg>=10 THEN seg END),0) segl FROM sesiones WHERE ult>=?', d0),
    q('SELECT seg FROM sesiones WHERE ult>=?1 AND seg>=10 ORDER BY seg LIMIT 1 OFFSET (SELECT COUNT(*)/2 FROM sesiones WHERE ult>=?1 AND seg>=10)', d0),
    q('SELECT COUNT(*) n FROM (SELECT u FROM sesiones GROUP BY u HAVING MIN(ini)>=?)', d0),
    q(`SELECT date(ult-${HUSO},'unixepoch') d,COUNT(DISTINCT u) u,COUNT(*) s FROM sesiones WHERE ult>=? GROUP BY d ORDER BY d`, dg),
    q('SELECT l.l,SUM(l.seg) seg,COUNT(DISTINCT x.u) u FROM sesiones x JOIN lugares l ON l.s=x.s WHERE x.ult>=? GROUP BY l.l', d0),
    q("SELECT substr(l.l,-1) k,SUM(l.seg) seg,COUNT(DISTINCT x.u) u FROM sesiones x JOIN lugares l ON l.s=x.s WHERE x.ult>=? AND l.l GLOB 'viaje:d[0-9]*-?' GROUP BY k", d0),
    q("SELECT CAST(substr(l.l,8) AS INTEGER) k,SUM(l.seg) seg,COUNT(DISTINCT x.u) u FROM sesiones x JOIN lugares l ON l.s=x.s WHERE x.ult>=? AND l.l GLOB 'viaje:d[0-9]*-?' GROUP BY k ORDER BY k", d0),
    q('SELECT disp,COUNT(DISTINCT u) n FROM sesiones WHERE ult>=? GROUP BY disp ORDER BY n DESC', d0),
    q('SELECT id,t,en,disp,m,txt,firma,pub,leido FROM comentarios ORDER BY t DESC LIMIT 200'),
    q('SELECT COUNT(*) n FROM comentarios WHERE leido=0')
  ]);
  const r = R.map(x => x.results);
  return {t: n, desde: dg, hasta: hoy, vivo: r[0], res: r[1][0], med: r[2][0] ? r[2][0].seg : 0, nuevos: r[3][0].n, dias: r[4], lug: r[5], par: r[6], dia: r[7], disp: r[8], com: r[9], sin: r[10][0].n};
}

/* clave: la cookie lleva el vencimiento firmado con la misma clave, así cambiarla cierra todas las sesiones */
const cod = new TextEncoder();
const firma = async (k, t) => {
  const c = await crypto.subtle.importKey('raw', cod.encode(k), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', c, cod.encode(t)))].map(x => x.toString(16).padStart(2, '0')).join('');
};
const igual = (a, b) => { let d = a.length ^ b.length; for (let i = 0; i < Math.min(a.length, b.length); i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const adentro = async (r, k) => {
  const m = /(?:^|; )panel=(\d+)\.([0-9a-f]{64})/.exec(r.headers.get('cookie') || '');
  return !!m && +m[1] > ahora() && igual(m[2], await firma(k, 'panel.' + m[1]));
};
const pagina = (h, st = 200, x = {}) => {
  const nonce = crypto.randomUUID().replace(/-/g, '');
  return new Response(h.replaceAll('__N__', nonce), {status: st, headers: {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'content-security-policy': `default-src 'none';style-src 'unsafe-inline';script-src 'nonce-${nonce}';connect-src 'self';img-src data:;form-action 'self';base-uri 'none';frame-ancestors 'none'`, ...x}});
};
const entrada = (msj, st) => pagina(ENTRADA.replace('__MSJ__', msj), st);

export default {
  async fetch(r, env) {
    const p = new URL(r.url).pathname, db = env.DB;
    try {
      if (p === '/t' || p === '/c') {
        const de = r.headers.get('origin') || '', cors = {'access-control-allow-origin': env.ORIGEN, 'vary': 'Origin'};
        if (r.method !== 'POST' || de !== env.ORIGEN) return json({ok: false}, 403, cors);
        if (!await pasa(p === '/t' ? env.TOPE : env.TOPE_LENTO, p + ip(r))) return json({ok: false}, 429, cors);
        const o = await leer(r), ok = !!o && await conTablas(db, () => p === '/t' ? visita(o, db) : comentario(o, db));
        return json({ok}, ok ? 200 : 400, cors);
      }
      const k = env.PANEL_CLAVE || '';
      if (k.length < 12) return entrada('Falta la clave del panel, o tiene menos de 12 letras. Se cambia en Cloudflare: Workers, rumbo-panel, Configuración, Variables y secretos, PANEL_CLAVE.', 503);
      if (p === '/entrar' && r.method === 'POST') {
        if (!await pasa(env.TOPE_LENTO, 'clave' + ip(r))) return entrada('Demasiados intentos. Esperá un minuto y probá de nuevo.', 429);
        const c = String((await r.formData()).get('clave') || '').slice(0, 200);
        if (!igual(await firma(k, 'c' + c), await firma(k, 'c' + k))) return entrada('Esa clave no es. Probá de nuevo.', 401);
        const v = ahora() + 60 * DIA;
        return new Response(null, {status: 303, headers: {location: '/', 'set-cookie': `panel=${v}.${await firma(k, 'panel.' + v)}; Path=/; Max-Age=${60 * DIA}; HttpOnly; Secure; SameSite=Strict`}});
      }
      if (!await adentro(r, k)) return p === '/' ? entrada('', 200) : json({ok: false}, 401);
      if (p === '/') return pagina(PANEL);
      if (p === '/datos') {
        const d = +new URL(r.url).searchParams.get('dias');
        return json(await conTablas(db, () => datos([1, 7, 30].includes(d) ? d : 0, db)));
      }
      if (r.method === 'POST' && (p === '/leido' || p === '/borrar')) {
        const o = await leer(r);
        if (!o || !ID.test(o.id)) return json({ok: false}, 400);
        await (p === '/leido' ? db.prepare('UPDATE comentarios SET leido=? WHERE id=?').bind(o.v ? 1 : 0, o.id) : db.prepare('DELETE FROM comentarios WHERE id=?').bind(o.id)).run();
        return json({ok: true});
      }
      if (r.method === 'POST' && p === '/salir') return new Response(null, {status: 303, headers: {location: '/', 'set-cookie': 'panel=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict'}});
      return json({ok: false}, 404);
    } catch (e) {
      console.error(e && e.message);
      return json({ok: false}, 500, p === '/t' || p === '/c' ? {'access-control-allow-origin': env.ORIGEN} : {});
    }
  }
};
