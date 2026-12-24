// Una sala: quién está dentro, en qué fase va la partida y qué ve cada jugador.
// No sabe nada de Cloudflare: worker.js la guarda, la despierta y le pasa los mensajes.
import * as engine from './engine.js';

export const MAX_PLAYERS = 6;

export const TIMINGS = {
  autoDelay: 1600, // ritmo de las jugadas automáticas
  offlineGrace: 25_000, // margen para reconectar antes de jugar por ti
  silence: 80_000, // sin señales de un móvil durante este tiempo, se le da por desconectado
  hostGrace: 60_000, // margen antes de ceder el mando de la sala
  emptyRoomTtl: 2 * 60 * 60_000, // una sala vacía se borra pasado este tiempo
};

/** Entero al azar entre 0 y n - 1, sin sesgo. */
export function randomInt(n) {
  const limit = 256 - (256 % n);
  const byte = new Uint8Array(1);
  do crypto.getRandomValues(byte);
  while (byte[0] >= limit);
  return byte[0] % n;
}

/** Sin vocales, para no formar palabras, ni letras que se confundan al dictarlas. */
export const LETTERS = 'CDFGHJKLMNPRSTXZ';
export const randomCode = () => Array.from({ length: 5 }, () => LETTERS[randomInt(LETTERS.length)]).join('');

export class GameError extends Error {}
const fail = (message) => {
  throw new GameError(message);
};

export function cleanName(raw) {
  const name = String(raw ?? '').replace(/[\p{C}\s]+/gu, ' ').trim();
  const short = [...name].slice(0, 14).join('').trim();
  return short || fail('Escribe tu nombre');
}

const SAVED = ['code', 'players', 'hostId', 'phase', 'nextId', 'seq', 'last', 'game', 'gameNumber', 'autoAt'];

export class Room {
  /**
   * saved: lo que devolvió toJSON(), o null para una sala nueva.
   * socketOf(id): conexión abierta de ese jugador, si la hay ({ send, close, lastSeen() }).
   */
  constructor({ code, saved = null, socketOf, timings = {}, now = Date.now }) {
    this.timings = { ...TIMINGS, ...timings };
    this.now = now;
    this.code = code;
    this.players = [];
    this.hostId = null;
    this.phase = 'lobby';
    this.nextId = 1;
    this.game = null;
    this.gameNumber = 0; // no se reinicia: distingue un reparto del siguiente
    this.seq = 0;
    this.last = null;
    this.autoAt = null; // cuándo toca jugar por un ausente
    Object.assign(this, saved);
    this.sockets = new Map();
    let dropped = false;
    for (const player of this.players) {
      const socket = socketOf?.(player.id);
      if (socket) this.sockets.set(player.id, socket);
      else if (player.offlineSince === null) {
        // El servidor se reinició y cortó la conexión sin avisar.
        player.offlineSince = this.now();
        dropped = true;
      }
    }
    if (dropped) this.autoAt = this.autoDeadline();
  }

  toJSON() {
    return Object.fromEntries(SAVED.map((key) => [key, this[key]]));
  }

  socketOf(player) {
    return this.sockets.get(player.id) ?? null;
  }

  get anyoneHere() {
    return this.sockets.size > 0;
  }

  // ---- Jugadores ----

  add(rawName) {
    const name = cleanName(rawName);
    if (this.phase !== 'lobby') fail('Esa partida ya ha empezado');
    if (this.players.length >= MAX_PLAYERS) fail('La sala está completa');
    const taken = new Set(this.players.map((p) => p.name));
    let unique = name;
    for (let i = 2; taken.has(unique); i++) unique = `${name} ${i}`;
    const player = {
      id: this.nextId++,
      token: crypto.randomUUID(),
      name: unique,
      offlineSince: this.now(),
      left: false,
      wins: 0,
    };
    this.players.push(player);
    this.hostId ??= player.id;
    return player;
  }

  resume(token) {
    return this.players.find((p) => p.token === token && !p.left) ?? fail('Esa partida ya no está disponible');
  }

  connect(player, socket) {
    const previous = this.socketOf(player);
    this.sockets.set(player.id, socket);
    player.offlineSince = null;
    if (previous && previous !== socket) previous.close(4001, 'Abierta en otra pestaña');
    this.update();
  }

  disconnect(player, socket) {
    if (this.socketOf(player) !== socket) return;
    this.sockets.delete(player.id);
    player.offlineSince = this.now();
    this.update();
  }

  leave(player) {
    const socket = this.socketOf(player);
    this.sockets.delete(player.id);
    player.left = true;
    player.offlineSince = this.now();
    if (this.phase === 'lobby') this.players = this.players.filter((p) => p !== player);
    if (this.hostId === player.id) this.passHost();
    socket?.close(4000, 'Has salido');
    this.update();
  }

  kick(player, id) {
    this.requireLobby(player);
    const target = this.players.find((p) => p.id === id && p !== player);
    if (target) this.leave(target);
  }

  passHost() {
    const others = this.players.filter((p) => !p.left);
    this.hostId = (others.find((p) => this.socketOf(p)) ?? others[0])?.id ?? null;
  }

  requireHost(player) {
    if (this.hostId !== player.id) fail('Solo puede hacerlo quien lleva la sala');
  }

  requireLobby(player) {
    this.requireHost(player);
    if (this.phase !== 'lobby') fail('La partida ya ha empezado');
  }

  // ---- Partida ----

