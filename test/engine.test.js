import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../server/engine.js';

/** Azar repetible. */
function seeded(seed) {
  let s = seed >>> 0;
  return (n) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return Math.floor((s / 2 ** 32) * n);
  };
}
const FILLER = ['guante..0', 'error..0', 'trasplante..0'];
/** bodies: [{ hueso: ['virus.hueso.0'] }, …] con las cartas que lleva cada órgano. */
function table(bodies, hand) {
  const game = engine.createGame({ players: bodies.length, randomInt: seeded(1) });
  game.turn = 0;
  game.bodies = bodies.map((body) =>
    Object.fromEntries(Object.entries(body).map(([slot, on]) => [slot, { card: `organo.${slot}.0`, on: [...on] }])));
  game.hands[0] = [...hand, ...FILLER].slice(0, 3);
  return game;
}
const look = (game, seat) =>
  Object.fromEntries(Object.entries(game.bodies[seat]).map(([slot, o]) => [slot, engine.status(o)]));
const V = (f, n = 0) => `virus.${f}.${n}`;
const M = (f, n = 0) => `medicina.${f}.${n}`;

test('el mazo: 21 órganos, 17 virus, 20 medicinas y 10 tratamientos', () => {
  const deck = engine.buildDeck();
  const count = (types) => deck.filter((c) => types.includes(engine.parse(c).type)).length;
  assert.equal(new Set(deck).size, 68);
  assert.deepEqual([count(['organo']), count(['virus']), count(['medicina'])], [21, 17, 20]);
});

test('un órgano entra solo si no lo tienes', () => {
  const g = table([{ hueso: [] }, {}], ['organo.hueso.1', 'organo.cerebro.0']);
  assert.throws(() => engine.play(g, 0, 'organo.hueso.1', ''));
  engine.play(g, 0, 'organo.cerebro.0', '');
  assert.deepEqual(look(g, 0), { hueso: 'libre', cerebro: 'libre' });
  assert.equal(g.turn, 1);
  assert.equal(g.hands[0].length, 3);
});

test('virus: infecta, anula una medicina o extirpa', () => {
  for (const [on, effect, after] of [
    [[], 'infecta', { hueso: 'infectado' }], [[M('hueso')], 'anula', { hueso: 'libre' }], [[V('hueso', 1)], 'extirpa', {}],
  ]) {
    const g = table([{}, { hueso: on }], [V('hueso')]);
    assert.equal(engine.play(g, 0, V('hueso'), '1.hueso').effect, effect);
    assert.deepEqual(look(g, 1), after);
  }
});

test('medicina: vacuna, inmuniza o cura', () => {
  for (const [on, effect, after] of [[[], 'vacuna', 'vacunado'], [[M('hueso', 1)], 'inmuniza', 'inmune'], [[V('hueso')], 'cura', 'libre']]) {
    const g = table([{ hueso: on }, {}], [M('hueso')]);
    assert.equal(engine.play(g, 0, M('hueso'), '0.hueso').effect, effect);
    assert.deepEqual(look(g, 0), { hueso: after });
  }
});

test('un órgano inmune no lo toca nada, salvo cambiar el cuerpo entero', () => {
  const g = table([{ cerebro: [] }, { hueso: [M('hueso'), M('todo')] }], [V('hueso')]);
  for (const card of [V('hueso'), V('todo'), 'ladron..0', 'trasplante..0']) assert.deepEqual(engine.movesFor(g, 0, card), []);
  g.hands[0] = ['error..0', V('hueso'), V('todo')];
  engine.play(g, 0, 'error..0', '1');
  assert.deepEqual([look(g, 0), look(g, 1)], [{ hueso: 'inmune' }, { cerebro: 'libre' }]);
});

test('comodines: se compara con lo que se va a anular o con el órgano', () => {
  // Un virus comodín se cura con cualquier medicina; una medicina comodín cae con cualquier virus.
  const g = table([{ hueso: [V('todo')], todo: [] }, { hueso: [M('todo')], cerebro: [], todo: [V('cerebro')] }], []);
  assert.deepEqual(engine.movesFor(g, 0, M('corazon')), ['0.hueso', '0.todo']);
  assert.deepEqual(engine.movesFor(g, 0, V('corazon')), ['1.hueso', '1.todo']);
  // En un órgano comodín, la medicina tiene que coincidir con el virus que cura.
  assert.deepEqual(engine.movesFor(g, 1, M('corazon')), []);
  assert.deepEqual(engine.movesFor(g, 1, M('cerebro')), ['1.cerebro', '1.todo']);
});

