import { cardArt, cardFace, cardHelp, cardName, FAMILIES, germArt, sneezeArt, organArt, parse } from './cards.js';
import { Net } from './net.js';
import { Practice } from './practice.js';
import * as sound from './sound.js';

const $ = (id) => document.getElementById(id);
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const SLOTS = ['corazon', 'cerebro', 'estomago', 'hueso'];
const STATES = { libre: 'libre', infectado: 'infectado', vacunado: 'vacunado', inmune: 'inmunizado' };

let state = null;
let shown = null; // último estado pintado
let waiting = false; // jugada enviada, a la espera del servidor
let picked = []; // cartas elegidas de la mano
let first = null; // primer órgano tocado en un trasplante o un contagio
let practice = null; // partida de práctica en marcha
let hops = []; // saltos ya elegidos en un contagio

// ---- Avisos y pantallas ----

let toastTimer;
function toast(text) {
  if (!text) return;
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('toast').hidden = true), 2600);
}

function show(screen) {
  for (const id of ['home', 'lobby', 'game']) $(id).hidden = id !== screen;
}

const net = new Net({
  state: (next) => {
    state = next;
    render(next);
  },
  error: (text) => {
    toast(text);
    waiting = false;
    setBusy(false);
    if (state) render(state);
  },
  offline: (off) => {
    $('offline').hidden = !off;
    if (off) waiting = false;
    if (state?.hand) paintChoice();
  },
  ended: (reason) => {
    state = shown = first = null;
    hops = [];
    picked = [];
    waiting = false;
    for (const d of document.querySelectorAll('dialog[open]')) d.close();
    $('offline').hidden = true;
    keepAwake(false);
    openHome();
    toast(reason);
  },
});

// ---- Inicio ----

const nameInput = $('name');
nameInput.value = localStorage.getItem('achis.nombre') ?? '';
const codeInput = $('code');
const cleanCode = (raw) => raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
const invited = cleanCode(new URLSearchParams(location.search).get('sala') ?? '');

function setBusy(busy) {
  $('create').disabled = $('join').disabled = busy;
}

codeInput.addEventListener('input', () => (codeInput.value = cleanCode(codeInput.value)));

function openHome() {
  setBusy(false);
  show('home');
  const { previous } = net;
  $('resume').hidden = !previous;
  if (previous) $('resume').textContent = 'Volver a la partida que dejaste';
}

function takeName() {
  const name = nameInput.value.trim();
  if (!name) {
    toast('Escribe tu nombre');
    nameInput.focus();
    return null;
  }
  try {
    localStorage.setItem('achis.nombre', name);
  } catch { /* navegación privada */ }
  return name;
}

function joinGame() {
  if (codeInput.value.length < 5) {
    toast('El código tiene cinco letras');
    return codeInput.focus();
  }
  const name = takeName();
  if (!name) return;
  setBusy(true);
  net.join(codeInput.value, name);
}
$('create-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const name = takeName();
  if (!name) return;
  setBusy(true);
  net.create(name);
});
// Quien llega con enlace y pulsa Intro en el nombre quiere unirse, no crear otra.
nameInput.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || codeInput.value.length < 5) return;
  e.preventDefault();
  joinGame();
});
$('join-form').addEventListener('submit', (e) => {
  e.preventDefault();
  joinGame();
});
$('resume').addEventListener('click', () => net.resume(net.previous));

$('poster').innerHTML = `<div class="p-face">${sneezeArt()}</div>${['corazon', 'cerebro', 'estomago', 'hueso', 'todo'].map((f, i) => `<div class="p-germ g${i}">${germArt(f)}</div>`).join('')}`;

// ---- Práctica ----

/** Las jugadas van al servidor o, en la práctica, al guion. */
const send = (type, data) => (practice ?? net).send(type, data);

function startPractice() {
  practice?.stop();
  shown = null;
  // El guion pinta su primer estado al crearse.
  practice = new Practice(nameInput.value.trim() || 'Tú', (next) => {
    state = next;
    render(next);
  });
}
function endPractice() {
  practice.stop();
  practice = state = shown = first = null;
  picked = [];
  hops = [];
  waiting = false;
  $('result').hidden = true;
  clearTimeout(revealTimer);
  keepAwake(false);
  openHome();
}
$('practice').addEventListener('click', startPractice);

// ---- Sala ----

