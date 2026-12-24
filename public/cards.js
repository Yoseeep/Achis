// Dibujo y textos de las cartas. Todo es SVG: no hay imágenes que descargar.
export const FAMILIES = {
  corazon: { one: 'Corazón', the: 'el corazón', tone: 'rojo', toneF: 'roja', color: '#f0344b' },
  cerebro: { one: 'Cerebro', the: 'el cerebro', tone: 'azul', toneF: 'azul', color: '#4a72ff' },
  estomago: { one: 'Estómago', the: 'el estómago', tone: 'verde', toneF: 'verde', color: '#22a55b' },
  hueso: { one: 'Hueso', the: 'el hueso', tone: 'amarillo', toneF: 'amarilla', color: '#ffbe1a' },
  todo: { one: 'Órgano multicolor', the: 'el órgano multicolor', tone: 'multicolor', toneF: 'multicolor', color: '#ffffff' },
};
const COLORS = ['corazon', 'cerebro', 'estomago', 'hueso'].map((f) => FAMILIES[f].color);
const TREATMENTS = {
  contagio: ['Contagio', 'Pasa tus virus a órganos libres de los demás que sean del mismo color.'],
  ladron: ['Ladrón de órganos', 'Quédate con un órgano de otra persona que tú no tengas. Los inmunizados no se pueden robar.'],
  trasplante: ['Trasplante', 'Cambia un órgano por otro entre dos personas cualesquiera, salvo los inmunizados.'],
  guante: ['Guante de látex', 'Los demás tiran su mano y pierden un turno mientras roban otra.'],
  error: ['Error médico', 'Cambia todo tu cuerpo por el de otra persona, inmunizados incluidos.'],
};

const INK = '#0f3438';
const PAPER = '#ffffff';
const SKIN = '#ff9d8f';

export function parse(card) {
  const [type, family] = card.split('.');
  return { type, family };
}

export function cardName(card) {
  const { type, family } = parse(card);
  if (type === 'organo') return FAMILIES[family].one;
  if (type === 'virus') return `Virus ${FAMILIES[family].tone}`;
  if (type === 'medicina') return `Medicina ${FAMILIES[family].toneF}`;
  return TREATMENTS[type][0];
}

export function cardHelp(card) {
  const { type, family } = parse(card);
  const color = FAMILIES[family]?.tone;
  if (type === 'organo') return family === 'todo' ? 'Cuenta como un órgano más. Le afecta cualquier color.' : 'Ponlo en tu cuerpo si aún no lo tienes.';
  if (type === 'virus') return `Infecta un órgano ${color === 'multicolor' ? 'de cualquier color' : color}, anula su medicina o, si ya está infectado, extírpalo.`;
  if (type === 'medicina') return `Cura un órgano ${color === 'multicolor' ? 'de cualquier color' : color}, vacúnalo o, si ya está vacunado, inmunízalo.`;
  return TREATMENTS[type][1];
}

const line = (width) => `stroke="${INK}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"`;
const S = line(3.4);
const svg = (inside) => `<svg viewBox="-4 -4 108 108" aria-hidden="true">${inside}</svg>`;
/** Círculo de cuatro colores, para los comodines. */
const pie = (x, y, r) =>
  [[-1, -1, 1], [1, -1, 0], [1, 1, 1], [-1, 1, 0]].map(([sx, sy, sweep], i) =>
    `<path d="M${x} ${y}V${y + sy * r}A${r} ${r} 0 0 ${1 - sweep} ${x + sx * r} ${y}z" fill="${COLORS[i]}"/>`).join('');

// ---- Órganos: la cara cambia con su estado ----

