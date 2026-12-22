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

export const barTicks = (block: Pick<Block, 'beats'>): number => block.beats * PPQ;
export const blockTicks = (block: Pick<Block, 'beats' | 'bars'>): number => block.bars * barTicks(block);

/** Nombre de cases par mesure ; la dernière est tronquée si la valeur ne tombe pas juste. */
export const cellsPerBar = (block: Pick<Block, 'beats'>, step: number): number =>
  Math.ceil(barTicks(block) / step);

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

export function cellIndex(tick: number, step: number, block: Pick<Block, 'beats'>): number {
  const bar = barTicks(block);
  const barNumber = Math.floor(tick / bar);
  return barNumber * cellsPerBar(block, step) + Math.floor((tick - barNumber * bar) / step);
}

export const formatDuration = (seconds: number): string => {
  const rounded = Math.round(seconds);
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}`;
};