  start(player) {
    this.requireLobby(player);
    if (this.players.length < 2) fail('Hacen falta al menos dos jugadores');
    this.game = engine.createGame({ players: this.players.length, randomInt });
    this.gameNumber++;
    this.phase = 'playing';
    this.record({ type: 'deal' });
    this.update();
  }

  play(player, card, move) {
    this.act(player, (from) => {
      const { effect } = this.engineCall(() => engine.play(this.game, from, card, move));
      return { type: 'play', card, move, effect };
    });
  }

  discard(player, cards) {
    this.act(player, (from) => {
      this.engineCall(() => engine.discard(this.game, from, cards));
      return { type: 'discard', count: new Set(cards).size };
    });
  }

  engineCall(run) {
    try {
      return run();
    } catch (error) {
      return fail(error.message);
    }
  }

  act(player, move) {
    if (this.phase !== 'playing') fail('La partida ha terminado');
    const from = this.players.indexOf(player);
    this.record({ ...move(from), from });
    if (this.game.winner !== null) {
      this.phase = 'gameEnd';
      this.players[this.game.winner].wins++;
    }
    this.update();
  }

  backToLobby(player) {
    this.requireHost(player);
    if (this.phase !== 'gameEnd') return;
    this.phase = 'lobby';
    this.players = this.players.filter((p) => !p.left);
    this.game = this.last = null;
    this.update();
  }

  /** Otra partida con los mismos; si falta gente, se queda en la sala. */
  again(player) {
    this.backToLobby(player);
    if (this.phase === 'lobby' && this.players.length >= 2) this.start(player);
  }

  // ---- Relojes ----
  // La sala no usa temporizadores: dice cuándo hay que volver a llamarla (nextTick)
  // y entonces hace lo que haya vencido (tick). Así puede dormir entre jugadas.

  autoDeadline() {
    if (!this.anyoneHere || this.phase !== 'playing') return null; // sin nadie mirando, la partida espera
    const player = this.players[this.game.turn];
    if (this.socketOf(player)) return null;
    const grace = player.left ? 0 : player.offlineSince + this.timings.offlineGrace;
    return Math.max(this.now() + this.timings.autoDelay, grace);
  }

  /** De quién se espera jugada con la conexión abierta: hay que vigilar que siga ahí. */
  get awaited() {
    return this.phase === 'playing' ? this.socketOf(this.players[this.game.turn]) : null;
  }

  get host() {
    return this.players.find((p) => p.id === this.hostId) ?? null;
  }

  /** Nadie va a volver: se puede borrar. */
  get expired() {
    if (this.players.every((p) => p.left)) return true;
    return !this.anyoneHere && this.now() >= this.emptySince + this.timings.emptyRoomTtl;
  }

  get emptySince() {
    return Math.max(...this.players.map((p) => p.offlineSince ?? 0));
  }

  nextTick() {
    if (!this.anyoneHere) return this.emptySince + this.timings.emptyRoomTtl;
    const times = [];
    if (this.autoAt !== null) times.push(this.autoAt);
    if (this.awaited) times.push(this.awaited.lastSeen() + this.timings.silence);
    if (this.host && !this.socketOf(this.host)) times.push(this.host.offlineSince + this.timings.hostGrace);
    return times.length ? Math.min(...times) : null;
  }

  tick() {
    const now = this.now();
    const { awaited, host } = this;
    if (awaited && now >= awaited.lastSeen() + this.timings.silence) {
      this.disconnect(this.players[this.game.turn], awaited);
      awaited.close(4002, 'Sin señales');
    }
    if (this.anyoneHere && host && !this.socketOf(host) && now >= host.offlineSince + this.timings.hostGrace) {
      this.passHost();
      this.update();
    }
    if (this.autoAt === null || now < this.autoAt || this.phase !== 'playing') return;
    const player = this.players[this.game.turn];
    const move = engine.autoMove(this.game, randomInt);
    if (move.type === 'play') this.play(player, move.card, move.move);
    else this.discard(player, move.cards);
  }

  // ---- Lo que ve cada jugador ----

  record(event) {
    this.last = { seq: ++this.seq, ...event };
  }

  update() {
    this.autoAt = this.autoDeadline();
    for (const player of this.players) {
      this.socketOf(player)?.send(JSON.stringify({ type: 'state', state: this.viewFor(player) }));
    }
  }

  viewFor(player) {
    const you = this.players.indexOf(player);
    const { game } = this;
    const view = {
      code: this.code,
      phase: this.phase,
      you,
      host: this.players.findIndex((p) => p.id === this.hostId),
      max: MAX_PLAYERS,
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        online: Boolean(this.socketOf(p)),
        left: p.left,
        wins: p.wins,
      })),
    };
    if (this.phase === 'lobby') return view;
    const myTurn = this.phase === 'playing' && game.turn === you;
    return Object.assign(view, {
      gameNumber: this.gameNumber,
      bodies: game.bodies.map((body) =>
        Object.fromEntries(Object.entries(body).map(([slot, organ]) => [
          slot, { status: engine.status(organ), on: organ.on.map((card) => engine.parse(card).family) },
        ]))),
      turn: this.phase === 'playing' ? game.turn : null,
      hand: game.hands[you],
      moves: myTurn ? Object.fromEntries(game.hands[you].map((c) => [c, engine.movesFor(game, you, c)])) : {},
      deck: game.deck.length,
      pile: game.discard.at(-1) ?? null,
      last: this.last,
      winner: game.winner,
    });
  }
}