const MOODS = { infectado: 0, libre: 1, vacunado: 2, inmune: 3 };
function face(x, y, k, status, color = INK) {
  const mood = MOODS[status];
  const eye = (cx) => [
    `<path d="M${cx - 4.5} -4.500l9 8m0-8l-9 8" stroke="${color}" stroke-width="3.4"/>`,
    `<circle cx="${cx}" cy="0" r="4.2" fill="${color}"/>`,
    `<circle cx="${cx}" cy="0" r="4.2" fill="${color}"/>`,
    `<path d="M${cx - 6} 2q6-10 12 0" stroke="${color}" stroke-width="3.6" fill="none"/>`,
  ][mood];
  const mouth = [
    `<path d="M-9 17q9-11 18 0" stroke="${color}" stroke-width="3.4" fill="none"/>`,
    `<path d="M-6 12h12" stroke="${color}" stroke-width="3.4"/>`,
    `<path d="M-9 10q9 10 18 0" stroke="${color}" stroke-width="3.4" fill="none"/>`,
    `<path d="M-10 9h20q-2 13-10 13t-10-13z" fill="${color}"/>`,
  ][mood];
  return `<g transform="translate(${x} ${y}) scale(${k})" stroke-linecap="round" stroke-linejoin="round">${eye(-11)}${eye(11)}${mouth}</g>`;
}

const ORGANS = {
  corazon: (s) => `<path d="M36 18V3h10v14M54 18c0-10 6-14 16-14v9c-5 0-7 2-7 7" fill="${SKIN}" ${S}/>
    <path d="M50 95C22 76 7 58 7 40c0-15 11-24 23-24 9 0 16 5 20 12 4-7 11-12 20-12 12 0 23 9 23 24 0 18-15 36-43 55z" fill="${COLORS[0]}" ${S}/>${face(50, 48, 1.1, s, PAPER)}`,
  cerebro: (s) => `<path d="M58 78l5 19h12l-3-24z" fill="${SKIN}" ${S}/>
    <path d="M22 76C8 76 0 64 7 53 0 41 8 28 20 28 23 14 39 8 49 15 60 5 78 11 80 25c13 1 20 15 13 26 7 11 0 26-14 26-8 8-22 8-29 1-8 6-21 5-28-2z" fill="${COLORS[1]}" ${S}/>
    <path d="M49 15v13M20 28c6 0 10 4 10 9M80 25c-7 0-11 4-11 10M7 53c5-3 10-2 12 1M93 51c-5-2-10 0-12 3" fill="none" ${S}/>${face(50, 52, 1.1, s, PAPER)}`,
  estomago: (s) => `<path d="M30 2v18c0 12-20 20-22 44-2 20 14 33 36 33 30 0 50-18 50-44 0-20-14-32-28-28-10 3-20 4-20-8V2z" fill="${COLORS[2]}" ${S}/>
    <path d="M12 74c10 8 24 6 34 2s26-6 42-4" fill="none" stroke="${PAPER}" stroke-width="3" stroke-dasharray="1 8" stroke-linecap="round"/>${face(50, 52, 1.05, s, PAPER)}`,
  hueso: (s) => `<g transform="rotate(38 50 50)"><g fill="${COLORS[3]}" ${S}><circle cx="34" cy="12" r="15"/><circle cx="66" cy="12" r="15"/><circle cx="34" cy="88" r="15"/><circle cx="66" cy="88" r="15"/><path d="M29 14h42v72H29z"/></g>
    <g fill="${COLORS[3]}"><circle cx="34" cy="12" r="13.3"/><circle cx="66" cy="12" r="13.3"/><circle cx="34" cy="88" r="13.3"/><circle cx="66" cy="88" r="13.3"/><path d="M30.7 12h38.600v76H30.700z"/></g></g>${face(50, 46, 1, s)}`,
  todo: (s) => `${pie(50, 50, 44)}<circle cx="50" cy="50" r="44" fill="none" ${S}/><path d="M50 6v88M6 50h88" stroke="${INK}" stroke-width="3"/>
    <path d="M44 14h12M44 24h12M44 78h12M44 88h12M14 44v12M24 44v12M76 44v12M86 44v12" ${line(2.6)}/><circle cx="50" cy="52" r="26" fill="${PAPER}" ${S}/>${face(50, 48, 1.05, s)}`,
};

// ---- Virus: un solo ojo y muy mala idea ----