test('ladrón de órganos: roba con lo que lleve encima, sin repetir órgano', () => {
  const g = table([{ hueso: [] }, { hueso: [], cerebro: [V('cerebro')] }], ['ladron..0']);
  assert.deepEqual(engine.movesFor(g, 0, 'ladron..0'), ['1.cerebro']);
  engine.play(g, 0, 'ladron..0', '1.cerebro');
  assert.deepEqual([look(g, 0), look(g, 1)], [{ hueso: 'libre', cerebro: 'infectado' }, { hueso: 'libre' }]);
});

test('trasplante: entre dos personas cualesquiera, sin repetir órgano', () => {
  const g = table([{}, { hueso: [V('hueso')], cerebro: [] }, { hueso: [], corazon: [] }], ['trasplante..0']);
  assert.deepEqual(engine.movesFor(g, 0, 'trasplante..0'), ['1.hueso>2.hueso', '1.cerebro>2.corazon']);
  engine.play(g, 0, 'trasplante..0', '1.hueso>2.hueso');
  assert.deepEqual([look(g, 1).hueso, look(g, 2).hueso], ['libre', 'infectado']);
});

test('contagio: pasa virus propios a órganos libres del mismo color', () => {
  const g = table([
    { hueso: [V('hueso')], cerebro: [V('todo')] },
    { hueso: [], cerebro: [M('cerebro')] }, { hueso: [], corazon: [] },
  ], ['contagio..0']);
  assert.throws(() => engine.play(g, 0, 'contagio..0', '0.hueso>1.hueso,0.cerebro>1.hueso'));
  assert.throws(() => engine.play(g, 0, 'contagio..0', '0.hueso>1.cerebro'));
  assert.throws(() => engine.play(g, 0, 'contagio..0', ''));
  engine.play(g, 0, 'contagio..0', '0.hueso>1.hueso,0.cerebro>2.corazon');
  assert.deepEqual(look(g, 0), { hueso: 'libre', cerebro: 'libre' });
  assert.deepEqual([look(g, 1).hueso, look(g, 2).corazon], ['infectado', 'infectado']);
});

test('guante de látex: el resto pierde mano y turno', () => {
  const g = table([{}, {}, {}], ['guante..0', V('hueso'), V('todo')]);
  const before = [...g.hands[1], ...g.hands[2]];
  engine.play(g, 0, 'guante..0', '');
  assert.equal(g.turn, 0);
  assert.ok(before.every((c) => g.discard.includes(c)));
  assert.deepEqual(g.hands.map((h) => h.length), [3, 3, 3]);
});

test('se descartan de una a tres cartas propias', () => {
  const g = table([{}, {}], []);
  assert.throws(() => engine.discard(g, 0, []));
  assert.throws(() => engine.discard(g, 0, ['virus.hueso.9']));
  engine.discard(g, 0, FILLER.slice(0, 2));
  assert.equal(g.hands[0].length, 3);
  assert.equal(g.turn, 1);
});

test('al acabarse el mazo se da la vuelta al descarte sin barajar', () => {
  const g = table([{}, {}], []);
  g.discard = [V('hueso'), V('todo')];
  g.deck = [];
  engine.discard(g, 0, FILLER.slice(0, 1));
  assert.ok(g.hands[0].includes(V('hueso')));
  assert.deepEqual(g.deck, [FILLER[0], V('todo')]);
});

test('gana quien tiene cuatro órganos sin infectar', () => {
  const g = table([{ hueso: [], cerebro: [M('cerebro')], todo: [V('todo')], corazon: [] }, {}], ['organo.estomago.0']);
  engine.play(g, 0, 'organo.estomago.0', '');
  assert.equal(g.winner, 0);
  assert.throws(() => engine.discard(g, 0, [g.hands[0][0]]));
});

test('cientos de partidas automáticas acaban y nunca se pierde una carta', () => {
  for (let seed = 0; seed < 400; seed++) {
    const random = seeded(seed);
    const game = engine.createGame({ players: 2 + (seed % 5), randomInt: random });
    let turns = 0;
    while (game.winner === null) {
      assert.ok(++turns < 5000, `la partida ${seed} no acaba`);
      const move = engine.autoMove(game, random);
      if (move.type === 'play') engine.play(game, game.turn, move.card, move.move);
      else engine.discard(game, game.turn, move.cards);
      const table = game.bodies.flatMap((b) => Object.values(b).flatMap((o) => [o.card, ...o.on]));
      const all = [game.deck, game.discard, ...game.hands, table].flat();
      assert.equal(all.length, 68);
      assert.equal(new Set(all).size, 68);
    }
  }
});
