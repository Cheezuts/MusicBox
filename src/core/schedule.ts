import { blockTicks, PPQ, pulseAt, type Meter } from './time.ts';
import type { Block, Dynamic, DrumId, KitId, Project } from './types.ts';

export interface Hit {
  tick: number;
  drum: DrumId;
  /** Force de frappe, 0..1. */
  velocity: number;
  /** Volume de la piste, 0..1. */
  level: number;
  flam: boolean;
  kit: KitId | null;
}

const VELOCITY: Record<Dynamic, number> = { normal: 0.75, accent: 1, ghost: 0.28 };
const ROLL_STEP = 60;

/** Retarde le contretemps : 0 = droit, ~67 = ternaire exact, 100 = très appuyé. */
export function swingTick(tick: number, block: Meter & Pick<Block, 'swing' | 'swingUnit'>): number {
  const unit = block.swingUnit === 'eighth' ? PPQ / 2 : PPQ / 4;
  if (block.swing <= 0 || pulseAt(tick, block).offset % (unit * 2) !== unit) return tick;
  return tick + Math.round((unit * block.swing) / 200);
}

const cache = new WeakMap<Block, Hit[]>();

/** Toutes les frappes audibles d'un bloc, triées. Les blocs étant immuables, le résultat est mémorisé. */
export function blockHits(block: Block): Hit[] {
  const cached = cache.get(block);
  if (cached) return cached;
  const end = blockTicks(block);
  const anySolo = block.tracks.some((track) => track.solo);
  const hits: Hit[] = [];
  for (const track of block.tracks) {
    if (track.muted || (anySolo && !track.solo)) continue;
    for (const note of track.notes) {
      const base = { drum: track.drum, level: track.volume / 100, kit: track.kit };
      const start = swingTick(note.tick, block);
      const velocity = VELOCITY[note.dynamic];
      hits.push({ ...base, tick: start, velocity, flam: note.flam });
      for (
        let offset = ROLL_STEP;
        offset < Math.max(note.roll, note.roll ? ROLL_STEP * 2 : 0);
        offset += ROLL_STEP
      ) {
        if (start + offset >= end) break;
        hits.push({ ...base, tick: start + offset, velocity: velocity * 0.7, flam: false });
      }
    }
  }
  hits.sort((a, b) => a.tick - b.tick);
  cache.set(block, hits);
  return hits;
}

export interface Segment {
  block: Block;
  itemId: string;
}

/** Déplie les répétitions du morceau en une suite de blocs. */
export function songSegments(project: Pick<Project, 'song' | 'blocks'>): Segment[] {
  const blocks = new Map(project.blocks.map((block) => [block.id, block]));
  return project.song.flatMap((item) => {
    const block = blocks.get(item.blockId);
    return block ? Array.from({ length: item.repeat }, () => ({ block, itemId: item.id })) : [];
  });
}

export const ticksToSeconds = (ticks: number, tempo: number): number => (ticks * 60) / (tempo * PPQ);

export const segmentsSeconds = (segments: Segment[], tempo: number): number =>
  ticksToSeconds(
    segments.reduce((sum, { block }) => sum + blockTicks(block), 0),
    tempo,
  );
