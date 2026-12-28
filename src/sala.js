// Una sala une una tele con los celulares que la manejan. Solo pasa mensajes: no guarda nada.
export class Sala {
  constructor(ctx) {
    this.ctx = ctx; this.ritmo = new Map();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('p', 'q'));
  }
  avisa(rol, o) { const t = typeof o === 'string' ? o : JSON.stringify(o); for (const w of this.ctx.getWebSockets(rol)) try { w.send(t); } catch (e) {} }
  async fetch(r) {
    const u = new URL(r.url).searchParams, tele = u.get('r') === 'tv', k = u.get('k') || '', [c, s] = Object.values(new WebSocketPair());
    const teles = this.ctx.getWebSockets('tv'), cels = this.ctx.getWebSockets('cel');
    const no = (cod, t) => { this.ctx.acceptWebSocket(s, ['no']); s.close(cod, t); return new Response(null, {status: 101, webSocket: c}); };
    if (tele) {
      // otra pantalla no puede ocupar la sala de una tele conectada
      if (teles.some(w => (w.deserializeAttachment() || {}).k !== k)) return no(4409, 'ocupada');
      this.ctx.acceptWebSocket(s, ['tv']); s.serializeAttachment({k});
      for (const w of teles) w.close(4410, 'reemplazada');
      s.send(JSON.stringify({t: 'cels', n: cels.length})); this.avisa('cel', {t: 'tele', ok: 1});
    } else {
      if (cels.length >= 12) return no(4429, 'llena');
      this.ctx.acceptWebSocket(s, ['cel']); s.send(JSON.stringify({t: 'tele', ok: teles.length ? 1 : 0}));
      this.avisa('tv', {t: 'cels', n: cels.length + 1, nuevo: 1});
    }
    return new Response(null, {status: 101, webSocket: c});
  }
  webSocketMessage(w, m) {
    const tele = this.ctx.getTags(w)[0] === 'tv';
    if (typeof m !== 'string' || m.length > (tele ? 24000 : 1500)) return w.close(1009, 'largo');
    if (tele) return this.avisa('cel', m);
    const seg = Math.floor(Date.now() / 1000), x = this.ritmo.get(w) || {seg, n: 0};
    if (x.seg !== seg) { x.seg = seg; x.n = 0; }
    this.ritmo.set(w, x); if (++x.n > 25) return;
    try { if (!['toca', 'tecla', 'texto'].includes(JSON.parse(m).t)) return; } catch (e) { return; }
    this.avisa('tv', m);
  }
  webSocketClose(w) {
    const rol = this.ctx.getTags(w)[0]; this.ritmo.delete(w);
    const quedan = x => this.ctx.getWebSockets(x).filter(y => y !== w).length;
    if (rol === 'tv' && !quedan('tv')) this.avisa('cel', {t: 'tele', ok: 0});
    if (rol === 'cel') this.avisa('tv', {t: 'cels', n: quedan('cel')});
  }
  webSocketError(w) { this.webSocketClose(w); }
}
