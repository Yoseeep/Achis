// Partida de práctica: un guion corto con las mismas reglas, sin servidor y sin nadie más.
import * as engine from './engine.js';

const YOU = 0;
const RIVAL = 1;
const PAUSE = 1700; // para que dé tiempo a ver qué hace el rival
const randomInt = (n) => Math.floor(Math.random() * n);

const HANDS = [
  ['organo.corazon.0', 'virus.hueso.0', 'medicina.corazon.0'],
  ['organo.hueso.0', 'virus.corazon.0', 'virus.cerebro.0'],
];

/** say: indicación. play o discard: lo que hay que hacer. draw: lo que robas. rival: su respuesta y lo que roba. */
const STEPS = [
  {
    say: 'Para ganar necesitas cuatro órganos sanos. Empieza por el corazón: tócalo y pulsa Jugar.',
    play: ['organo.corazon.0', ''], draw: 'organo.cerebro.0',
    rival: { play: ['organo.hueso.0', ''], draw: 'virus.corazon.1' },
  },
  {
    say: 'Moco ya tiene un hueso. Los virus atacan a los órganos de su color: toca el virus amarillo y después su hueso.',
    play: ['virus.hueso.0', '1.hueso'], draw: 'virus.hueso.1',
    rival: { play: ['virus.corazon.0', '0.corazon'], draw: 'virus.estomago.1' },
  },
  {
    say: 'Te ha infectado el corazón, y un órgano infectado no cuenta. Cúralo con la medicina roja.',
    play: ['medicina.corazon.0', '0.corazon'], draw: 'medicina.corazon.1',
    rival: { discard: ['virus.cerebro.0'], draw: 'organo.estomago.0' },
  },
  {
    say: 'Sobre un órgano sano, la medicina es una vacuna. Protege tu corazón con la otra medicina roja.',
    play: ['medicina.corazon.1', '0.corazon'], draw: 'ladron..0',
    rival: { play: ['virus.corazon.1', '0.corazon'], draw: 'virus.estomago.0' },
  },
  {
    say: 'La vacuna ha parado el virus. Con dos vacunas quedaría inmunizado para siempre. Ahora lanza el segundo virus amarillo a su hueso: como ya está infectado, lo extirpas.',
    play: ['virus.hueso.1', '1.hueso'], draw: 'virus.corazon.2',
    rival: { play: ['organo.estomago.0', ''], draw: 'virus.hueso.2' },
  },
  {
    say: 'Los tratamientos hacen cosas especiales. Usa el ladrón de órganos para quedarte con su estómago.',
    play: ['ladron..0', '1.estomago'], draw: 'organo.hueso.1',
    rival: { play: ['virus.estomago.0', '0.estomago'], draw: 'virus.hueso.3' },
  },
  {
    say: 'Si una carta no te sirve, cámbiala: descartar también gasta el turno. Toca el virus rojo y pulsa Descartar.',
    discard: ['virus.corazon.2'], draw: 'medicina.todo.0',
    rival: { discard: ['virus.hueso.2'], draw: 'virus.cerebro.1' },
  },
];
const NAMES = { corazon: 'el corazón', cerebro: 'el cerebro', estomago: 'el estómago', hueso: 'el hueso' };
const list = (words) => words.join(', ').replace(/, ([^,]*)$/, ' y $1');

/** Tramo final, ya sin guía: recuerda lo que falta para ganar. */
function finishText(body) {
  const missing = engine.FAMILIES.filter((f) => !body[f]).map((f) => NAMES[f]);
  const sick = engine.FAMILIES.filter((f) => body[f] && engine.status(body[f]) === 'infectado').map((f) => NAMES[f]);
  const todo = [missing.length && `poner ${list(missing)}`, sick.length && `curar ${list(sick)}`].filter(Boolean);
  return `Ya sabes jugar: termina por tu cuenta. Te falta ${todo.join(' y ')}.`;
}

export class Practice {
  /** show(estado): pinta la partida, con la misma forma que los estados del servidor. */
  constructor(name, show) {
    this.name = name;
    this.show = show;
    this.step = 0;
    this.seq = 1;
    this.last = { seq: 1, type: 'deal' };
    this.id = `practica-${Date.now()}`;
    const draws = STEPS.flatMap((step) => [step.draw, step.rival.draw]);
    const used = new Set([...HANDS.flat(), ...draws]);
    const game = engine.createGame({ players: 2, randomInt });
    const rest = [...game.deck, ...game.hands.flat()].filter((card) => !used.has(card));
    this.game = Object.assign(game, { deck: [...rest, ...draws.reverse()], hands: HANDS.map((h) => [...h]), turn: YOU });
    this.update();
  }

  get guide() {
    return STEPS[this.step] ?? null;
  }

  /** Mismos mensajes que se mandan al servidor. Devuelve si la jugada ha entrado. */
  send(type, data) {
    const { guide } = this;
    if (this.game.turn !== YOU || this.game.winner !== null) return false;
    if (guide) {
      const expected = guide.play ? type === 'play' && data.card === guide.play[0] && data.move === guide.play[1]
        : type === 'discard' && String(data.cards) === String(guide.discard);
      if (!expected) return false;
    }
    this.act(YOU, type === 'play' ? { play: [data.card, data.move] } : { discard: data.cards });
    if (this.game.winner === null) this.timer = setTimeout(() => this.answer(), PAUSE);
    return true;
  }

  answer() {
    const { guide } = this;
    this.step++;
    // Al final el rival solo cambia cartas, para que puedas terminar con calma.
    this.act(RIVAL, guide?.rival ?? { discard: [this.game.hands[RIVAL][0]] });
  }

  act(from, { play, discard }) {
    const event = play
      ? { type: 'play', card: play[0], move: play[1], ...engine.play(this.game, from, ...play) }
      : { type: 'discard', count: discard.length };
    if (discard) engine.discard(this.game, from, discard);
    this.last = { seq: ++this.seq, from, ...event };
    this.update();
  }

  stop() {
    clearTimeout(this.timer);
  }

  update() {
    const { game, guide } = this;
    const mine = game.turn === YOU && game.winner === null;
    const view = engine.viewOf(game, YOU);
    if (guide) view.moves = guide.play && mine ? { [guide.play[0]]: [guide.play[1]] } : {};
    const player = (id, name) => ({ id, name, online: true, left: false, wins: 0 });
    this.show({
      ...view,
      phase: game.winner === null ? 'playing' : 'gameEnd',
      you: YOU,
      host: YOU,
      players: [player(1, this.name), player(2, 'Moco')],
      gameNumber: this.id,
      last: this.last,
      practice: {
        say: mine ? (guide?.say ?? finishText(game.bodies[YOU])) : 'Le toca a Moco.',
        card: mine ? (guide?.play?.[0] ?? guide?.discard?.[0] ?? null) : null,
        discard: guide ? guide.discard ?? [] : null, // null: se puede descartar lo que se quiera
      },
    });
  }
}
