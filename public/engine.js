// Reglas, sin red: las usan el servidor y la partida de práctica. Una carta es un texto: "tipo.familia.número".
// Cada cuerpo es { familia: { card, on } }: un órgano y las cartas que lleva encima.
export const FAMILIES = ['corazon', 'cerebro', 'estomago', 'hueso'];
export const WILD = 'todo'; // comodín: vale para cualquier familia
export const HAND = 3;

const EACH = { organo: [5, 1], virus: [4, 1], medicina: [4, 4] }; // [por familia, comodines]
const TREATMENTS = { contagio: 2, ladron: 3, trasplante: 3, guante: 1, error: 1 };

export function buildDeck() {
  const deck = [];
  for (const [type, [perFamily, wild]] of Object.entries(EACH)) {
    for (const family of FAMILIES) for (let i = 0; i < perFamily; i++) deck.push(`${type}.${family}.${i}`);
    for (let i = 0; i < wild; i++) deck.push(`${type}.${WILD}.${i}`);
  }
  for (const [type, n] of Object.entries(TREATMENTS)) for (let i = 0; i < n; i++) deck.push(`${type}..${i}`);
  return deck;
}

export function parse(card) {
  const [type, family] = card.split('.');
  return { type, family };
}

function shuffle(cards, randomInt) {
  for (let i = cards.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export function createGame({ players, randomInt }) {
  const game = {
    deck: shuffle(buildDeck(), randomInt),
    discard: [],
    hands: Array.from({ length: players }, () => []),
    bodies: Array.from({ length: players }, () => ({})),
    turn: randomInt(players),
    winner: null,
  };
  refill(game);
  return game;
}

function refill(game) {
  for (const hand of game.hands) {
    while (hand.length < HAND) {
      // Al acabarse el mazo se da la vuelta al descarte, sin barajar.
      if (!game.deck.length) game.deck = game.discard.splice(0).reverse();
      if (!game.deck.length) return;
      hand.push(game.deck.pop());
    }
  }
}

/** 'libre', 'infectado', 'vacunado' o 'inmune'. */
export function status({ on }) {
  if (!on.length) return 'libre';
  if (parse(on[0]).type === 'virus') return 'infectado';
  return on.length === 1 ? 'vacunado' : 'inmune';
}

const matches = (a, b) => a === b || a === WILD || b === WILD;
export const isComplete = (body) => Object.values(body).filter((o) => status(o) !== 'infectado').length >= 4;

/**
 * Un virus o una medicina se compara con lo que hay encima del órgano si va a anularlo,
 * y con el propio órgano en los demás casos.
 */
function affects(card, slot, organ) {
  const { type, family } = parse(card);
  const state = status(organ);
  if (state === 'inmune') return false;
  const cancels = (type === 'virus' && state === 'vacunado') || (type === 'medicina' && state === 'infectado');
  return matches(family, cancels ? parse(organ.on[0]).family : slot);
}

const organs = (game) =>
  game.bodies.flatMap((body, seat) => Object.entries(body).map(([slot, organ]) => ({ seat, slot, organ })));
const at = ({ seat, slot }) => `${seat}.${slot}`;

/**
 * Jugadas posibles con una carta, como textos:
 *   ""                 no hay nada que elegir
 *   "1.corazon"        ese órgano del asiento 1
 *   "0.hueso>1.hueso"  dos órganos (trasplante) o de dónde a dónde salta un virus (contagio)
 *   "1"                todo el cuerpo del asiento 1
 * Un contagio une varios saltos con comas; aquí salen de uno en uno.
 */
export function movesFor(game, seat, card) {
  const { type, family } = parse(card);
  const mine = game.bodies[seat];
  const all = organs(game);
  const movable = all.filter((o) => status(o.organ) !== 'inmune');
  switch (type) {
    case 'organo':
      return mine[family] ? [] : [''];
    case 'virus':
      return all.filter((o) => o.seat !== seat && affects(card, o.slot, o.organ)).map(at);
    case 'medicina':
      return all.filter((o) => o.seat === seat && affects(card, o.slot, o.organ)).map(at);
    case 'ladron':
      return movable.filter((o) => o.seat !== seat && !mine[o.slot]).map(at);
    case 'trasplante':
      return movable.flatMap((a) =>
        movable
          .filter((b) => b.seat > a.seat)
          // Nadie puede acabar con dos órganos iguales.
          .filter((b) => a.slot === b.slot || (!game.bodies[a.seat][b.slot] && !game.bodies[b.seat][a.slot]))
          .map((b) => `${at(a)}>${at(b)}`));
    case 'contagio':
      return all
        .filter((a) => a.seat === seat && status(a.organ) === 'infectado')
        .flatMap((a) =>
          all
            .filter((b) => b.seat !== seat && status(b.organ) === 'libre' && matches(parse(a.organ.on[0]).family, b.slot))
            .map((b) => `${at(a)}>${at(b)}`));
    case 'error':
      return game.bodies.map((_, s) => String(s)).filter((s) => Number(s) !== seat);
    default: // guante
      return [''];
  }
}

function isLegal(game, seat, card, move) {
  const moves = movesFor(game, seat, card);
  if (parse(card).type !== 'contagio') return moves.includes(move);
  const hops = move.split(',');
  const ends = hops.flatMap((hop) => hop.split('>'));
  return hops.every((hop) => moves.includes(hop)) && new Set(ends).size === ends.length;
}

const find = (game, place) => {
  const [seat, slot] = place.split('.');
  return { body: game.bodies[seat], slot, organ: game.bodies[seat][slot] };
};

/** Aplica una carta que ya ha salido de la mano y dice qué ha pasado. */
function applyEffect(game, seat, card, move) {
  const { type, family } = parse(card);
  if (type === 'organo') {
    game.bodies[seat][family] = { card, on: [] };
    return null;
  }
  if (type === 'virus' || type === 'medicina') {
    const { body, slot, organ } = find(game, move);
    const state = status(organ);
    if (state === 'libre' || (type === 'medicina' && state === 'vacunado')) {
      organ.on.push(card);
      if (type === 'virus') return 'infecta';
      return state === 'libre' ? 'vacuna' : 'inmuniza';
    }
    game.discard.push(card, ...organ.on.splice(0));
    if (type === 'medicina') return 'cura';
    if (state === 'vacunado') return 'anula';
    game.discard.push(organ.card);
    delete body[slot];
    return 'extirpa';
  }
  game.discard.push(card);
  if (type === 'ladron') {
    const { body, slot, organ } = find(game, move);
    delete body[slot];
    game.bodies[seat][slot] = organ;
  } else if (type === 'trasplante') {
    const [a, b] = move.split('>').map((place) => find(game, place));
    delete a.body[a.slot];
    delete b.body[b.slot];
    a.body[b.slot] = b.organ;
    b.body[a.slot] = a.organ;
  } else if (type === 'contagio') {
    for (const hop of move.split(',')) {
      const [from, to] = hop.split('>').map((place) => find(game, place));
      to.organ.on.push(from.organ.on.pop());
    }
  } else if (type === 'error') {
    [game.bodies[seat], game.bodies[move]] = [game.bodies[move], game.bodies[seat]];
  } else if (type === 'guante') {
    game.hands.forEach((hand, s) => s !== seat && game.discard.push(...hand.splice(0)));
  }
  return null;
}

function requireTurn(game, seat) {
  if (game.winner !== null) throw new Error('La partida ha terminado');
  if (game.turn !== seat) throw new Error('No es tu turno');
}

export function play(game, seat, card, move) {
  requireTurn(game, seat);
  const hand = game.hands[seat];
  if (!hand.includes(card)) throw new Error('Esa carta no está en tu mano');
  if (!isLegal(game, seat, card, move)) throw new Error('Esa carta no se puede jugar ahí');
  hand.splice(hand.indexOf(card), 1);
  const effect = applyEffect(game, seat, card, move);
  // Con el guante, el resto gasta su turno en robar otra mano, así que vuelve a tocarle a la misma persona.
  endTurn(game, seat, parse(card).type === 'guante');
  return { effect };
}

export function discard(game, seat, cards) {
  requireTurn(game, seat);
  const hand = game.hands[seat];
  const unique = [...new Set(cards)];
  if (!unique.length || !unique.every((c) => hand.includes(c))) throw new Error('Elige cartas de tu mano');
  game.hands[seat] = hand.filter((c) => !unique.includes(c));
  game.discard.push(...unique);
  endTurn(game, seat, false);
}

function endTurn(game, seat, again) {
  refill(game);
  // Un trasplante puede completar dos cuerpos a la vez: manda el de quien ha jugado.
  const order = game.bodies.map((_, i) => (seat + i) % game.bodies.length);
  game.winner = order.find((s) => isComplete(game.bodies[s])) ?? null;
  if (game.winner === null && !again) game.turn = (seat + 1) % game.bodies.length;
}

/** Lo que puede ver un asiento: la mesa entera, pero solo su mano. */
export function viewOf(game, seat) {
  const playing = game.winner === null;
  return {
    bodies: game.bodies.map((body) =>
      Object.fromEntries(Object.entries(body).map(([slot, organ]) => [
        slot, { status: status(organ), on: organ.on.map((card) => parse(card).family) },
      ]))),
    turn: playing ? game.turn : null,
    hand: game.hands[seat],
    moves: playing && game.turn === seat ? Object.fromEntries(game.hands[seat].map((c) => [c, movesFor(game, seat, c)])) : {},
    deck: game.deck.length,
    pile: game.discard.at(-1) ?? null,
    winner: game.winner,
  };
}

// ---- Jugada automática para quien no está ----

const WORTH = { infectado: 3, libre: 10, vacunado: 14, inmune: 20 };
const worth = (body) => Object.values(body).reduce((sum, o) => sum + WORTH[status(o)], isComplete(body) ? 100 : 0);

function balance(game, seat) {
  const rivals = game.bodies.filter((_, s) => s !== seat).map(worth);
  return worth(game.bodies[seat]) - 0.6 * Math.max(...rivals) - 0.1 * rivals.reduce((a, b) => a + b, 0);
}

/** Todos los saltos que quepan, sin repetir origen ni destino. */
function widestSpread(hops) {
  const used = new Set();
  return hops.filter((hop) => {
    const ends = hop.split('>');
    if (ends.some((end) => used.has(end))) return false;
    ends.forEach((end) => used.add(end));
    return true;
  }).join(',');
}

/** La jugada que mejor deja a quien la hace; si ninguna mejora nada, descarta lo que no sirve. */
export function autoMove(game, randomInt) {
  const seat = game.turn;
  // Una jugada floja de vez en cuando: sin ella, varias manos automáticas pueden repetirse sin fin.
  if (!randomInt(12)) return { type: 'discard', cards: [...game.hands[seat]] };
  const now = balance(game, seat);
  let best = { gain: 0.5 };
  for (const card of game.hands[seat]) {
    const { type } = parse(card);
    const moves = movesFor(game, seat, card);
    for (const move of type === 'contagio' && moves.length ? [widestSpread(moves)] : moves) {
      let gain = 2; // guante: un turno de ventaja
      if (type !== 'guante') {
        const trial = { bodies: structuredClone(game.bodies), discard: [] };
        applyEffect(trial, seat, card, move);
        gain = balance(trial, seat) - now;
      }
      if (gain > best.gain) best = { gain, card, move };
    }
  }
  if (best.card) return { type: 'play', card: best.card, move: best.move };
  const useless = game.hands[seat].filter((card) => !movesFor(game, seat, card).length);
  return { type: 'discard', cards: useless.length ? useless : [...game.hands[seat]] };
}
