import type { DrumId, KitId } from '../core/types.ts';

/** Synthèse des sons par défaut, en calcul pur : aucun fichier audio à télécharger. */

interface KitVoice {
  kick: { freq: number; sweep: number; decay: number; click: number };
  snare: { freq: number; body: number; decay: number; bright: number };
  hat: { freq: number; closed: number; open: number };
  cymbal: { freq: number; decay: number };
  tom: { pitch: number; decay: number };
  drive: number;
}

export type SynthKitId = Exclude<KitId, 'acoustic'>;

const VOICES: Record<SynthKitId, KitVoice> = {
  default: {
    kick: { freq: 52, sweep: 130, decay: 0.32, click: 0.35 },
    snare: { freq: 185, body: 0.55, decay: 0.19, bright: 1800 },
    hat: { freq: 330, closed: 0.055, open: 0.38 },
    cymbal: { freq: 300, decay: 1.5 },
    tom: { pitch: 1, decay: 0.34 },
    drive: 1.3,
  },
  rock: {
    kick: { freq: 50, sweep: 170, decay: 0.3, click: 0.55 },
    snare: { freq: 200, body: 0.7, decay: 0.24, bright: 1500 },
    hat: { freq: 350, closed: 0.065, open: 0.45 },
    cymbal: { freq: 320, decay: 1.9 },
    tom: { pitch: 0.95, decay: 0.42 },
    drive: 2,
  },
  metal: {
    kick: { freq: 55, sweep: 240, decay: 0.17, click: 1 },
    snare: { freq: 230, body: 0.6, decay: 0.16, bright: 2400 },
    hat: { freq: 390, closed: 0.045, open: 0.34 },
    cymbal: { freq: 350, decay: 2.1 },
    tom: { pitch: 0.88, decay: 0.3 },
    drive: 2.8,
  },
  jazz: {
    kick: { freq: 66, sweep: 60, decay: 0.42, click: 0.12 },
    snare: { freq: 210, body: 0.35, decay: 0.26, bright: 2600 },
    hat: { freq: 300, closed: 0.075, open: 0.55 },
    cymbal: { freq: 265, decay: 2.4 },
    tom: { pitch: 1.2, decay: 0.5 },
    drive: 1,
  },
  electronic: {
    kick: { freq: 44, sweep: 260, decay: 0.5, click: 0.2 },
    snare: { freq: 170, body: 0.4, decay: 0.15, bright: 1200 },
    hat: { freq: 540, closed: 0.035, open: 0.26 },
    cymbal: { freq: 480, decay: 1.1 },
    tom: { pitch: 1.05, decay: 0.45 },
    drive: 1.6,
  },
};

const TOM_FREQ: Partial<Record<DrumId, number>> = {
  'tom-high': 190,
  'tom-mid': 145,
  'tom-low': 112,
  'tom-floor': 82,
};

const METAL_RATIOS = [2, 3, 4.16, 5.43, 6.79, 8.21];
const TAU = Math.PI * 2;

/** Bruit pseudo-aléatoire à graine fixe : un même son est toujours identique. */
function makeNoise(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0;
    return state / 2147483648;
  };
}

/** Passe-haut du second ordre (formules RBJ). */
function makeHighpass(cutoff: number, sampleRate: number): (input: number) => number {
  const omega = (TAU * Math.min(cutoff, sampleRate * 0.45)) / sampleRate;
  const cos = Math.cos(omega);
  const alpha = Math.sin(omega) / 1.414;
  const a0 = 1 + alpha;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  return (input) => {
    const output = (((1 + cos) / 2) * (input - 2 * x1 + x2) + 2 * cos * y1 - (1 - alpha) * y2) / a0;
    x2 = x1;
    x1 = input;
    y2 = y1;
    y1 = output;
    return output;
  };
}

function makeMetal(freq: number, sampleRate: number): () => number {
  const phases = METAL_RATIOS.map(() => 0);
  return () => {
    let sum = 0;
    for (let i = 0; i < phases.length; i++) {
      phases[i] = (phases[i] + (freq * METAL_RATIOS[i]) / sampleRate) % 1;
      sum += phases[i] < 0.5 ? 1 : -1;
    }
    return sum / phases.length;
  };
}

type Voice = { seconds: number; sample: (time: number) => number };

function membrane(freq: number, sweep: number, sweepTime: number, decay: number, sampleRate: number) {
  let phase = 0;
  return (time: number) => {
    phase += (freq + sweep * Math.exp(-time / sweepTime)) / sampleRate;
    return Math.sin(TAU * phase) * Math.exp(-time / decay);
  };
}

function kickVoice(kit: KitVoice, rate: number): Voice {
  const { freq, sweep, decay, click } = kit.kick;
  const body = membrane(freq, sweep, 0.028, decay * 0.55, rate);
  const noise = makeNoise(11);
  const highpass = makeHighpass(1800, rate);
  return {
    seconds: decay * 3.2,
    sample: (time) => Math.tanh(body(time) * kit.drive) + highpass(noise()) * click * Math.exp(-time / 0.004),
  };
}