function renderLobby(s) {
  show('lobby');
  $('result').hidden = true;
  const host = s.you === s.host;
  $('big-code').textContent = s.code;
  $('big-code').setAttribute('aria-label', [...s.code].join(' '));
  $('seats-title').textContent = `${plural(s.players.length, 'persona', 'personas')} de ${s.max}`;
  $('seat-list').replaceChildren(
    ...s.players.map((p, i) => {
      const li = el('li', p.online ? '' : 'away');
      li.append(el('span', 'seat-name', p.name));
      const notes = [];
      if (!p.online) notes.push('sin conexión');
      else if (i === s.you) notes.push('tú');
      else if (i === s.host) notes.push('lleva la sala');
      if (p.wins) notes.push(plural(p.wins, 'victoria', 'victorias'));
      li.append(el('span', 'seat-note', notes.join(', ')));
      if (host && i !== s.you) {
        const kick = el('button', 'link', 'Quitar');
        kick.type = 'button';
        kick.setAttribute('aria-label', `Quitar a ${p.name}`);
        kick.addEventListener('click', () => net.send('kick', { id: p.id }));
        li.append(kick);
      }
      return li;
    }),
  );
  $('start').hidden = !host;
  $('start').disabled = s.players.length < 2;
  $('start-hint').textContent = !host
    ? `${s.players[s.host].name} empieza la partida.`
    : s.players.length < 2 ? 'Hace falta al menos otra persona.' : '';
}

$('share').addEventListener('click', async () => {
  const url = `${location.origin}/?sala=${state.code}`;
  try {
    if (navigator.share) await navigator.share({ title: '¡Achís!', text: `Únete a mi sala de ¡Achís!. Código: ${state.code}`, url });
    else {
      await navigator.clipboard.writeText(url);
      toast('Enlace copiado');
    }
  } catch (error) {
    if (error.name !== 'AbortError') toast(`Pásales el código: ${state.code}`);
  }
});
$('start').addEventListener('click', () => net.send('start'));

// ---- Cuerpos ----

/** Actualiza un cuerpo sin rehacerlo, para que cada órgano cambie en su sitio. */
function renderBody(box, body, seat) {
  const slots = body.todo ? [...SLOTS, 'todo'] : SLOTS;
  box.style.setProperty('--slots', slots.length);
  const signature = slots.join() + seat;
  if (box.dataset.signature !== signature) {
    box.dataset.signature = signature;
    box.replaceChildren(
      ...slots.map((slot) => {
        const node = el('button', 'spot');
        node.type = 'button';
        node.dataset.at = `${seat}.${slot}`;
        node.addEventListener('click', () => tapSpot(node.dataset.at));
        return node;
      }),
    );
  }
  for (const node of box.children) {
    const slot = node.dataset.at.split('.')[1];
    const organ = body[slot];
    const key = organ ? `${organ.status} ${organ.on.join()}` : 'vacío';
    if (node.dataset.key === key) continue;
    node.dataset.key = key;
    node.dataset.status = organ?.status ?? 'vacío';
    node.innerHTML = organ ? `${organArt(slot, organ.status, organ.on)}<span class="state">${organ.status === 'libre' ? '' : STATES[organ.status]}</span>` : '';
    node.setAttribute('aria-label', organ ? `${FAMILIES[slot].one}, ${STATES[organ.status]}` : `Falta ${FAMILIES[slot].the}`);
  }
}

function renderRivals(s) {
  const list = $('rivals');
  const count = s.players.length - 1;
  list.dataset.count = count;
  const signature = `${s.gameNumber}.${s.players.length}.${s.you}`;
  if (list.dataset.signature !== signature) {
    list.dataset.signature = signature;
    list.replaceChildren(
      ...Array.from({ length: count }, (_, i) => {
        const li = el('li', 'rival');
        const seat = (s.you + 1 + i) % s.players.length;
        li.dataset.seat = seat;
        // Con el error médico se elige a la persona entera.
        const who = el('button', 'rival-who');
        who.type = 'button';
        who.append(el('b'), el('span'));
        li.addEventListener('click', () => tapRival(seat));
        li.append(who, el('div', 'body'));
        return li;
      }),
    );
  }
  for (const li of list.children) {
    const seat = Number(li.dataset.seat);
    const p = s.players[seat];
    li.classList.toggle('turn', s.turn === seat);
    li.classList.toggle('away', !p.online);
    li.querySelector('b').textContent = p.name;
    li.querySelector('.rival-who span').textContent = p.left ? 'se ha ido' : !p.online ? 'sin conexión' : s.turn === seat ? 'está jugando' : '';
    renderBody(li.querySelector('.body'), s.bodies[seat], seat);
  }
}

