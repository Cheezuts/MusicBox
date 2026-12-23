import { drumInfo } from './drums.ts';
import { blockHits, type Segment } from './schedule.ts';
import { blockTicks, longestPulse, meterName, PPQ } from './time.ts';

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

/** Fichier MIDI standard (format 0), percussions General MIDI sur le canal 10. */
export function toMidi(segments: Segment[], tempo: number, name: string): Uint8Array<ArrayBuffer> {
  const title = [...new TextEncoder().encode(name)];
  const events: MidiEvent[] = [
    { tick: 0, order: 0, bytes: [0xff, 0x03, ...variableLength(title.length), ...title] },
    { tick: 0, order: 0, bytes: [0xff, 0x51, 0x03, ...uint(Math.round(60_000_000 / tempo), 3)] },
  ];
  const strike = (tick: number, pitch: number, velocity: number) => {
    const force = Math.min(127, Math.max(1, Math.round(velocity * 127)));
    events.push({ tick, order: 2, bytes: [0x90 | DRUM_CHANNEL, pitch, force] });
    events.push({ tick: tick + NOTE_TICKS, order: 1, bytes: [0x80 | DRUM_CHANNEL, pitch, 0] });
  };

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
    for (const hit of blockHits(block)) {
      const pitch = drumInfo(hit.drum).midi;
      const tick = offset + hit.tick;
      if (hit.flam && tick >= FLAM_TICKS) strike(tick - FLAM_TICKS, pitch, hit.velocity * 0.5);
      strike(tick, pitch, hit.velocity);
    }
    offset += blockTicks(block);
  }
  events.sort((a, b) => a.tick - b.tick || a.order - b.order);

  const track: number[] = [];
  let previous = 0;
  for (const event of events) {
    track.push(...variableLength(event.tick - previous), ...event.bytes);
    previous = event.tick;
  }
  track.push(...variableLength(Math.max(0, offset - previous)), 0xff, 0x2f, 0x00);

  const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));
  const header = [...ascii('MThd'), ...uint(6, 4), ...uint(0, 2), ...uint(1, 2), ...uint(PPQ, 2)];
  const trackHeader = [...ascii('MTrk'), ...uint(track.length, 4)];
  const file = new Uint8Array(header.length + trackHeader.length + track.length);
  file.set(header);
  file.set(trackHeader, header.length);
  file.set(track, header.length + trackHeader.length);
  return file;
}