function snareVoice(kit: KitVoice, rate: number): Voice {
  const { freq, body, decay, bright } = kit.snare;
  const low = membrane(freq, 60, 0.012, 0.06, rate);
  const high = membrane(freq * 1.78, 40, 0.01, 0.035, rate);
  const noise = makeNoise(23);
  const highpass = makeHighpass(bright, rate);
  return {
    seconds: decay * 3.5,
    sample: (time) => {
      const wires = highpass(noise()) * (Math.exp(-time / (decay * 0.45)) + 0.5 * Math.exp(-time / 0.012));
      return Math.tanh((low(time) + high(time) * 0.6) * body * kit.drive) + wires * 0.75;
    },
  };
}

function hatVoice(kit: KitVoice, open: boolean, rate: number): Voice {
  const decay = open ? kit.hat.open : kit.hat.closed;
  const metal = makeMetal(kit.hat.freq, rate);
  const noise = makeNoise(37);
  const highpass = makeHighpass(7000, rate);
  return {
    seconds: decay * 4,
    sample: (time) => highpass(metal() + noise() * 0.6) * Math.exp(-time / (decay * 0.75)),
  };
}

function cymbalVoice(kit: KitVoice, drum: DrumId, rate: number): Voice {
  const shape = {
    crash: { freq: 1, decay: 1, wash: 1, bell: 0, cutoff: 2600 },
    splash: { freq: 1.35, decay: 0.38, wash: 0.9, bell: 0, cutoff: 3800 },
    ride: { freq: 1.12, decay: 0.8, wash: 0.22, bell: 0.35, cutoff: 4200 },
  }[drum as 'crash' | 'splash' | 'ride'];
  const decay = kit.cymbal.decay * shape.decay;
  const metal = makeMetal(kit.cymbal.freq * shape.freq, rate);
  const noise = makeNoise(53);
  const highpass = makeHighpass(shape.cutoff, rate);
  const bellFreq = kit.cymbal.freq * 9.7;
  return {
    seconds: decay * 1.9,
    sample: (time) => {
      const attack = Math.exp(-time / 0.05);
      const wash = highpass(metal() * 0.55 + noise() * shape.wash) * Math.exp(-time / (decay * 0.42));
      const bell = Math.sin(TAU * bellFreq * time) * Math.exp(-time / 0.18);
      return wash * (0.6 + 0.6 * attack) + bell * shape.bell;
    },
  };
}

function tomVoice(kit: KitVoice, drum: DrumId, rate: number): Voice {
  const freq = TOM_FREQ[drum]! * kit.tom.pitch;
  const decay = kit.tom.decay * (140 / freq) ** 0.4;
  const body = membrane(freq, freq * 0.7, 0.035, decay * 0.5, rate);
  const noise = makeNoise(71);
  const highpass = makeHighpass(900, rate);
  return {
    seconds: decay * 3,
    sample: (time) => Math.tanh(body(time) * kit.drive) + highpass(noise()) * 0.25 * Math.exp(-time / 0.012),
  };
}

function voiceFor(kit: KitVoice, drum: DrumId, rate: number): Voice {
  if (drum === 'kick') return kickVoice(kit, rate);
  if (drum === 'snare') return snareVoice(kit, rate);
  if (drum === 'hihat-closed' || drum === 'hihat-open') return hatVoice(kit, drum === 'hihat-open', rate);
  if (drum in TOM_FREQ) return tomVoice(kit, drum, rate);
  return cymbalVoice(kit, drum, rate);
}

/** Niveau relatif de chaque élément dans le mix par défaut. */
const PEAK: Record<DrumId, number> = {
  kick: 0.95,
  snare: 0.8,
  'hihat-closed': 0.38,
  'hihat-open': 0.4,
  crash: 0.6,
  ride: 0.42,
  splash: 0.5,
  'tom-high': 0.75,
  'tom-mid': 0.75,
  'tom-low': 0.78,
  'tom-floor': 0.82,
};

export function renderDrum(kitId: SynthKitId, drum: DrumId, sampleRate: number): Float32Array<ArrayBuffer> {
  const voice = voiceFor(VOICES[kitId], drum, sampleRate);
  const length = Math.ceil(voice.seconds * sampleRate);
  const samples = new Float32Array(length);
  let peak = 0;
  for (let i = 0; i < length; i++) {
    samples[i] = voice.sample(i / sampleRate);
    peak = Math.max(peak, Math.abs(samples[i]));
  }
  const fade = Math.min(length, Math.round(sampleRate * 0.02));
  for (let i = 0; i < length; i++) {
    samples[i] *= (PEAK[drum] / peak) * Math.min(1, (length - 1 - i) / fade);
  }
  return samples;
}
