// Respuestas de Instagram: cada dos minutos mira los comentarios de las publicaciones de Marco y, si dicen ARCA,
// manda el enlace por privado y avisa abajo del comentario. Usa la API oficial con el permiso IG_TOKEN, que Marco carga en Cloudflare.
// Empieza apagado y se prende desde el panel. No guarda nombres ni textos: solo el número de cada comentario ya contestado.
export const TEXTOS = {
  palabra: 'ARCA',
  privado: '¡Hola! Acá tenés Rumbo al arca, gratis y para jugar en familia. Tocá y jugá: {enlace}\nEste mensaje es automático. Si me escribís, te respondo yo. Marco',
  publico: '¡Te lo mandé por privado! 🙌 Si no lo ves, fijate en Solicitudes.'
};
// Cada publicación manda el enlace que abre jugando lo que se ve en ese video. Se reconoce por el día en que salió, en hora de Argentina.
// Para sumar un reel: agregar un renglón. Las publicaciones que no están acá mandan el enlace para jugar ya.
const SITIO = 'https://velazquezmarcoe.github.io/rumbo/';
export const ENLACES = {'2026-12-30': 'noe', '2027-01-02': 'jonas', '2027-01-03': 'llena', '2027-01-05': 'reyes', '2027-01-08': 'sanson'};
export const enlace = ts => {
  const t = Date.parse(String(ts || '').replace(/\+0000$/, 'Z')), d = t ? new Date(t - 3 * 36e5).toISOString().slice(0, 10) : '';
  return SITIO + (Object.hasOwn(ENLACES, d) ? ENLACES[d] : 'ya') + '/';
};
export const privado = ts => TEXTOS.privado.replace('{enlace}', enlace(ts));
export const TABLAS_IG = [
  'CREATE TABLE IF NOT EXISTS ig(k TEXT PRIMARY KEY,v TEXT NOT NULL)',
  // ok: 0 sin contestar, 1 contestado. n: intentos. e: por qué falló
  'CREATE TABLE IF NOT EXISTS ig_com(id TEXT PRIMARY KEY,t INTEGER NOT NULL,ok INTEGER NOT NULL,n INTEGER NOT NULL,e TEXT NOT NULL)'
];
const API = 'https://graph.instagram.com/', DIA = 86400, ahora = () => Math.floor(Date.now() / 1000), cod = new TextEncoder();
const POSTS = 10, POR_VEZ = 12, INTENTOS = 3;

export const esPalabra = t => new RegExp('(^|[^\\p{L}\\p{N}])' + TEXTOS.palabra + '($|[^\\p{L}\\p{N}])', 'u').test(String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toUpperCase());

class Falla extends Error { constructor(c, m) { super(m); this.c = c; } }
const pide = async (tok, u, cuerpo) => {
  const r = await fetch(API + u, {method: cuerpo ? 'POST' : 'GET', headers: {authorization: 'Bearer ' + tok, ...(cuerpo ? {'content-type': 'application/json'} : {})}, body: cuerpo ? JSON.stringify(cuerpo) : undefined, signal: AbortSignal.timeout(12000)});
  const o = await r.json().catch(() => ({}));
  if (!r.ok || o.error) throw new Falla((o.error && o.error.code) || r.status, String((o.error && o.error.message) || 'sin respuesta').slice(0, 160));
  return o;
};
const lee = async (db, k) => { const f = await db.prepare('SELECT v FROM ig WHERE k=?').bind(k).first(); return f ? f.v : ''; };
const pon = (db, k, v) => db.prepare('INSERT INTO ig(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(k, String(v)).run();

/* El permiso dura 60 días y se renueva solo. El renovado se guarda cifrado con el original: sin IG_TOKEN no se puede leer. */
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))), de64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const llave = async s => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', cod.encode('ig.' + s)), 'AES-GCM', false, ['encrypt', 'decrypt']);
const permiso = async (env, db) => {
  const base = String(env.IG_TOKEN || '').trim();
  if (!base) return '';
  const g = await lee(db, 'permiso');
  if (g) try {
    const [t, iv, x] = g.split('.'), tok = new TextDecoder().decode(await crypto.subtle.decrypt({name: 'AES-GCM', iv: de64(iv)}, await llave(base), de64(x)));
    return {tok, t: +t};
  } catch (e) { /* cargó un permiso nuevo en Cloudflare: vale ese */ }
  return {tok: base, t: 0};
};
const renueva = async (env, db, p) => {
  const n = ahora(), visto = +(await lee(db, 'renovar')) || 0;
  // recién cargado: hay que esperar un día. Después, cada 15 días; si falla, se insiste a las 12 horas
  if (!p.t && !visto) { await pon(db, 'renovar', n + DIA + 3600); return p; }
  if (n < Math.max(visto, p.t + 15 * DIA)) return p;
  await pon(db, 'renovar', n + DIA / 2);
  const r = await fetch(API + 'refresh_access_token?grant_type=ig_refresh_token&access_token=' + encodeURIComponent(p.tok), {signal: AbortSignal.timeout(12000)}), o = await r.json().catch(() => ({}));
  if (!r.ok || !o.access_token) return p;
  const iv = crypto.getRandomValues(new Uint8Array(12)), x = await crypto.subtle.encrypt({name: 'AES-GCM', iv}, await llave(String(env.IG_TOKEN).trim()), cod.encode(o.access_token));
  await pon(db, 'permiso', n + '.' + b64(iv) + '.' + b64(x));
  return {tok: o.access_token, t: n};
};
const cuenta = async tok => { const x = await pide(tok, 'me?fields=user_id,username'), o = Array.isArray(x.data) ? x.data[0] || {} : x; if (!o.username) throw new Falla(0, 'sin cuenta'); return o; };
const motivo = e => e instanceof Falla ? e.c + ' ' + e.message : e && e.name === 'TimeoutError' ? '0 tardó demasiado' : '0 sin conexión';

