import type { DrumId } from '../core/types.ts';

/** Prises en base64 : trois forces (douce, normale, forte), plusieurs prises par force. */
export type SampleLibrary = Record<string, string[][]>;

export interface Take {
  buffer: AudioBuffer;
  /** Vitesse de lecture : adapte la hauteur des éléments dérivés d'un autre. */
  rate: number;
  gain: number;
  /** Durée audible avant l'étouffement, en secondes ; 0 = prise entière. */
  cut: number;
}

/** L'enregistrement n'a que deux toms et pas de splash : les autres en sont dérivés. */
const DERIVED: Partial<Record<DrumId, { from: DrumId; rate: number; cut: number }>> = {
  'tom-mid': { from: 'tom-high', rate: 0.8, cut: 0 },
  'tom-floor': { from: 'tom-low', rate: 0.77, cut: 0 },
  splash: { from: 'crash', rate: 1.45, cut: 0.7 },
};

/** Niveaux calés sur le volume perçu du kit Studio, pour passer d'un kit à l'autre sans surprise. */
const GAIN: Record<DrumId, number> = {
  kick: 1.2,
  snare: 1.05,
  'hihat-closed': 1,
  'hihat-open': 1.3,
  crash: 0.54,
  ride: 1.4,
  splash: 0.5,
  'tom-high': 1.2,
  'tom-mid': 1.2,
  'tom-low': 1.1,
  'tom-floor': 1.1,
};

/** Force enregistrée correspondant à une vélocité. */
export const layerFor = (velocity: number): 0 | 1 | 2 => (velocity < 0.45 ? 0 : velocity < 0.9 ? 1 : 2);

const buffers = new Map<string, AudioBuffer[][]>();
const turns = new Map<DrumId, number>();
let loading: Promise<void> | null = null;

export function decodeBase64(data: string): ArrayBuffer {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

/** Une balise script, et non fetch : l'app doit marcher ouverte par double-clic (file://). */
function loadScript(source: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = source;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(new Error(`${source} introuvable`));
    };
    document.head.append(script);
  });
}

/** Retire le silence ajouté par l'encodage MP3, variable selon les navigateurs. */
function trimStart(context: BaseAudioContext, buffer: AudioBuffer): AudioBuffer {
  const data = buffer.getChannelData(0);
  let peak = 0;
  for (const sample of data) peak = Math.max(peak, Math.abs(sample));
  const onset = data.findIndex((sample) => Math.abs(sample) > peak * 0.03);
  const start = Math.max(0, onset - Math.round(buffer.sampleRate * 0.001));
  const trimmed = context.createBuffer(1, data.length - start, buffer.sampleRate);
  trimmed.copyToChannel(data.slice(start), 0);
  return trimmed;
}

async function load(): Promise<void> {
  const holder = window as Window & { MUSICBOX_SAMPLES?: SampleLibrary };
  await loadScript('samples.js');
  const library = holder.MUSICBOX_SAMPLES;
  delete holder.MUSICBOX_SAMPLES;
  if (!library) throw new Error('Sons acoustiques illisibles');
  // Un contexte hors ligne décode sans attendre un geste de l'utilisateur.
  const context = new OfflineAudioContext(1, 1, 44100);
  const decode = async (data: string) =>
    trimStart(context, await context.decodeAudioData(decodeBase64(data)));
  await Promise.all(
    Object.entries(library).map(async ([drum, layers]) => {
      buffers.set(drum, await Promise.all(layers.map((takes) => Promise.all(takes.map(decode)))));
    }),
  );
}

/** Charge le kit une seule fois ; un échec (réseau) pourra être retenté. */
export function loadAcoustic(): Promise<void> {
  loading ??= load().catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

/** Prise à jouer, en alternance pour éviter l'effet mitraillette ; null tant que le kit n'est pas chargé. */
export function acousticTake(drum: DrumId, velocity: number): Take | null {
  const { from, rate, cut } = DERIVED[drum] ?? { from: drum, rate: 1, cut: 0 };
  const takes = buffers.get(from)?.[layerFor(velocity)];
  if (!takes?.length) return null;
  const turn = turns.get(drum) ?? 0;
  turns.set(drum, turn + 1);
  return { buffer: takes[turn % takes.length], rate, gain: GAIN[drum], cut };
}