// ---- Mano y elección ----

const canAct = () => state?.phase === 'playing' && state.turn === state.you && !waiting && $('offline').hidden;
const movesOf = (card) => state?.moves?.[card] ?? [];
const needsTarget = (card) => !['organo', 'guante'].includes(parse(card).type);

function renderHand(s) {
  const known = new Set([...$('hand').children].map((c) => c.dataset.card));
  const signature = `${s.gameNumber}|${s.hand.join()}`;
  if ($('hand').dataset.signature === signature) return;
  $('hand').dataset.signature = signature;
  picked = picked.filter((c) => s.hand.includes(c));
  $('hand').replaceChildren(
    ...s.hand.map((card) => {
      const node = el('button', 'card');
      node.type = 'button';
      node.dataset.card = card;
      node.innerHTML = cardFace(card);
      node.setAttribute('aria-label', `${cardName(card)}. ${cardHelp(card)}`);
      if (!known.has(card)) node.classList.add('arrive');
      node.addEventListener('click', () => tapCard(card));
      return node;
    }),
  );
}

function tapCard(card) {
  first = null;
  hops = [];
  picked = picked.includes(card) ? picked.filter((c) => c !== card) : [...picked, card];
  sound.flick();
  paintChoice();
}

const chosen = () => (canAct() && picked.length === 1 ? picked[0] : null);
/** Saltos que aún se pueden añadir a un contagio, o las parejas de un trasplante. */
function pairs(card) {
  const used = new Set(hops.flatMap((hop) => hop.split('>')));
  return movesOf(card).map((move) => move.split('>')).filter((pair) => !pair.some((end) => used.has(end)));
}

/** Lo que se puede tocar ahora mismo: "asiento.órgano", o solo "asiento" para un cuerpo entero. */
function targets() {
  const card = chosen();
  if (!card || !needsTarget(card)) return new Set();
  const { type } = parse(card);
  if (type === 'contagio') return new Set(pairs(card).flatMap(([from, to]) => (first === from ? [from, to] : [from])));
  if (type === 'trasplante') {
    return new Set(first ? [first, ...pairs(card).filter((p) => p.includes(first)).flat()] : pairs(card).flat());
  }
  return new Set(movesOf(card));
}

function promptText() {
  const s = state;
  if (s.phase !== 'playing') return '';
  if (s.practice && canAct() && !picked.length) return s.practice.card ? 'Sigue la indicación de arriba.' : 'Te toca.';
  if (picked.length > 1) return `Vas a cambiar ${picked.length} cartas.`;
  if (picked.length === 1) {
    const [card] = picked;
    const help = cardHelp(card);
    if (!canAct()) return `${cardName(card)}: ${help}`;
    if (s.practice?.discard?.includes(card)) return 'Pulsa Descartar para cambiarla por otra.';
    if (!movesOf(card).length) return `${help} ${s.practice?.card ? 'La usarás más tarde.' : 'Ahora no puedes jugarla.'}`;
    const { type } = parse(card);
    if (type === 'contagio') return first ? 'Toca el órgano al que pasa el virus.' : hops.length ? 'Toca otro órgano tuyo infectado o pulsa Jugar.' : 'Toca un órgano tuyo infectado.';
    if (type === 'trasplante') return first ? 'Toca el órgano por el que se cambia.' : `${help} Toca el primero.`;
    if (type === 'error') return `${help} Toca a quién.`;
    return help;
  }
  if (s.turn === s.you) return 'Te toca. Elige una carta para jugarla, o varias para descartarlas.';
  return `Turno de ${s.players[s.turn].name}.`;
}

