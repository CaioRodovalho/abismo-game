/**
 * Áudio sintetizado com Web Audio (sem arquivos: o APK fica leve).
 * Efeitos e trilha passam por um compressor para não estourar no alto-falante do celular.
 */

let ctx: AudioContext | null = null;
let fxBus: GainNode;
let musicBus: GainNode;
let noiseBuf: AudioBuffer;
let soundOn = true;
let musicOn = true;
let scene: 'menu' | 'game' = 'menu';
let musicTimer = 0;
let step = 0;
let nextAt = 0;
let currentScene = '';

export function configureAudio(sound: boolean, music: boolean) {
  soundOn = sound;
  musicOn = music;
  levels();
}

export function setMusicScene(s: 'menu' | 'game') {
  scene = s;
  levels();
}

function ready(): boolean {
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return false;
      ctx = new AC({ latencyHint: 'interactive' });
      fxBus = ctx.createGain();
      musicBus = ctx.createGain();
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -12;
      limiter.ratio.value = 5;
      fxBus.connect(limiter);
      musicBus.connect(limiter);
      limiter.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.35, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      musicTimer = window.setInterval(musicClock, 80);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    levels();
    return true;
  } catch {
    return false;
  }
}

function levels() {
  if (!ctx) return;
  const t = ctx.currentTime;
  fxBus.gain.setTargetAtTime(soundOn ? 0.75 : 0, t, 0.025);
  musicBus.gain.setTargetAtTime(musicOn ? (scene === 'game' ? 0.26 : 0.36) : 0, t, 0.12);
}

let warmed = false;

/**
 * Liga o som no primeiro toque. No celular, o navegador só deixa o áudio tocar depois de um
 * toque "completo" (ao soltar o dedo), então isto é chamado em vários eventos e para de agir
 * quando o som já está rodando. Também toca um silêncio curtinho para "acordar" a saída de
 * áudio do aparelho (no Android ela demora a ligar, e o primeiro som saía atrasado).
 */
export function unlockAudio() {
  if (!ready() || !ctx) return;
  if (ctx.state !== 'running') {
    ctx
      .resume()
      .then(() => warm())
      .catch(() => {});
  } else warm();
}

export function audioRunning() {
  return !!ctx && ctx.state === 'running';
}

function warm() {
  if (warmed || !ctx || ctx.state !== 'running') return;
  warmed = true;
  const src = ctx.createBufferSource();
  src.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
  src.connect(ctx.destination);
  src.start();
}

export function suspendAudio(hidden: boolean) {
  if (!ctx) return;
  if (hidden) ctx.suspend().catch(() => {});
  else ctx.resume().catch(() => {});
}

function note(f: number, t: number, len: number, type: OscillatorType, vol: number, bus: GainNode, end?: number) {
  const c = ctx!;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (end) o.frequency.exponentialRampToValueAtTime(end, t + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + Math.min(0.025, len * 0.25));
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g);
  g.connect(bus);
  o.start(t);
  o.stop(t + len + 0.02);
}

function tones(notes: [number, number, number, number?][], type: OscillatorType = 'sine', vol = 0.06) {
  if (!soundOn || !ready()) return;
  const t = ctx!.currentTime + 0.005;
  for (const [f, delay, len, end] of notes) note(f, t + delay, len, type, vol, fxBus, end);
}

function noise(len: number, vol: number, freq = 1100) {
  if (!soundOn || !ready()) return;
  const c = ctx!;
  const t = c.currentTime;
  const src = c.createBufferSource();
  const f = c.createBiquadFilter();
  const g = c.createGain();
  src.buffer = noiseBuf;
  f.type = 'lowpass';
  f.frequency.value = freq;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(f);
  f.connect(g);
  g.connect(fxBus);
  src.start(t);
  src.stop(t + len);
}

export type Sfx =
  | 'gem'
  | 'dig'
  | 'walk'
  | 'push'
  | 'fall'
  | 'boom'
  | 'win'
  | 'key'
  | 'death'
  | 'hit'
  | 'switch'
  | 'teleport'
  | 'slide'
  | 'sink'
  | 'lit'
  | 'erupt'
  | 'tap'
  | 'card'
  | 'rare'
  | 'blocked'
  | 'undo'
  | 'star';