function germ(family) {
  const spikes = Array.from({ length: 9 }, (_, i) => {
    const a = (i * 40 - 90) * (Math.PI / 180);
    const p = (r) => `${(50 + Math.cos(a) * r).toFixed(1)} ${(50 + Math.sin(a) * r).toFixed(1)}`;
    const [x, y] = p(45).split(' ');
    return `<path d="M${p(28)}L${p(43)}" stroke="${INK}" stroke-width="7"/><circle cx="${x}" cy="${y}" r="6.5" fill="${family === 'todo' ? COLORS[i % 4] : FAMILIES[family].color}" ${S}/>`;
  }).join('');
  const body = family === 'todo' ? `${pie(50, 50, 32)}<circle cx="50" cy="50" r="32" fill="none" ${S}/>` : `<circle cx="50" cy="50" r="32" fill="${FAMILIES[family].color}" ${S}/>`;
  return `${spikes}${body}<circle cx="50" cy="43" r="14" fill="${PAPER}" ${S}/><circle cx="47" cy="46" r="6" fill="${INK}"/><path d="M34 29l30 7" ${line(6)}/>
    <path d="M33 62h34c-2 11-9 16-17 16s-15-5-17-16z" fill="${INK}"/><path d="M38 62l4 7 4-7zM54 62l4 7 4-7z" fill="${PAPER}"/>`;
}
export const germArt = (family) => svg(germ(family));

const plaster = (family, x, y, turn) => {
  const stripes = family === 'todo'
    ? COLORS.map((c, i) => `<path d="M${-22 + i * 11} -8h11v16h-11z" fill="${c}"/>`).join('') : '';
  return `<g transform="translate(${x} ${y}) rotate(${turn})">${stripes}<rect x="-24" y="-9" width="48" height="18" rx="9" fill="${family === 'todo' ? 'none' : FAMILIES[family].color}" ${S}/><path d="M-8 -9h16v18h-16z" fill="${PAPER}" ${S}/><path d="M0 -4v8M-4 0h8" ${line(2.6)}/></g>`;
};

/** Un órgano con lo que lleve encima: on son los colores de esas cartas. */
export function organArt(family, status = 'libre', on = []) {
  const extra = {
    libre: '',
    infectado: `<g transform="translate(52 50) scale(.54)">${germ(on[0] ?? 'todo')}</g>`,
    vacunado: plaster(on[0] ?? 'todo', 74, 84, -18),
    inmune: plaster(on[0] ?? 'todo', 24, 86, 18) + plaster(on[1] ?? 'todo', 76, 86, -18),
  }[status];
  return svg(ORGANS[family](status) + extra);
}

// ---- Medicinas y tratamientos ----

const bottle = (family) => svg(`<path d="M34 4h32v14H34z" fill="${INK}" ${S}/><path d="M39 18h22v10c14 4 19 11 19 22v38c0 6-3 9-9 9H29c-6 0-9-3-9-9V50c0-11 5-18 19-22z" fill="${PAPER}" ${S}/>
  ${family === 'todo' ? COLORS.map((c, i) => `<path d="M${22 + i * 14} 50h14v32h-14z" fill="${c}"/>`).join('') : `<path d="M20 50h60v32H20z" fill="${FAMILIES[family].color}"/>`}
  <path d="M20 50h60v32H20z" fill="none" ${S}/><path d="M43 54h14v5h5v14h-5v5H43v-5h-5V59h5z" fill="${PAPER}" ${line(2.6)}/>`);

/** Una cara en pleno estornudo. */
function sneezer() {
  return `<path d="M50 8c25 0 41 17 41 42S75 95 50 95 9 75 9 50 25 8 50 8z" fill="${SKIN}" ${S}/>
    <path d="M10 44C6 18 26 2 52 4c24 1 40 16 38 38-8-2-14-8-17-15-9 8-23 11-36 9-5 6-15 9-27 8z" fill="${INK}" ${S}/>
    <path d="M23 45l14 6-14 6M77 45l-14 6 14 6" fill="none" ${line(4)}/>
    <path d="M31 76c0-9 8-13 19-13s19 4 19 13-8 14-19 14-19-5-19-14z" fill="${INK}"/><path d="M38 82c5-5 19-5 24 0-3 4-7 5-12 5s-9-1-12-5z" fill="${COLORS[0]}"/>
    <ellipse cx="50" cy="58" rx="10" ry="8.5" fill="${COLORS[0]}" ${S}/>`;
}
export const sneezeArt = () => svg(sneezer());

