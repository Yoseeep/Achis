// Cloudflare: la web se sirve desde public/ y cada sala vive en su propio Durable Object,
// que guarda la partida y duerme entre jugadas sin cortar las conexiones.
import { DurableObject } from 'cloudflare:workers';
import { GameError, LETTERS, randomCode, Room } from './room.js';

const MAX_MESSAGE = 2048;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/ws') return new Response('No encontrado', { status: 404 });
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('Se esperaba un WebSocket', { status: 426 });

    // Frena a quien prueba códigos al azar y protege el límite diario gratuito.
    const { success } = await env.LIMITE.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'local' });
    if (!success) return new Response('Demasiados intentos', { status: 429 });

    const enter = (code, mode) => {
      const target = new URL(`/${mode}/${code}`, url);
      return env.SALAS.get(env.SALAS.idFromName(code)).fetch(new Request(target, request));
    };
    const code = url.searchParams.get('sala');
    if (code !== null) {
      return new RegExp(`^[${LETTERS}]{5}$`).test(code) ? enter(code, 'entrar') : new Response('Código no válido', { status: 400 });
    }
    for (let i = 0; i < 5; i++) {
      const response = await enter(randomCode(), 'crear');
      if (response.status !== 409) return response; // 409: ese código está en uso
    }
    return new Response('No hay códigos libres', { status: 503 });
  },
};

export class Sala extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.links = new Map(); // WebSocket → lo que necesita Room de él
    this.timings = env.TIMINGS ? JSON.parse(env.TIMINGS) : {}; // solo lo usan las pruebas
    // Los latidos se contestan sin despertar la sala.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    const saved = ctx.storage.kv.get('sala');
    this.room = saved ? this.open(saved.code, saved) : null;
    this.alarmAt = undefined; // aún no se sabe qué alarma hay puesta
  }

  open(code, saved = null) {
    const byPlayer = new Map();
    for (const ws of this.ctx.getWebSockets()) {
      const { playerId } = ws.deserializeAttachment() ?? {};
      if (playerId && ws.readyState === WebSocket.OPEN) byPlayer.set(playerId, this.link(ws));
    }
    return new Room({ code, saved, socketOf: (id) => byPlayer.get(id), timings: this.timings });
  }

  link(ws) {
    if (!this.links.has(ws)) {
      this.links.set(ws, {
        heard: 0, // último mensaje; se olvida al dormir, pero los latidos no
        send: (text) => {
          try {
            ws.send(text);
          } catch { /* se está cerrando: llegará su webSocketClose */ }
        },
        close: (code, reason) => {
          ws.serializeAttachment({}); // ya no representa a nadie
          ws.close(code, reason);
        },
        lastSeen: () => {
          const ping = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
          return Math.max(ping, this.link(ws).heard, ws.deserializeAttachment()?.at ?? 0);
        },
      });
    }
    return this.links.get(ws);
  }

  fetch(request) {
    const [, mode, code] = new URL(request.url).pathname.split('/');
    if (mode === 'crear' && (this.room || this.ctx.getWebSockets().length)) return new Response(null, { status: 409 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ mode, code });
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, data) {
    if (typeof data !== 'string' || data.length > MAX_MESSAGE) return ws.close(1009, 'Mensaje demasiado grande');
    let message;
    try {
      message = JSON.parse(data);
    } catch {
      return;
    }
    const { playerId, mode, code } = ws.deserializeAttachment() ?? {};
    const type = String(message?.type);
    try {
      if (mode) this.enter(ws, mode, code, type, message);
      else {
        const player = this.room?.players.find((p) => p.id === playerId);
        if (player) {
          this.link(ws).heard = Date.now();
          this.play(player, type, message);
        }
      }
    } catch (error) {
      if (!(error instanceof GameError)) console.error(error);
      const text = error instanceof GameError ? error.message : 'Algo ha fallado en el servidor';
      ws.send(JSON.stringify({ type: 'error', about: type, message: text }));
      if (mode) ws.close(4010, 'No has entrado'); // un intento por conexión
    }
    this.save();
  }

  enter(ws, mode, code, type, message) {
    let { room } = this;
    let player;
    if (mode === 'crear') {
      if (type !== 'create') return;
      room = this.open(code);
      player = room.add(message.name);
      this.room = room;
    } else if (type === 'join') {
      if (!room) throw new GameError('No hay ninguna partida con ese código');
      player = room.add(message.name);
    } else if (type === 'resume') {
      if (!room) throw new GameError('Esa partida ya no está disponible');
      player = room.resume(message.token);
    } else return;
    ws.serializeAttachment({ playerId: player.id, at: Date.now() });
    ws.send(JSON.stringify({ type: 'joined', code: room.code, token: player.token }));
    room.connect(player, this.link(ws));
  }

  play(player, type, message) {
    const { room } = this;
    switch (type) {
      case 'kick': return room.kick(player, message.id);
      case 'start': return room.start(player);
      case 'play': return room.play(player, String(message.card), String(message.move));
      case 'discard': return room.discard(player, Array.isArray(message.cards) ? message.cards.map(String) : []);
      case 'again': return room.again(player);
      case 'lobby': return room.backToLobby(player);
      case 'leave': return room.leave(player);
    }
  }

  webSocketClose(ws) {
    const { playerId } = ws.deserializeAttachment() ?? {};
    const player = this.room?.players.find((p) => p.id === playerId);
    if (player) this.room.disconnect(player, this.link(ws));
    this.links.delete(ws);
    try {
      ws.close(); // completa el cierre si lo empezó el móvil
    } catch { /* ya estaba cerrado */ }
    this.save();
  }

  webSocketError(ws) {
    this.webSocketClose(ws);
  }

  alarm() {
    this.alarmAt = null;
    this.room?.tick();
    this.save();
  }

  /** Guarda la partida y pone el despertador para lo próximo que deba ocurrir solo. */
  save() {
    const { storage } = this.ctx;
    if (!this.room) return;
    if (this.room.expired) {
      this.room = null;
      this.alarmAt = null;
      storage.deleteAlarm();
      storage.deleteAll();
      return;
    }
    storage.kv.put('sala', this.room.toJSON());
    const next = this.room.nextTick();
    if (next === this.alarmAt) return;
    this.alarmAt = next;
    if (next === null) storage.deleteAlarm();
    else storage.setAlarm(next);
  }
}
