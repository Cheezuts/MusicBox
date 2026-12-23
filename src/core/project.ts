import { insertBar, makeBlock, makeNote, makeTrack, MAX_BARS, newId } from './block.ts';
import { DRUMS, isDrumId, isKitId } from './drums.ts';
import { applyGroove, GROOVES } from './grooves.ts';
import { blockTicks, findMeter } from './time.ts';
import type { Block, DrumId, DrumSound, Note, Project, SongItem, Track } from './types.ts';

export const TEMPO_MIN = 30;
export const TEMPO_MAX = 300;
export const BLOCK_COLORS = 8;
export const MAX_REPEAT = 32;

export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

export const defaultSound = (): DrumSound => ({
  volume: 80,
  pan: 0,
  tune: 0,
  decay: 100,
  reverb: 12,
  sample: null,
});

const defaultSounds = () =>
  Object.fromEntries(DRUMS.map((drum) => [drum.id, defaultSound()])) as Record<DrumId, DrumSound>;

export function emptyProject(name = 'Nouveau projet'): Project {
  return {
    version: 2,
    id: newId(),
    name,
    updatedAt: Date.now(),
    tempo: 120,
    volume: 80,
    kit: 'acoustic',
    sounds: defaultSounds(),
    blocks: [makeBlock('Bloc 1')],
    song: [],
  };
}

export function demoProject(): Project {
  const groove = (id: string) => GROOVES.find((candidate) => candidate.id === id)!;
  const verse = insertBar(applyGroove(makeBlock('Couplet', 0), groove('rock')), 0, true);
  const chorus = insertBar(applyGroove(makeBlock('Refrain', 1), groove('rock-refrain')), 0, true);
  const fill = applyGroove(makeBlock('Break', 2), groove('rock-fill'));
  const item = (block: Block, repeat: number): SongItem => ({ id: newId(), blockId: block.id, repeat });
  return {
    ...emptyProject('Mon premier morceau'),
    blocks: [verse, chorus, fill],
    song: [item(verse, 2), item(fill, 1), item(chorus, 2), item(verse, 1), item(fill, 1), item(chorus, 2)],
  };
}

type Raw = Record<string, unknown>;
const isObject = (value: unknown): value is Raw => typeof value === 'object' && value !== null;
const asObjects = (value: unknown): Raw[] => (Array.isArray(value) ? value.filter(isObject) : []);
const asText = (value: unknown, fallback: string) =>
  typeof value === 'string' ? value.slice(0, 80) : fallback;
const asNumber = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback;
const asInteger = (value: unknown, min: number, max: number, fallback: number) =>
  Math.round(asNumber(value, min, max, fallback));

function parseNotes(raw: unknown, end: number): Note[] {
  const notes = new Map<number, Note>();
  for (const note of asObjects(raw)) {
    const tick = asInteger(note.tick, -1, end, -1);
    if (tick < 0 || tick >= end) continue;
    const dynamic = note.dynamic === 'accent' || note.dynamic === 'ghost' ? note.dynamic : 'normal';
    notes.set(
      tick,
      makeNote(tick, { dynamic, flam: note.flam === true, roll: asInteger(note.roll, 0, 1920, 0) }),
    );
  }
  return [...notes.values()].sort((a, b) => a.tick - b.tick);
}

function parseBlock(raw: Raw, index: number): Block {
  const base = makeBlock(
    asText(raw.name, `Bloc ${index + 1}`),
    asInteger(raw.color, 0, BLOCK_COLORS - 1, 0),
    [],
  );
  const block: Block = {
    ...base,
    id: asText(raw.id, base.id),
    bars: asInteger(raw.bars, 1, MAX_BARS, 1),
    // Les projets d'avant les métriques en croches n'ont pas de `beatUnit`.
    ...(findMeter(`${raw.beats}/${raw.beatUnit ?? 4}`) ?? { beats: 4, beatUnit: 4 }),
    swing: asNumber(raw.swing, 0, 100, 0),
    swingUnit: raw.swingUnit === 'sixteenth' ? 'sixteenth' : 'eighth',
  };
  const tracks = asObjects(raw.tracks).flatMap((track): Track[] =>
    isDrumId(track.drum)
      ? [
          {
            ...makeTrack(track.drum, parseNotes(track.notes, blockTicks(block))),
            name: asText(track.name, ''),
            volume: asNumber(track.volume, 0, 100, 80),
            muted: track.muted === true,
            solo: track.solo === true,
            kit: isKitId(track.kit) ? track.kit : null,
          },
        ]
      : [],
  );
  return { ...block, tracks };
}

function parseSound(raw: unknown): DrumSound {
  const base = defaultSound();
  if (!isObject(raw)) return base;
  const sample = raw.sample;
  return {
    volume: asNumber(raw.volume, 0, 100, base.volume),
    pan: asNumber(raw.pan, -100, 100, base.pan),
    tune: asNumber(raw.tune, -12, 12, base.tune),
    decay: asNumber(raw.decay, 10, 100, base.decay),
    reverb: asNumber(raw.reverb, 0, 100, base.reverb),
    sample:
      isObject(sample) && typeof sample.data === 'string'
        ? { name: asText(sample.name, 'Son importé'), data: sample.data }
        : null,
  };
}

/** Lit un projet venant d'un fichier ou du stockage. Lève une erreur si ce n'est pas un projet MusicBox. */
export function parseProject(raw: unknown): Project {
  if (!isObject(raw) || raw.version !== 2 || !Array.isArray(raw.blocks)) {
    throw new Error("Ce fichier n'est pas un projet MusicBox.");
  }
  const base = emptyProject();
  const blocks = asObjects(raw.blocks).map(parseBlock);
  const usable = blocks.length ? blocks : base.blocks;
  const ids = new Set(usable.map((block) => block.id));
  const sounds = isObject(raw.sounds) ? raw.sounds : {};
  return {
    ...base,
    id: asText(raw.id, base.id),
    name: asText(raw.name, base.name),
    updatedAt: asNumber(raw.updatedAt, 0, Number.MAX_SAFE_INTEGER, base.updatedAt),
    tempo: asInteger(raw.tempo, TEMPO_MIN, TEMPO_MAX, 120),
    volume: asNumber(raw.volume, 0, 100, 80),
    kit: isKitId(raw.kit) ? raw.kit : 'default',
    sounds: Object.fromEntries(DRUMS.map(({ id }) => [id, parseSound(sounds[id])])) as Project['sounds'],
    blocks: usable,
    song: asObjects(raw.song).flatMap((item) =>
      typeof item.blockId === 'string' && ids.has(item.blockId)
        ? [{ id: newId(), blockId: item.blockId, repeat: asInteger(item.repeat, 1, MAX_REPEAT, 1) }]
        : [],
    ),
  };
}