function paintChoice() {
  const able = canAct();
  for (const node of $('hand').children) {
    const on = picked.includes(node.dataset.card);
    node.classList.toggle('picked', on);
    node.setAttribute('aria-pressed', String(on));
    const wanted = state.practice?.card;
    node.classList.toggle('hint', node.dataset.card === wanted && !on);
    node.classList.toggle('stuck', able && (wanted ? wanted !== node.dataset.card : !movesOf(node.dataset.card).length));
  }
  const live = targets();
  const given = new Set([first, ...hops.flatMap((hop) => hop.split('>'))]);
  for (const node of document.querySelectorAll('.game .spot')) {
    node.classList.toggle('target', live.has(node.dataset.at));
    node.classList.toggle('given', given.has(node.dataset.at));
    node.disabled = !live.has(node.dataset.at);
  }
  for (const li of $('rivals').children) {
    const whole = live.has(li.dataset.seat);
    li.classList.toggle('target', whole);
    li.querySelector('.rival-who').disabled = !whole;
  }
  $('prompt').textContent = promptText();
  $('mine').classList.toggle('your-turn', state.turn === state.you);
  const allowed = state.practice?.discard; // en la práctica guiada, solo la carta que toca
  $('discard').disabled = !able || !picked.length || Boolean(allowed && String(allowed) !== String(picked));
  $('discard').textContent = picked.length > 1 ? `Descartar ${picked.length}` : 'Descartar';
  const card = chosen();
  $('play').disabled = !card || !movesOf(card).length || (needsTarget(card) && !hops.length);
}

function tapRival(seat) {
  if (targets().has(String(seat))) playCard(chosen(), String(seat));
}

function tapSpot(place) {
  const card = chosen();
  if (!card || !targets().has(place)) return;
  const { type } = parse(card);
  if (type !== 'contagio' && type !== 'trasplante') return playCard(card, place);
  if (first === place) first = null;
  else if (!first || (type === 'contagio' && Number(place.split('.')[0]) === state.you)) first = place;
  else {
    const pair = pairs(card).find((p) => p.includes(first) && p.includes(place)).join('>');
    first = null;
    if (type === 'trasplante') return playCard(card, pair);
    hops.push(pair);
    if (!pairs(card).length) return playCard(card, hops.join()); // no queda nada más que pasar
  }
  paintChoice();
}

function playCard(card, move) {
  waiting = send('play', { card, move }) && !practice;
  paintChoice();
}
$('play').addEventListener('click', () => playCard(picked[0], hops.join()));
$('discard').addEventListener('click', () => {
  waiting = send('discard', { cards: picked }) && !practice;
  paintChoice();
});

// ---- Qué acaba de pasar ----

const VERBS = {
  infecta: ['infectas', 'infecta'], anula: ['anulas la medicina de', 'anula la medicina de'], extirpa: ['extirpas', 'extirpa'],
  cura: ['curas', 'cura'], vacuna: ['vacunas', 'vacuna'], inmuniza: ['inmunizas', 'inmuniza'], ladron: ['robas', 'roba'],
};

