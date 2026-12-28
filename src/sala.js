// Una sala une una tele con los celulares que la manejan. Solo pasa mensajes: no guarda nada.
// Cada celular trae un código propio (i), y la tele decide qué ve cada uno mandando a: [códigos].
const DE_CEL = ['toca', 'tecla', 'texto', 'soy', 'resp', 'sigue', 'todo', 'cambia', 'pide', 'pasa'], quien = w => (w.deserializeAttachment() || {}).i;
export class Sala {
  constructor(ctx) {
    this.ctx = ctx; this.ritmo = new Map();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('p', 'q'));
  }
  avisa(rol, o) { const t = typeof o === 'string' ? o : JSON.stringify(o); for (const w of this.ctx.getWebSockets(rol)) try { w.send(t); } catch (e) {} }
  gente(menos) { return [...new Set(this.ctx.getWebSockets('cel').filter(w => w !== menos).map(quien))]; }
  cels(menos, nuevo) { const l = this.gente(menos); this.avisa('tv', {t: 'cels', n: l.length, l, ...(nuevo ? {nuevo} : {})}); }
  async fetch(r) {
    const u = new URL(r.url).searchParams, tele = u.get('r') === 'tv', k = u.get('k') || '', [c, s] = Object.values(new WebSocketPair());
    const teles = this.ctx.getWebSockets('tv'), cels = this.gente();
    const no = (cod, t) => { this.ctx.acceptWebSocket(s, ['no']); s.close(cod, t); return new Response(null, {status: 101, webSocket: c}); };
    if (tele) {
      // otra pantalla no puede ocupar la sala de una tele conectada
      if (teles.some(w => (w.deserializeAttachment() || {}).k !== k)) return no(4409, 'ocupada');
      this.ctx.acceptWebSocket(s, ['tv']); s.serializeAttachment({k});
      for (const w of teles) w.close(4410, 'reemplazada');
      s.send(JSON.stringify({t: 'cels', n: cels.length, l: cels})); this.avisa('cel', {t: 'tele', ok: 1});
    } else {
      const i = /^[a-z0-9]{10,24}$/.test(u.get('i') || '') ? u.get('i') : crypto.randomUUID().replace(/-/g, '').slice(0, 16), otra = this.ctx.getWebSockets('cel').filter(w => quien(w) === i);
      if (!otra.length && cels.length >= 12) return no(4429, 'llena');
      this.ctx.acceptWebSocket(s, ['cel']); s.serializeAttachment({i});
      // el mismo celular que vuelve a entrar reemplaza su conexión anterior
      for (const w of otra) w.close(4410, 'reemplazada');
      s.send(JSON.stringify({t: 'tele', ok: teles.length ? 1 : 0}));
      this.cels(null, i);
    }
    return new Response(null, {status: 101, webSocket: c});
  }
  webSocketMessage(w, m) {
    const tele = this.ctx.getTags(w)[0] === 'tv';
    if (typeof m !== 'string' || m.length > (tele ? 24000 : 1500)) return w.close(1009, 'largo');
    if (tele) {
      let a = null;
      try { a = JSON.parse(m).a; } catch (e) { return; }
      if (!Array.isArray(a)) return this.avisa('cel', m);
      for (const x of this.ctx.getWebSockets('cel')) if (a.includes(quien(x))) try { x.send(m); } catch (e) {}
      return;
    }
    const seg = Math.floor(Date.now() / 1000), x = this.ritmo.get(w) || {seg, n: 0};
    if (x.seg !== seg) { x.seg = seg; x.n = 0; }
    this.ritmo.set(w, x); if (++x.n > 25) return;
    let o = null;
    try { o = JSON.parse(m); } catch (e) { return; }
    if (!o || !DE_CEL.includes(o.t)) return;
    this.avisa('tv', {...o, de: quien(w)});
  }
  webSocketClose(w) {
    const rol = this.ctx.getTags(w)[0]; this.ritmo.delete(w);
    const quedan = x => this.ctx.getWebSockets(x).filter(y => y !== w).length;
    if (rol === 'tv' && !quedan('tv')) this.avisa('cel', {t: 'tele', ok: 0});
    if (rol === 'cel') this.cels(w);
  }
  webSocketError(w) { this.webSocketClose(w); }
}
