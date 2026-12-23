import { drumOrder } from './drums.ts';
import { barTicks, blockTicks, type Meter } from './time.ts';
import type { Block, DrumId, Note, Track } from './types.ts';

export const MAX_BARS = 8;
export const newId = (): string => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export const makeNote = (tick: number, style: Partial<Note> = {}): Note => ({
  dynamic: 'normal',
  flam: false,
  roll: 0,
  ...style,
  tick,
});

export const makeTrack = (drum: DrumId, notes: Note[] = []): Track => ({
  id: newId(),
  drum,
  name: '',
  volume: 80,
  muted: false,
  solo: false,
  kit: null,
  notes,
});

export function makeBlock(name: string, color = 0, tracks?: Track[]): Block {
  return {
    id: newId(),
    name,
    color,
    bars: 1,
    beats: 4,
    beatUnit: 4,
    swing: 0,
    swingUnit: 'eighth',
    tracks: tracks ?? [makeTrack('hihat-closed'), makeTrack('snare'), makeTrack('kick')],
  };
}

export const cloneTrack = (track: Track): Track => ({ ...track, id: newId() });

export const cloneBlock = (block: Block, name: string): Block => ({
  ...block,
  id: newId(),
  name,
  tracks: block.tracks.map(cloneTrack),
});

const byTick = (a: Note, b: Note) => a.tick - b.tick;

export function editTrack(block: Block, trackId: string, edit: (track: Track) => Track): Block {
  return { ...block, tracks: block.tracks.map((track) => (track.id === trackId ? edit(track) : track)) };
}

export function putNote(block: Block, trackId: string, note: Note): Block {
  if (note.tick < 0 || note.tick >= blockTicks(block)) return block;
  return editTrack(block, trackId, (track) => ({
    ...track,
    notes: [...track.notes.filter((other) => other.tick !== note.tick), note].sort(byTick),
  }));
}

export function removeNote(block: Block, trackId: string, tick: number): Block {
  return editTrack(block, trackId, (track) => ({
    ...track,
    notes: track.notes.filter((note) => note.tick !== tick),
  }));
}

export function moveNote(
  block: Block,
  from: { trackId: string; tick: number },
  to: { trackId: string; tick: number },
): Block {
  const note = block.tracks
    .find((track) => track.id === from.trackId)
    ?.notes.find((candidate) => candidate.tick === from.tick);
  if (!note || to.tick < 0 || to.tick >= blockTicks(block)) return block;
  return putNote(removeNote(block, from.trackId, from.tick), to.trackId, { ...note, tick: to.tick });
}

/** Insère une piste à sa place habituelle sur une portée : cymbales en haut, grosse caisse en bas. */
export function addTrack(block: Block, track: Track): Block {
  const index = block.tracks.findIndex((other) => drumOrder(other.drum) > drumOrder(track.drum));
  const tracks = [...block.tracks];
  tracks.splice(index < 0 ? tracks.length : index, 0, track);
  return { ...block, tracks };
}

export function ensureTrack(block: Block, drum: DrumId): { block: Block; track: Track } {
  const existing = block.tracks.find((track) => track.drum === drum);
  if (existing) return { block, track: existing };
  const track = makeTrack(drum);
  return { block: addTrack(block, track), track };
}

/** Une zone rectangulaire de la grille ; `to` est exclu pour les ticks, inclus pour les pistes. */
export interface Region {
  fromTick: number;
  toTick: number;
  fromTrack: number;
  toTrack: number;
}

export interface Clip {
  length: number;
  rows: { trackId: string; drum: DrumId; notes: Note[] }[];
}

const inRange = (note: Note, from: number, to: number) => note.tick >= from && note.tick < to;

export function copyRegion(block: Block, region: Region): Clip {
  return {
    length: region.toTick - region.fromTick,
    rows: block.tracks.slice(region.fromTrack, region.toTrack + 1).map((track) => ({
      trackId: track.id,
      drum: track.drum,
      notes: track.notes
        .filter((note) => inRange(note, region.fromTick, region.toTick))
        .map((note) => ({ ...note, tick: note.tick - region.fromTick })),
    })),
  };
}

export function clearRegion(block: Block, region: Region): Block {
  return {
    ...block,
    tracks: block.tracks.map((track, index) =>
      index < region.fromTrack || index > region.toTrack
        ? track
        : { ...track, notes: track.notes.filter((note) => !inRange(note, region.fromTick, region.toTick)) },
    ),
  };
}

/** Colle en remplaçant la zone cible. Les pistes absentes du bloc sont créées. */
export function pasteClip(block: Block, clip: Clip, atTick: number): Block {
  const end = blockTicks(block);
  let result = block;
  for (const row of clip.rows) {
    let track = result.tracks.find((candidate) => candidate.id === row.trackId);
    if (!track) ({ block: result, track } = ensureTrack(result, row.drum));
    result = editTrack(result, track.id, (target) => ({
      ...target,
      notes: [
        ...target.notes.filter((note) => !inRange(note, atTick, atTick + clip.length)),
        ...row.notes.map((note) => ({ ...note, tick: note.tick + atTick })).filter((note) => note.tick < end),
      ].sort(byTick),
    }));
  }
  return result;
}

const barRegion = (block: Block, bar: number): Region => ({
  fromTick: bar * barTicks(block),
  toTick: (bar + 1) * barTicks(block),
  fromTrack: 0,
  toTrack: block.tracks.length - 1,
});

export const clearBar = (block: Block, bar: number): Block => clearRegion(block, barRegion(block, bar));

function shiftFrom(block: Block, tick: number, delta: number): Block {
  return {
    ...block,
    tracks: block.tracks.map((track) => ({
      ...track,
      notes: track.notes.map((note) => (note.tick >= tick ? { ...note, tick: note.tick + delta } : note)),
    })),
  };
}

/** Insère une mesure après `bar`, vide ou copie de celle-ci. */
export function insertBar(block: Block, bar: number, copy: boolean): Block {
  if (block.bars >= MAX_BARS) return block;
  const length = barTicks(block);
  const next = { ...shiftFrom(block, (bar + 1) * length, length), bars: block.bars + 1 };
  return copy ? pasteClip(next, copyRegion(block, barRegion(block, bar)), (bar + 1) * length) : next;
}

export function removeBar(block: Block, bar: number): Block {
  if (block.bars <= 1) return block;
  const length = barTicks(block);
  return { ...shiftFrom(clearBar(block, bar), (bar + 1) * length, -length), bars: block.bars - 1 };
}

/** Extrait une mesure sous forme de nouveau bloc. */
export function extractBar(block: Block, bar: number, name: string): Block {
  const clip = copyRegion(block, barRegion(block, bar));
  return {
    ...cloneBlock(block, name),
    bars: 1,
    tracks: block.tracks.map((track, index) => ({ ...cloneTrack(track), notes: clip.rows[index].notes })),
  };
}

/** Change la métrique en gardant chaque note à sa place dans sa mesure. */
export function setMeter(block: Block, { beats, beatUnit }: Meter): Block {
  const before = barTicks(block);
  const after = barTicks({ beats, beatUnit });
  return {
    ...block,
    beats,
    beatUnit,
    tracks: block.tracks.map((track) => ({
      ...track,
      notes: track.notes
        .filter((note) => note.tick % before < after)
        .map((note) => ({ ...note, tick: Math.floor(note.tick / before) * after + (note.tick % before) })),
    })),
  };
}
