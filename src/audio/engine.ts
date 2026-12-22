import { blockHits, segmentsSeconds, ticksToSeconds, type Segment } from '../core/schedule.ts';
import { blockTicks } from '../core/time.ts';
import type { DrumId, Project } from '../core/types.ts';
import { toWav } from '../core/wav.ts';
import { DrumMachine } from './drum-machine.ts';

const TAIL_SECONDS = 2;
const EXPORT_RATE = 44100;

export interface Engine {
  context: AudioContext;
  machine: DrumMachine;
}

let engine: Engine | null = null;

/** Crée le contexte au premier geste de l'utilisateur, comme l'exigent les navigateurs mobiles. */
export function getEngine(project: Project): Engine {
  if (!engine) {
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    // Sur iPhone, permet d'entendre l'app même quand le bouton silencieux est activé.
    if (session) session.type = 'playback';
    const context = new AudioContext({ latencyHint: 'interactive' });
    engine = { context, machine: new DrumMachine(context, project) };
    void engine.machine.loadSamples();
  }
  if (engine.context.state !== 'running') void engine.context.resume();
  return engine;
}

export function syncEngine(project: Project, previous: Project): void {
  if (!engine) return;
  engine.machine.update(project);
  if (project.sounds !== previous.sounds) void engine.machine.loadSamples();
}

export function hitDrum(project: Project, drum: DrumId, velocity = 0.85): void {
  const { context, machine } = getEngine(project);
  machine.strike({ drum, velocity, level: 0.8, flam: false, kit: null }, context.currentTime);
}

export async function renderWav(project: Project, segments: Segment[]): Promise<ArrayBuffer> {
  const seconds = segmentsSeconds(segments, project.tempo) + TAIL_SECONDS;
  const context = new OfflineAudioContext(2, Math.ceil(seconds * EXPORT_RATE), EXPORT_RATE);
  const machine = new DrumMachine(context, project);
  await machine.loadSamples();
  let start = 0;
  for (const { block } of segments) {
    for (const hit of blockHits(block)) {
      machine.strike(hit, ticksToSeconds(start + hit.tick, project.tempo));
    }
    start += blockTicks(block);
  }
  const audio = await context.startRendering();
  return toWav([audio.getChannelData(0), audio.getChannelData(1)], EXPORT_RATE);
}
