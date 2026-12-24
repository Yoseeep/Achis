// Arranca el simulador local de Cloudflare y juega contra él por la red.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';

const FAST = { autoDelay: 1, offlineGrace: 400, silence: 1500, hostGrace: 300 };
const root = new URL('..', import.meta.url);
const freePort = () =>
  new Promise((resolve) => {
    const s = createServer().listen(0, () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

let port;
let server;
const data = mkdtempSync(join(tmpdir(), 'achis-'));

async function boot() {
  server = spawn(
    process.execPath,
    ['node_modules/wrangler/bin/wrangler.js', 'dev', '--port', port, '--persist-to', data,
      '--show-interactive-dev-session=false', '--var', `TIMINGS:${JSON.stringify(FAST)}`],
    { cwd: root, env: { ...process.env, WRANGLER_SEND_METRICS: 'false' }, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let log = '';
  server.stdout.on('data', (d) => (log += d));
  server.stderr.on('data', (d) => (log += d));
  for (let i = 0; i < 300; i++) {
    if (await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`el simulador no arranca:\n${log}`);
}

async function halt() {
  if (server.exitCode !== null || server.signalCode) return;
  const gone = new Promise((r) => server.on('exit', r));
  server.kill('SIGINT');
  const stuck = setTimeout(() => server.kill('SIGKILL'), 5000);
  await gone;
  clearTimeout(stuck);
}

process.on('exit', () => server?.kill('SIGKILL'));
before(async () => {
  port = await freePort();
  await boot();
});
after(async () => {
  await halt();
  rmSync(data, { recursive: true, force: true });
});

/** Cada partida es un destino distinto: el código va en la dirección. */
function client(code) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws${code ? `?sala=${code}` : ''}`);
  const c = { ws, messages: [], state: null, closed: null, waiters: [], onState: null };
  const check = () => (c.waiters = c.waiters.filter((w) => !w()));
  ws.on('message', (d) => {
    if (String(d) === 'pong') return;
    const m = JSON.parse(d);
    c.messages.push(m);
    if (m.type === 'joined') c.session = m;
    if (m.type === 'state') {
      c.state = m.state;
      c.onState?.(m.state);
    }
    check();
  });
  ws.on('close', (code) => {
    c.closed = code;
    check();
  });
  c.send = (type, data = {}) => ws.send(JSON.stringify({ type, ...data }));
  c.until = (fn) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`sin respuesta: ${fn} ${JSON.stringify([c.closed, c.messages.at(-1)])}`)), 5000);
      const waiter = () => {
        const v = fn(c);
        if (v) {
          clearTimeout(timer);
          resolve(v);
        }
        return v;
      };
      if (!waiter()) c.waiters.push(waiter);
    });
  c.error = async () => {
    const m = await c.until(() => c.messages.find((x) => x.type === 'error'));
    c.messages = c.messages.filter((x) => x !== m);
    return m.message;
  };
  return new Promise((resolve, reject) => {
    ws.on('open', () => resolve(c));
    ws.on('error', reject);
  });
}

async function table(count) {
  const host = await client();
  host.send('create', { name: 'Ana' });
  await host.until(() => host.state);
  const all = [host];
  for (let i = 1; i < count; i++) {
    const c = await client(host.state.code);
    c.send('join', { name: `J${i}` });
    await c.until(() => c.state);
    all.push(c);
  }
  await host.until(() => host.state.players.length === count);
  return all;
}

/** Jugada sencilla con lo que ve ese jugador: lo que hace el móvil al tocar una carta. */
function takeTurn(c, s) {
  const order = ['organo', 'medicina', 'virus'];
  const card = s.hand
    .filter((x) => s.moves[x].length)
    .sort((a, b) => (order.indexOf(a.split('.')[0]) + 9) % 9 - (order.indexOf(b.split('.')[0]) + 9) % 9)[0];
  if (card) c.send('play', { card, move: s.moves[card][0] });
  else c.send('discard', { cards: s.hand });
}
const autoplay = (c) => {
  const go = (s) => s.phase === 'playing' && s.turn === s.you && takeTurn(c, s);
  c.onState = go;
  if (c.state) go(c.state);
};
const closeAll = (all) => all.forEach((c) => c.ws.close());

test('seis personas entran con el código y juegan hasta el final', async () => {
  const all = await table(6);
  const extra = await client(all[0].state.code);
  extra.send('join', { name: 'Tarde' });
  assert.match(await extra.error(), /completa/);
  all[0].send('start');
  all.forEach(autoplay);
  await Promise.all(all.map((c) => c.until(() => c.state.phase === 'gameEnd')));
  const winner = all[0].state.winner;
  const healthy = Object.values(all[0].state.bodies[winner]).filter((o) => o.status !== 'infectado');
  assert.ok(healthy.length >= 4);
  assert.equal(all[0].state.players[winner].wins, 1);
  all[0].send('again');
  await all[5].until(() => all[5].state.gameNumber === 2);
  closeAll(all);
});

test('nadie recibe las cartas de los demás', async () => {
  const all = await table(3);
  all[0].send('start');
  await Promise.all(all.map((c) => c.until(() => c.state.phase === 'playing')));
  const hands = all.map((c) => c.state.hand);
  all.forEach((c, i) => {
    const text = JSON.stringify({ ...c.state, hand: null });
    hands.forEach((hand, j) => i !== j && hand.forEach((card) => assert.ok(!text.includes(card))));
  });
  closeAll(all);
});

test('se rechazan las jugadas fuera de turno, falsas o con datos raros', async () => {
  const all = await table(2);
  all[1].send('start');
  assert.match(await all[1].error(), /quien lleva la sala/);
  all[0].send('start');
  await Promise.all(all.map((c) => c.until(() => c.state.phase === 'playing')));
  const mine = all.find((c) => c.state.turn === c.state.you);
  const other = all.find((c) => c !== mine);
  other.send('discard', { cards: other.state.hand });
  assert.match(await other.error(), /No es tu turno/);
  mine.send('play', { card: other.state.hand[0], move: '' });
  assert.match(await mine.error(), /no está en tu mano/);
  mine.send('play', { card: mine.state.hand[0], move: '__proto__.constructor>9.x' });
  assert.match(await mine.error(), /no se puede jugar ahí/);
  mine.send('discard', { cards: 'todas' });
  assert.match(await mine.error(), /Elige cartas/);
  closeAll(all);
});

test('un código que no existe avisa y no crea nada', async () => {
  const c = await client('CCCCC');
  c.send('join', { name: 'Eva' });
  assert.match(await c.error(), /No hay ninguna partida/);
  await c.until(() => c.closed === 4010);
});

test('quien pierde la conexión vuelve con sus cartas, aunque el servidor se reinicie', async () => {
  const all = await table(2);
  all[0].send('start');
  await Promise.all(all.map((c) => c.until(() => c.state.phase === 'playing')));
  const { hand } = all[0].state;
  const { code, token } = all[0].session;
  await halt();
  await boot();
  const back = await client(code);
  back.send('resume', { token });
  await back.until(() => back.state);
  assert.deepEqual(back.state.hand, hand);
  back.ws.close();
});

test('si alguien se va, el servidor termina la partida por él', async () => {
  const all = await table(2);
  all[0].send('start');
  await all[1].until(() => all[1].state.phase === 'playing');
  all[0].send('leave');
  await all[0].until(() => all[0].closed === 4000);
  autoplay(all[1]);
  await all[1].until(() => all[1].state.phase === 'gameEnd');
  assert.equal(all[1].state.host, all[1].state.you);
  closeAll(all);
});
