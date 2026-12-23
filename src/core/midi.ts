import { drumInfo, DRUMS } from './drums.ts';
import { blockHits, type Segment } from './schedule.ts';
import { blockTicks, longestPulse, meterName, PPQ } from './time.ts';
import type { DrumId } from './types.ts';

interface MidiEvent {
  tick: number;
  order: number;
  bytes: number[];
}

const DRUM_CHANNEL = 9;
const NOTE_TICKS = 30;
const FLAM_TICKS = 24;
const CLOCKS_PER_QUARTER = 24;

export function variableLength(value: number): number[] {
  const bytes = [value & 0x7f];
  for (let rest = value >> 7; rest > 0; rest >>= 7) bytes.unshift((rest & 0x7f) | 0x80);
  return bytes;
}

const uint = (value: number, size: number): number[] =>
  Array.from({ length: size }, (_, index) => (value >>> (8 * (size - 1 - index))) & 0xff);

const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));

const nameEvent = (name: string): MidiEvent => {
  const text = [...new TextEncoder().encode(name)];
  return { tick: 0, order: 0, bytes: [0xff, 0x03, ...variableLength(text.length), ...text] };
};

/** Tempo et changements de mesure. */
function timingEvents(segments: Segment[], tempo: number): MidiEvent[] {
  const events: MidiEvent[] = [
    { tick: 0, order: 0, bytes: [0xff, 0x51, 0x03, ...uint(Math.round(60_000_000 / tempo), 3)] },
  ];
  let offset = 0;
  let meter = '';
  for (const { block } of segments) {
    if (meterName(block) !== meter) {
      meter = meterName(block);
      const clocks = (longestPulse(block) / PPQ) * CLOCKS_PER_QUARTER;
      events.push({
        tick: offset,
        order: 0,
        bytes: [0xff, 0x58, 0x04, block.beats, Math.log2(block.beatUnit), clocks, 8],
      });
    }
    offset += blockTicks(block);
  }
  return events;
}

function strikeEvents(segments: Segment[]): Map<DrumId, MidiEvent[]> {
  const byDrum = new Map<DrumId, MidiEvent[]>();
  const strike = (drum: DrumId, tick: number, velocity: number) => {
    const pitch = drumInfo(drum).midi;
    const force = Math.min(127, Math.max(1, Math.round(velocity * 127)));
    const events = byDrum.get(drum) ?? [];
    byDrum.set(drum, events);
    events.push({ tick, order: 2, bytes: [0x90 | DRUM_CHANNEL, pitch, force] });
    events.push({ tick: tick + NOTE_TICKS, order: 1, bytes: [0x80 | DRUM_CHANNEL, pitch, 0] });
  };
  let offset = 0;
  for (const { block } of segments) {
    for (const hit of blockHits(block)) {
      const tick = offset + hit.tick;
      if (hit.flam && tick >= FLAM_TICKS) strike(hit.drum, tick - FLAM_TICKS, hit.velocity * 0.5);
      strike(hit.drum, tick, hit.velocity);
    }
    offset += blockTicks(block);
  }
  return byDrum;
}

function trackChunk(events: MidiEvent[], end: number): number[] {
  const sorted = [...events].sort((a, b) => a.tick - b.tick || a.order - b.order);
  const track: number[] = [];
  let previous = 0;
  for (const event of sorted) {
    track.push(...variableLength(event.tick - previous));
    for (const byte of event.bytes) track.push(byte);
    previous = event.tick;
  }
  track.push(...variableLength(Math.max(0, end - previous)), 0xff, 0x2f, 0x00);
  return [...ascii('MTrk'), ...uint(track.length, 4), ...track];
}

/**
 * Fichier MIDI standard, percussions General MIDI sur le canal 10. `split` donne une piste nommée
 * par élément joué (format 1, la première piste portant tempo et mesures) ; sinon tout est sur une piste.
 */
export function toMidi(
  segments: Segment[],
  tempo: number,
  name: string,
  split = false,
): Uint8Array<ArrayBuffer> {
  const end = segments.reduce((sum, { block }) => sum + blockTicks(block), 0);
  const timing = [nameEvent(name), ...timingEvents(segments, tempo)];
  const strikes = strikeEvents(segments);
  const tracks = split
    ? [
        timing,
        ...DRUMS.flatMap((drum) => {
          const events = strikes.get(drum.id);
          return events ? [[nameEvent(drum.name), ...events]] : [];
        }),
      ]
    : [[...timing, ...[...strikes.values()].flat()]];
  const chunks = tracks.map((events) => trackChunk(events, end));
  const header = [
    ...ascii('MThd'),
    ...uint(6, 4),
    ...uint(split ? 1 : 0, 2),
    ...uint(chunks.length, 2),
    ...uint(PPQ, 2),
  ];
  return Uint8Array.from([header, ...chunks].flat());
}