async function contesta(tok, yo, c, db, texto) {
  const n = ahora();
  // se anota antes de mandar: así un mismo comentario nunca se contesta dos veces
  const mio = await db.prepare('INSERT INTO ig_com(id,t,ok,n,e) VALUES(?1,?2,0,1,?3) ON CONFLICT(id) DO UPDATE SET t=?2,n=n+1 WHERE ok=0 AND n<?4 AND t<?2-600 RETURNING id').bind(c.id, n, 'enviando', INTENTOS).first();
  if (!mio) return 0;
  try {
    await pide(tok, yo.user_id + '/messages', {recipient: {comment_id: c.id}, message: {text: texto}});
  } catch (e) {
    await db.prepare('UPDATE ig_com SET e=? WHERE id=?').bind(motivo(e), c.id).run();
    if (e.c === 190) throw e;
    return 0;
  }
  await db.prepare("UPDATE ig_com SET ok=1,e='' WHERE id=?").bind(c.id).run();
  try { await pide(tok, c.id + '/replies', {message: TEXTOS.publico}); } catch (e) { await db.prepare('UPDATE ig_com SET e=? WHERE id=?').bind('aviso: ' + motivo(e), c.id).run(); }
  return 1;
}

export async function repasa(env, db) {
  const desde = +(await lee(db, 'prendido')) || 0;
  if (!desde) return 'apagado';
  let p = await permiso(env, db);
  if (!p) { await pon(db, 'estado', ahora() + ' 190 falta el permiso'); return 'sin permiso'; }
  try {
    p = await renueva(env, db, p);
    const yo = await cuenta(p.tok), M = (await pide(p.tok, 'me/media?fields=id,comments_count,timestamp&limit=' + POSTS)).data || [];
    const vistos = JSON.parse(await lee(db, 'vistos') || '{}'), todo = Math.floor(ahora() / 120) % 5 === 0, sig = {};
    let hechos = 0;
    for (const m of M) {
      const k = m.comments_count || 0;
      // solo se leen las publicaciones con comentarios nuevos; cada diez minutos, todas las que tienen alguno
      if (!k || !todo && vistos[m.id] === k) { sig[m.id] = k; continue; }
      const C = (await pide(p.tok, m.id + '/comments?fields=id,text,username,timestamp&limit=50')).data || [];
      let falta = false;
      for (const c of C) {
        const t = Date.parse(String(c.timestamp || '').replace(/\+0000$/, 'Z')) / 1000;
        if (!c.id || !(t >= desde) || t < ahora() - 6.5 * DIA || c.username === yo.username || !esPalabra(c.text)) continue;
        if (hechos >= POR_VEZ) { falta = true; break; }
        hechos += await contesta(p.tok, yo, c, db, privado(m.timestamp));
      }
      sig[m.id] = falta ? -1 : k;
    }
    await pon(db, 'vistos', JSON.stringify(sig));
    await pon(db, 'cuenta', yo.username);
    await pon(db, 'estado', ahora() + ' ok');
    await db.prepare('DELETE FROM ig_com WHERE t<?').bind(ahora() - 60 * DIA).run();
    return hechos;
  } catch (e) {
    await pon(db, 'estado', ahora() + ' ' + motivo(e));
    return 'falla';
  }
}

export async function estado(env, db) {
  const [a, b] = await db.batch([db.prepare("SELECT k,v FROM ig WHERE k IN('prendido','cuenta','estado')"), db.prepare("SELECT COALESCE(SUM(ok=1),0) si,COALESCE(SUM(ok=0),0) no,(SELECT e FROM ig_com WHERE e<>'' AND e<>'enviando' ORDER BY t DESC LIMIT 1) e FROM ig_com")]);
  const o = Object.fromEntries(a.results.map(x => [x.k, x.v])), [t, ...m] = (o.estado || '').split(' ');
  return {permiso: !!String(env.IG_TOKEN || '').trim(), on: +(o.prendido || 0) > 0, cuenta: o.cuenta || '', t: +t || 0, m: m.join(' '), ...b.results[0], textos: {...TEXTOS, privado: TEXTOS.privado.replace('{enlace}', SITIO + '(juego del video)/')}};
}
/* al prender se comprueba el permiso, y se contesta solo lo que comenten desde ese momento */
export async function prende(env, db, si) {
  if (si) {
    const p = await permiso(env, db);
    if (!p) return {ok: false, m: '190 falta el permiso'};
    try { const yo = await cuenta(p.tok); await pide(p.tok, 'me/media?fields=id,comments_count&limit=1'); await pon(db, 'cuenta', yo.username); } catch (e) { return {ok: false, m: motivo(e)}; }
  }
  if (si && +(await lee(db, 'prendido')) > 0) return {ok: true};
  await pon(db, 'prendido', si ? ahora() : 0);
  await pon(db, 'estado', '');
  return {ok: true};
}