function newsText(s) {
  const { last } = s;
  const name = (seat) => (seat === s.you ? 'ti' : s.players[seat].name);
  if (!last || last.type === 'deal') return s.turn === null ? '' : s.turn === s.you ? 'Empiezas tú.' : `Empieza ${s.players[s.turn].name}.`;
  const me = last.from === s.you;
  const who = me ? 'Tú' : s.players[last.from].name;
  const say = (mine, theirs) => `${who} ${me ? mine : theirs}`;
  if (last.type === 'discard') return `${say('descartas', 'descarta')} ${plural(last.count, 'carta', 'cartas')}.`;
  const { type, family } = parse(last.card);
  const organ = (place) => {
    const [seat, slot] = place.split('.');
    const owner = Number(seat);
    const { the } = FAMILIES[slot];
    if (owner === s.you) return the.replace('el ', 'tu ');
    return owner === last.from ? the.replace('el ', 'su ') : `${the} de ${name(owner)}`;
  };
  switch (type) {
    case 'organo': return `${say('pones', 'pone')} ${FAMILIES[family].the}.`;
    case 'contagio': return `${say('contagias', 'contagia')} ${last.move.split(',').map((hop) => organ(hop.split('>')[1])).join(' y ')}.`;
    case 'trasplante': return `${say('haces', 'hace')} un trasplante: ${last.move.split('>').map(organ).join(' por ')}.`;
    case 'guante': return `${say('usas', 'usa')} el guante de látex. El resto pierde la mano y el turno.`;
    case 'error': return `Error médico: ${me ? `cambias tu cuerpo por el de ${name(Number(last.move))}` : `${who} cambia su cuerpo ${Number(last.move) === s.you ? 'por el tuyo' : `por el de ${name(Number(last.move))}`}`}.`;
    default: return `${say(...VERBS[last.effect ?? type])} ${organ(last.move)}.`.replace(' de el ', ' del ');
  }
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const spot = (place) => document.querySelector(`.game .spot[data-at="${place}"]`);
const place = (s, seat) => (Number(seat) === s.you ? $('hand') : document.querySelector(`.rival[data-seat="${seat}"]`));

/** Órganos que ha tocado la última jugada. */
function touched({ from, card, move }) {
  const { type, family } = parse(card);
  if (type === 'organo') return [`${from}.${family}`];
  if (type === 'ladron') return [`${from}.${move.split('.')[1]}`];
  if (type === 'contagio') return move.split(',').map((hop) => hop.split('>')[1]);
  if (type === 'trasplante') {
    const [a, b] = move.split('>').map((end) => end.split('.'));
    return [`${a[0]}.${b[1]}`, `${b[0]}.${a[1]}`];
  }
  return type === 'virus' || type === 'medicina' ? [move] : [];
}

/** La carta jugada vuela de quien la juega a su destino. */
function fly(s, { from, card }, goalNode) {
  const start = place(s, from)?.getBoundingClientRect();
  const goal = goalNode?.getBoundingClientRect();
  if (!start || !goal || calm.matches) return;
  const node = el('div', 'card flying');
  node.innerHTML = cardFace(card);
  document.body.append(node);
  const centre = (r) => `translate(${r.left + r.width / 2}px, ${r.top + r.height / 2}px) translate(-50%, -50%)`;
  node.animate([
    { transform: `${centre(start)} scale(.5)`, opacity: 0 },
    { transform: `${centre(start)} scale(1) rotate(-6deg)`, opacity: 1, offset: 0.25 },
    { transform: `${centre(goal)} scale(.9) rotate(3deg)`, opacity: 1, offset: 0.75 },
    { transform: `${centre(goal)} scale(.4)`, opacity: 0 },
  ], { duration: 950, easing: 'ease-in-out' }).finished.finally(() => node.remove());
}

function react(s) {
  const { last } = s;
  if (last.type !== 'play') return last.type === 'discard' && sound.flick();
  const { type } = parse(last.card);
  const nodes = touched(last).map(spot).filter(Boolean);
  const bad = type === 'virus' || type === 'contagio';
  fly(s, last, nodes[0] ?? (type === 'error' ? place(s, last.move) : $('news')));
  for (const node of nodes) {
    node.classList.remove('hurt', 'glad');
    node.getBoundingClientRect();
    node.classList.add(bad ? 'hurt' : 'glad');
  }
  if (bad) sound.sneeze();
  else if (type === 'organo') sound.organ();
  else if (type === 'medicina') sound.heal();
  else sound.trick();
  if (bad && touched(last).some((t) => Number(t.split('.')[0]) === s.you)) navigator.vibrate?.([40, 40, 80]);
}

function renderGame(s) {
  show('game');
  const sameGame = shown?.gameNumber === s.gameNumber && shown.phase !== 'lobby';
  const fresh = sameGame && s.last?.seq !== shown.last?.seq;
  if (!sameGame) picked = [];
  if (s.turn !== s.you || fresh) {
    first = null;
    hops = [];
  }
  if (fresh && s.last.from === s.you) picked = [];
  $('deck').textContent = `${s.deck} en el mazo`;
  renderRivals(s);
  renderBody($('own'), s.bodies[s.you], s.you);
  renderHand(s);
  $('game').classList.toggle('practising', Boolean(s.practice));
  $('coach').hidden = !s.practice;
  $('coach').textContent = s.practice?.say ?? '';
  $('news').textContent = newsText(s);
  paintChoice();
  if (fresh) react(s);
  if (s.turn === s.you && (shown?.turn !== s.you || !sameGame)) {
    navigator.vibrate?.(25);
    setTimeout(sound.turn, fresh ? 700 : 0);
  }
  renderResult(s);
}

// ---- Final ----

let revealTimer;
function renderResult(s) {
  const panel = $('result');
  clearTimeout(revealTimer);
  if (s.phase !== 'gameEnd') {
    panel.hidden = true;
    return;
  }
  const mine = s.winner === s.you;
  const host = s.you === s.host;
  $('result-body').innerHTML = Object.entries(s.bodies[s.winner]).filter(([, o]) => o.status !== 'infectado')
    .map(([slot, o]) => organArt(slot, o.status === 'libre' ? 'vacunado' : o.status, o.on)).join('');
  $('result-title').textContent = mine ? '¡Cuerpo sano! Has ganado' : `Gana ${s.players[s.winner].name}`;
  $('result-list').replaceChildren(
    ...[...s.players].sort((a, b) => b.wins - a.wins).map((p) => {
      const li = el('li');
      li.append(el('span', 'seat-name', p.name), el('span', 'seat-note', plural(p.wins, 'victoria', 'victorias')));
      return li;
    }),
  );
  $('result-list').hidden = Boolean(s.practice);
  $('again').textContent = s.practice ? 'Ir a jugar' : 'Jugar otra vez';
  $('to-lobby').textContent = s.practice ? 'Repetir la práctica' : 'Volver a la sala';
  $('again').hidden = $('to-lobby').hidden = !host;
  $('result-hint').textContent = s.practice
    ? 'Te quedan por ver Contagio, Trasplante, Guante de látex y Error médico. Al tocar una carta siempre se explica qué hace.'
    : host ? '' : `${s.players[s.host].name} puede empezar otra partida.`;
  if (!panel.hidden) return;
  // Se deja ver la última jugada antes de tapar la mesa.
  revealTimer = setTimeout(() => {
    panel.hidden = false;
    sound.finale();
    $('result-title').focus({ preventScroll: true });
  }, shown?.phase === 'playing' ? 1300 : 0);
}
$('again').addEventListener('click', () => (practice ? endPractice() : net.send('again')));
$('to-lobby').addEventListener('click', () => (practice ? startPractice() : net.send('lobby')));

// ---- Reglas, sonido y salida ----

$('rules-states').innerHTML = [
  ['libre', [], 'cuenta'], ['infectado', ['corazon'], 'no cuenta'], ['vacunado', ['corazon'], 'aguanta un virus'], ['inmune', ['corazon', 'corazon'], 'intocable'],
].map(([status, on, note]) => `<figure>${organArt('corazon', status, on)}<figcaption><b>${STATES[status]}</b> ${note}</figcaption></figure>`).join('');
$('rules-specials').replaceChildren(
  ...['contagio', 'ladron', 'trasplante', 'guante', 'error'].map((type) => {
    const li = el('li');
    const art = el('span', 'card-art');
    art.innerHTML = cardArt(`${type}..0`);
    const text = el('p');
    text.append(el('b', '', cardName(`${type}..0`)), el('br'), cardHelp(`${type}..0`));
    li.append(art, text);
    return li;
  }),
);
for (const b of document.querySelectorAll('[data-rules]')) b.addEventListener('click', () => $('rules').showModal());

const paintSound = () => {
  $('sound').textContent = sound.isOn() ? 'Silenciar' : 'Activar sonido';
};
$('sound').addEventListener('click', () => {
  sound.toggle();
  paintSound();
});
paintSound();

for (const button of document.querySelectorAll('[data-leave]')) {
  button.addEventListener('click', () => {
    if (practice) return endPractice();
    if (state?.phase !== 'playing') return net.leave();
    $('leave-dialog').returnValue = '';
    $('leave-dialog').showModal();
  });
}
$('leave-dialog').addEventListener('close', () => {
  if ($('leave-dialog').returnValue === 'leave') net.leave();
});

// ---- Pintar ----

let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && !document.hidden) {
      wakeLock = await navigator.wakeLock?.request('screen');
      wakeLock?.addEventListener('release', () => (wakeLock = null));
    } else if (!on) await wakeLock?.release();
  } catch { /* no disponible o batería baja */ }
}
document.addEventListener('visibilitychange', () => keepAwake(state?.phase === 'playing'));

function render(s) {
  setBusy(false);
  waiting = false;
  if (location.search && !practice) history.replaceState(null, '', '/');
  if (s.phase === 'lobby') renderLobby(s);
  else renderGame(s);
  keepAwake(s.phase === 'playing');
  shown = s;
}

codeInput.value = invited;
if (invited.length === 5) {
  $('code-label').textContent = 'Te han invitado a esta sala';
  $('create').classList.remove('primary');
  $('join').classList.add('primary');
}
if (net.session) net.connect();
else {
  openHome();
  if (invited.length === 5) (nameInput.value ? $('join') : nameInput).focus();
}
