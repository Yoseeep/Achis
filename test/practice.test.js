import test from 'node:test';
import assert from 'node:assert/strict';
import { Practice } from '../public/practice.js';

test('el guion de la práctica se puede seguir hasta ganar', () => {
  let s;
  const p = new Practice('Ana', (next) => (s = next));
  let guided = 0;
  while (s.practice.card) {
    // Lo que no toca no hace nada.
    assert.equal(p.send('discard', { cards: s.hand }), false);
    const { card, discard } = s.practice;
    assert.ok(s.hand.includes(card));
    assert.ok(discard.length ? p.send('discard', { cards: [card] }) : p.send('play', { card, move: s.moves[card][0] }));
    assert.equal(p.send('discard', { cards: s.hand }), false, 'le toca al rival');
    p.stop();
    p.answer();
    guided++;
  }
  assert.equal(guided, 7);
  assert.equal(s.practice.discard, null);
  for (const [card, move] of [['organo.cerebro.0', ''], ['organo.hueso.1', ''], ['medicina.todo.0', '0.estomago']]) {
    assert.ok(p.send('play', { card, move }));
    p.stop();
    if (s.phase === 'playing') p.answer();
  }
  assert.equal(s.winner, 0);
});