export function sfx(kind: Sfx, combo = 0) {
  switch (kind) {
    case 'gem': {
      const f = 440 * Math.pow(2, Math.min(combo, 7) / 12);
      tones([[f, 0, 0.12], [f * 1.5, 0.045, 0.16], [f * 2, 0.09, 0.26]], 'sine', 0.11);
      tones([[f * 2.5, 0.02, 0.075]], 'triangle', 0.035);
      break;
    }
    case 'dig':
      noise(0.085, 0.09, 1450);
      tones([[330, 0, 0.045, 120], [115, 0.018, 0.09, 52]], 'triangle', 0.08);
      break;
    case 'walk':
      noise(0.038, 0.017, 470);
      tones([[95, 0, 0.035, 65]], 'sine', 0.022);
      break;
    case 'push':
    case 'fall':
      noise(0.11, 0.08, 400);
      tones([[112, 0, 0.13, 43], [65, 0.03, 0.12, 31]], 'triangle', 0.1);
      break;
    case 'boom':
      noise(0.32, 0.22, 760);
      tones([[120, 0, 0.3, 28]], 'sawtooth', 0.075);
      tones([[85, 0.04, 0.25, 30]], 'triangle', 0.12);
      break;
    case 'win':
      tones([523, 659, 784, 1047].map((n, i) => [n, i * 0.075, 0.23] as [number, number, number]), 'triangle', 0.08);
      tones([[262, 0, 0.35], [392, 0.15, 0.35]], 'sine', 0.05);
      break;
    case 'key':
      tones([659, 880, 1175].map((n, i) => [n, i * 0.07, 0.2] as [number, number, number]), 'triangle', 0.07);
      break;
    case 'death':
      noise(0.16, 0.075, 300);
      tones([[280, 0, 0.15, 140], [140, 0.13, 0.35, 45]], 'triangle', 0.11);
      break;
    case 'hit':
      noise(0.06, 0.08, 2200);
      tones([[520, 0, 0.05, 300]], 'square', 0.025);
      break;
    case 'switch':
      tones([[740, 0, 0.06], [988, 0.06, 0.09]], 'square', 0.03);
      break;
    case 'teleport':
      tones([[300, 0, 0.25, 1200]], 'sine', 0.07);
      tones([[600, 0.05, 0.2, 2000]], 'triangle', 0.03);
      break;
    case 'slide':
      noise(0.12, 0.03, 3000);
      break;
    case 'sink':
      noise(0.4, 0.09, 900);
      tones([[200, 0, 0.35, 60]], 'sine', 0.06);
      break;
    case 'lit':
      noise(0.25, 0.04, 5000);
      break;
    case 'erupt':
      noise(0.3, 0.07, 600);
      break;
    case 'tap':
      tones([[660, 0, 0.04]], 'triangle', 0.035);
      break;
    case 'card':
      noise(0.08, 0.04, 2500);
      tones([[880, 0, 0.08]], 'triangle', 0.03);
      break;
    case 'rare':
      tones([784, 988, 1175, 1568].map((n, i) => [n, i * 0.06, 0.3] as [number, number, number]), 'sine', 0.07);
      break;
    case 'blocked':
      tones([[140, 0, 0.06, 110]], 'triangle', 0.04);
      break;
    case 'undo':
      tones([[520, 0, 0.08, 330]], 'sine', 0.05);
      break;
    case 'star':
      tones([[1046 + combo * 220, 0, 0.18]], 'triangle', 0.06);
      break;
  }
}

const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
const THEMES = {
  menu: {
    tempo: 0.29,
    chords: [[48, 55, 60, 63], [44, 51, 56, 60], [51, 58, 63, 67], [46, 53, 58, 62]],
    melody: [72, 0, 75, 79, 77, 75, 0, 72, 68, 0, 72, 75, 79, 77, 75, 0, 70, 0, 74, 77, 79, 77, 74, 0, 65, 70, 72, 74, 72, 70, 0, 0],
  },
  game: {
    tempo: 0.23,
    chords: [[45, 52, 57, 60], [41, 48, 53, 57], [48, 55, 60, 64], [43, 50, 55, 59]],
    melody: [69, 0, 76, 0, 74, 72, 69, 0, 65, 0, 72, 0, 76, 72, 69, 0, 67, 0, 76, 79, 76, 72, 0, 0, 71, 0, 77, 0, 74, 71, 67, 0],
  },
};

function musicClock() {
  if (!ctx || ctx.state !== 'running' || document.hidden) return;
  const t = ctx.currentTime;
  if (currentScene !== scene || nextAt < t - 0.25) {
    currentScene = scene;
    step = 0;
    nextAt = t + 0.04;
  }
  const p = THEMES[scene];
  while (nextAt < t + 0.16) {
    const i = step % 32;
    const c = p.chords[Math.floor(i / 8)];
    const at = nextAt;
    if (musicOn) {
      note(hz(c[[0, 2, 1, 3, 1, 2, 3, 2][i % 8]] + 12), at, p.tempo * 0.88, 'triangle', 0.055, musicBus);
      if (i % 4 === 0) {
        note(hz(c[0] - 12), at, p.tempo * 3.5, 'sine', 0.11, musicBus);
        for (const n of c.slice(1)) note(hz(n), at, p.tempo * 3.4, 'sine', 0.02, musicBus);
      }
      if (p.melody[i]) note(hz(p.melody[i]), at, p.tempo * 1.7, 'sine', 0.09, musicBus);
    }
    step++;
    nextAt += p.tempo;
  }
}

export function stopMusicTimer() {
  clearInterval(musicTimer);
}
