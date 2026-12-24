// Sonidos sintetizados al momento: no hay archivos de audio.
const KEY = 'achis.sonido';
const SCALE = [262, 294, 330, 349, 392, 440, 494]; // de do a si
let ctx = null;
let on = localStorage.getItem(KEY) !== 'no';

// Los navegadores solo dejan sonar después de un toque.
addEventListener('pointerdown', () => {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') ctx.resume();
  } catch { /* sin audio */ }
}, { capture: true });

export const isOn = () => on;
export function toggle() {
  on = !on;
  try {
    localStorage.setItem(KEY, on ? 'si' : 'no');
  } catch { /* navegación privada */ }
  return on;
}

function tone(freq, { type = 'triangle', at = 0, length = 0.35, to = freq, volume = 0.16 } = {}) {
  if (!on || !ctx) return;
  const start = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  osc.frequency.exponentialRampToValueAtTime(to, start + length);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(type === 'triangle' ? volume : volume / 3, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(start);
  osc.stop(start + length + 0.05);
}

const note = (i, at = 0) => tone(SCALE[i], { at });
/** Aire que sube y se rompe: un estornudo. */
export function sneeze() {
  if (!on || !ctx) return;
  tone(340, { type: 'sawtooth', to: 620, length: 0.2 });
  const length = 0.32;
  const buffer = ctx.createBuffer(1, ctx.sampleRate * length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const noise = ctx.createBufferSource();
  const gain = ctx.createGain();
  noise.buffer = buffer;
  gain.gain.value = 0.22;
  noise.connect(gain).connect(ctx.destination);
  noise.start(ctx.currentTime + 0.22);
}
/** Dos latidos. */
export const organ = () => [0, 0.17].forEach((at) => tone(150, { to: 60, at, length: 0.2, volume: 0.4 }));
export const heal = () => [0, 2, 4].forEach((n, i) => note(n, i * 0.08));
export const trick = () => [6, 3, 5].forEach((n, i) => note(n, i * 0.09));
export const flick = () => tone(300, { to: 500, length: 0.09 });
export const turn = () => [4, 6].forEach((n, i) => note(n, i * 0.1));
export const finale = () => [0, 2, 4, 6].forEach((n, i) => tone(SCALE[n], { at: i * 0.12, length: 1.2 - i * 0.12 }));
