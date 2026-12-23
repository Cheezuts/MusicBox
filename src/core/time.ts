import type { Block } from './types.ts';

/** Ticks par noire : divisible par toutes les subdivisions binaires et ternaires utilisées. */
export const PPQ = 480;

export interface GridValue {
  id: string;
  name: string;
  ticks: number;
  group: 'Binaire' | 'Triolets' | 'Pointées';
}

export const GRID_VALUES: readonly GridValue[] = [
  { id: 'whole', name: 'Ronde', ticks: 1920, group: 'Binaire' },
  { id: 'half', name: 'Blanche', ticks: 960, group: 'Binaire' },
  { id: 'quarter', name: 'Noire', ticks: 480, group: 'Binaire' },
  { id: 'eighth', name: 'Croche', ticks: 240, group: 'Binaire' },
  { id: 'sixteenth', name: 'Double-croche', ticks: 120, group: 'Binaire' },
  { id: 'thirtysecond', name: 'Triple-croche', ticks: 60, group: 'Binaire' },
  { id: 'sixtyfourth', name: 'Quadruple-croche', ticks: 30, group: 'Binaire' },
  { id: 'quarter-triplet', name: 'Triolet de noires', ticks: 320, group: 'Triolets' },
  { id: 'eighth-triplet', name: 'Triolet de croches', ticks: 160, group: 'Triolets' },
  { id: 'sixteenth-triplet', name: 'Triolet de doubles', ticks: 80, group: 'Triolets' },
  { id: 'half-dotted', name: 'Blanche pointée', ticks: 1440, group: 'Pointées' },
  { id: 'quarter-dotted', name: 'Noire pointée', ticks: 720, group: 'Pointées' },
  { id: 'quarter-double-dotted', name: 'Noire double-pointée', ticks: 840, group: 'Pointées' },
  { id: 'eighth-dotted', name: 'Croche pointée / duolet', ticks: 360, group: 'Pointées' },
];

export const gridTicks = (id: string): number => GRID_VALUES.find((value) => value.id === id)?.ticks ?? 120;

export type Meter = Pick<Block, 'beats' | 'beatUnit'>;

export const METERS: readonly Meter[] = [
  ...[2, 3, 4, 5, 6, 7].map((beats): Meter => ({ beats, beatUnit: 4 })),
  ...[5, 6, 7, 9, 12].map((beats): Meter => ({ beats, beatUnit: 8 })),
];

export const meterName = ({ beats, beatUnit }: Meter): string => `${beats}/${beatUnit}`;
export const findMeter = (name: string): Meter | undefined =>
  METERS.find((meter) => meterName(meter) === name);

/** Durée du chiffre du bas : noire ou croche. */
export const unitTicks = ({ beatUnit }: Pick<Meter, 'beatUnit'>): number => (PPQ * 4) / beatUnit;
export const barTicks = (meter: Meter): number => meter.beats * unitTicks(meter);

/**
 * Début de chaque temps ressenti dans la mesure. En croches, les temps valent trois croches ;
 * les mesures irrégulières commencent par des groupes de deux : 7/8 = 2+2+3.
 */
export function pulses(meter: Meter): number[] {
  const starts: number[] = [];
  for (let unit = 0; unit < meter.beats;) {
    starts.push(unit * unitTicks(meter));
    if (meter.beatUnit === 4) unit += 1;
    else unit += (meter.beats - unit) % 3 === 0 ? 3 : 2;
  }
  return starts;
}

/** Durée du plus long temps de la mesure. */
export const longestPulse = ({ beatUnit }: Pick<Meter, 'beatUnit'>): number =>
  beatUnit === 4 ? PPQ : PPQ * 1.5;

/** Rang du temps contenant `tick` dans sa mesure, et distance depuis le début de ce temps. */
export function pulseAt(tick: number, meter: Meter): { index: number; offset: number } {
  const inBar = tick % barTicks(meter);
  const starts = pulses(meter);
  const index = starts.filter((start) => start <= inBar).length - 1;
  return { index, offset: inBar - starts[index] };
}

/** Premier temps à partir de `tick` inclus. */
export function nextPulse(tick: number, meter: Meter): { tick: number; first: boolean } {
  const bar = barTicks(meter);
  const barStart = Math.floor(tick / bar) * bar;
  const start = pulses(meter).find((pulse) => barStart + pulse >= tick);
  return start === undefined
    ? { tick: barStart + bar, first: true }
    : { tick: barStart + start, first: start === 0 };
}

export const blockTicks = (block: Meter & Pick<Block, 'bars'>): number => block.bars * barTicks(block);

/** Nombre de cases par mesure ; la dernière est tronquée si la valeur ne tombe pas juste. */
export const cellsPerBar = (block: Meter, step: number): number => Math.ceil(barTicks(block) / step);

/** Début de la case contenant `tick`. La grille repart à zéro à chaque mesure. */
export function snapFloor(tick: number, step: number, bar: number): number {
  const barStart = Math.floor(tick / bar) * bar;
  return barStart + Math.floor((tick - barStart) / step) * step;
}

/** Début de case le plus proche (utilisé à l'enregistrement). */
export function snapNearest(tick: number, step: number, bar: number): number {
  const start = snapFloor(tick, step, bar);
  const next = Math.min(start + step, (Math.floor(tick / bar) + 1) * bar);
  return tick - start < next - tick ? start : next;
}

export function cellEnd(start: number, step: number, bar: number): number {
  return Math.min(start + step, (Math.floor(start / bar) + 1) * bar);
}

export function cellIndex(tick: number, step: number, block: Meter): number {
  const bar = barTicks(block);
  const barNumber = Math.floor(tick / bar);
  return barNumber * cellsPerBar(block, step) + Math.floor((tick - barNumber * bar) / step);
}

export const formatDuration = (seconds: number): string => {
  const rounded = Math.round(seconds);
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`;
};