const small = (inside, x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})">${inside}</g>`;
const FINGERS = 'M30 60V26M43 56V12M56 56V12M69 60V22M32 74L12 52';
const TREATMENT_ART = {
  contagio: `${small(sneezer(), 24, -6, 0.52)}${small(germ('corazon'), -4, 50, 0.4)}${small(germ('cerebro'), 32, 60, 0.4)}${small(germ('estomago'), 66, 48, 0.4)}<path d="M36 50l-8 10M52 52v8M67 48l6 6" ${S}/>`,
  ladron: `<path d="M20 44c0-24 12-36 30-36s30 12 30 36v18c0 20-12 34-30 34S20 82 20 62z" fill="${SKIN}" ${S}/><path d="M18 34C18 12 32 2 50 2s32 10 32 32z" fill="${INK}" ${S}/><path d="M14 30h72v12H14z" fill="${COLORS[0]}" ${S}/>
    <path d="M12 50h76v18c-10 6-24 4-38-2-14 6-28 8-38 2z" fill="${INK}"/><ellipse cx="34" cy="58" rx="8" ry="5" fill="${PAPER}"/><ellipse cx="66" cy="58" rx="8" ry="5" fill="${PAPER}"/><circle cx="37" cy="58" r="3" fill="${INK}"/><circle cx="69" cy="58" r="3" fill="${INK}"/><path d="M40 80q12 8 20-2" fill="none" ${S}/>`,
  trasplante: `${small(ORGANS.corazon('libre'), -2, 22, 0.5)}${small(ORGANS.estomago('libre'), 52, 28, 0.5)}<path d="M20 16C36 2 64 2 80 16m0 0V3m0 13H67M80 86c-16 14-44 14-60 0m0 0v13m0-13h13" fill="none" ${line(5)}/>`,
  guante: `<path d="${FINGERS}" stroke="${INK}" stroke-width="18" stroke-linecap="round" fill="none"/><path d="M22 52h56v26c0 8-6 12-12 12H36c-8 0-14-6-14-14z" fill="${INK}" ${S}/>
    <path d="${FINGERS}" stroke="#9fd6ff" stroke-width="11" stroke-linecap="round" fill="none"/><path d="M25 54h50v24c0 5-4 9-9 9H36c-6 0-11-5-11-11z" fill="#9fd6ff"/><path d="M27 86h46v12H27z" fill="#9fd6ff" ${S}/>`,
  error: `<path d="M14 12h72v86H14z" fill="${COLORS[1]}" ${S}/><path d="M22 20h56v70H22z" fill="${PAPER}" ${S}/><path d="M36 4h28v16H36z" fill="${INK}" ${S}/>
    <path d="M36 42c0-9 6-13 14-13s14 5 14 12c0 10-13 10-13 21" fill="none" stroke="${COLORS[0]}" stroke-width="8" stroke-linecap="round"/><circle cx="51" cy="76" r="5.5" fill="${COLORS[0]}"/>`,
};

export function cardArt(card) {
  const { type, family } = parse(card);
  if (type === 'organo') return organArt(family);
  if (type === 'virus') return germArt(family);
  if (type === 'medicina') return bottle(family);
  return svg(TREATMENT_ART[type]);
}

/** Cara de una carta. El fondo dice de qué tipo es; el dibujo, de qué color. */
export function cardFace(card) {
  const { type } = parse(card);
  const kind = ['organo', 'virus', 'medicina'].includes(type) ? type : 'tratamiento';
  return `<span class="face ${kind}"><span class="card-art">${cardArt(card)}</span><span class="card-name">${cardName(card)}</span></span>`;
}
