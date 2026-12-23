import { blockHits, songSegments, ticksToSeconds, type Segment } from '../core/schedule.ts';
import { barTicks, blockTicks, nextPulse, pulses } from '../core/time.ts';
import type { DrumId } from '../core/types.ts';
import type { Store } from '../state/store.ts';
import { getEngine } from './engine.ts';

export type PlayerStatus = 'stopped' | 'playing' | 'paused';

export interface Position {
  blockId: string;
  itemId: string;
  tick: number;
}

interface Slice extends Position {
  segmentIndex: number;
  time: number;
  secondsPerTick: number;
}

const SLICE_TICKS = 20;
const PUMP_MS = 25;
const LOOKAHEAD = 0.14;
/** Les minuteries sont ralenties à ~1 s en arrière-plan : on programme plus loin. */
const HIDDEN_LOOKAHEAD = 1.8;
const START_DELAY = 0.06;

/**
 * Programme les frappes à l'avance sur l'horloge audio. Le projet est relu à chaque tranche :
 * notes, tempo et volumes modifiés pendant la lecture s'entendent immédiatement.
 */
export class Player {
  status: PlayerStatus = 'stopped';
  onStatus: (status: PlayerStatus) => void = () => {};
  private readonly store: Store;
  private timer = 0;
  private time = 0;
  private tick = 0;
  private segmentIndex = 0;
  /** Bloc du morceau et répétition où reprendre : reste juste si le morceau change pendant la pause. */
  private pausedAt = { itemId: '', repetition: 0 };
  private current: Segment | null = null;
  private endsAt: number | null = null;
  private slices: Slice[] = [];
  private strikes: { time: number; drum: DrumId }[] = [];
  private wakeLock: WakeLockSentinel | null = null;

  constructor(store: Store) {
    this.store = store;
  }

  toggle(): void {
    if (this.status === 'playing') this.pause();
    else this.play();
  }

  play(): void {
    if (this.status === 'playing') return;
    const { project, ui, prefs } = this.store.state;
    const { context, machine } = getEngine(project);
    this.segmentIndex = this.status === 'paused' ? this.resumeIndex() : this.songStart();
    this.current = this.resolveSegment();
    if (!this.current) return;
    this.tick = Math.min(ui.cursorTick, blockTicks(this.current.block) - 1);
    this.time = context.currentTime + START_DELAY;
    if (prefs.countIn) {
      const { block } = this.current;
      for (const pulse of pulses(block))
        machine.click(this.time + ticksToSeconds(pulse, project.tempo), pulse === 0);
      this.time += ticksToSeconds(barTicks(block), project.tempo);
    }
    this.endsAt = null;
    this.slices = [];
    this.strikes = [];
    this.setStatus('playing');
    this.pump();
    this.timer = window.setInterval(() => this.pump(), PUMP_MS);
    void this.keepScreenOn();
  }

  pause(): void {
    if (this.status !== 'playing') return;
    const position = this.position();
    const heardIndex = this.slices[0]?.segmentIndex ?? 0;
    this.halt();
    if (position) {
      const first = this.segments().findIndex((segment) => segment.itemId === position.itemId);
      this.pausedAt = { itemId: position.itemId, repetition: Math.max(0, heardIndex - first) };
      this.store.setUi({ cursorTick: Math.floor(position.tick), blockId: position.blockId });
    }
    this.setStatus('paused');
  }

  stop(): void {
    this.halt();
    this.segmentIndex = 0;
    this.store.setUi({ cursorTick: 0, songItemId: null });
    this.setStatus('stopped');
  }

  /** Position entendue à cet instant, ou null à l'arrêt et pendant le décompte. */
  position(): Position | null {
    if (this.status !== 'playing') return null;
    const now = this.now();
    while (this.slices.length > 1 && this.slices[1].time <= now) this.slices.shift();
    const slice = this.slices[0];
    if (!slice || slice.time > now) return null;
    return {
      blockId: slice.blockId,
      itemId: slice.itemId,
      tick: slice.tick + Math.min(SLICE_TICKS, (now - slice.time) / slice.secondsPerTick),
    };
  }

  /** Éléments frappés depuis le dernier appel, pour les animations. */
  takeStrikes(): DrumId[] {
    const now = this.now();
    const due = this.strikes.filter((strike) => strike.time <= now);
    if (due.length) this.strikes = this.strikes.filter((strike) => strike.time > now);
    return due.map((strike) => strike.drum);
  }

  private now(): number {
    const { context } = getEngine(this.store.state.project);
    return context.currentTime - (context.outputLatency || 0);
  }

  private segments(): Segment[] {
    return songSegments(this.store.state.project);
  }

  private songStart(): number {
    const { songItemId } = this.store.state.ui;
    return Math.max(
      0,
      this.segments().findIndex((segment) => segment.itemId === songItemId),
    );
  }

  private resumeIndex(): number {
    const { itemId, repetition } = this.pausedAt;
    const segments = this.segments();
    const first = segments.findIndex((segment) => segment.itemId === itemId);
    if (first < 0) return 0;
    const count = segments.filter((segment) => segment.itemId === itemId).length;
    return first + Math.min(repetition, count - 1);
  }

  private resolveSegment(): Segment | null {
    const { project, ui } = this.store.state;
    if (ui.playMode === 'song') return this.segments()[this.segmentIndex] ?? null;
    const block = project.blocks.find((candidate) => candidate.id === ui.blockId);
    return block ? { block, itemId: '' } : null;
  }

  /** Version à jour du bloc en cours de lecture, même si l'utilisateur en affiche un autre. */
  private refreshCurrent(): Segment | null {
    if (!this.current) return null;
    const { id } = this.current.block;
    const block = this.store.state.project.blocks.find((candidate) => candidate.id === id);
    return block ? { ...this.current, block } : null;
  }

  private advance(): boolean {
    const { ui } = this.store.state;
    this.tick = 0;
    if (ui.playMode === 'song') {
      this.segmentIndex++;
      if (this.segmentIndex >= this.segments().length) {
        this.segmentIndex = 0;
        if (!ui.loop) return false;
      }
    } else if (!ui.loop) {
      return false;
    }
    this.current = this.resolveSegment();
    return this.current !== null;
  }

  private pump(): void {
    const { context, machine } = getEngine(this.store.state.project);
    const now = context.currentTime;
    if (this.endsAt !== null) {
      if (now >= this.endsAt) this.stop();
      return;
    }
    // Après une mise en veille, on repart de maintenant plutôt que de rattraper le retard.
    if (this.time < now - 0.05) this.time = now + 0.02;
    const horizon = now + (document.hidden ? HIDDEN_LOOKAHEAD : LOOKAHEAD);

    while (this.time < horizon) {
      this.current = this.refreshCurrent();
      if (!this.current || this.tick >= blockTicks(this.current.block)) {
        if (!this.advance()) {
          this.endsAt = this.time;
          return;
        }
        continue;
      }
      const { block, itemId } = this.current;
      const secondsPerTick = ticksToSeconds(1, this.store.state.project.tempo);
      const end = Math.min(this.tick + SLICE_TICKS, blockTicks(block));
      const timeAt = (tick: number) => this.time + (tick - this.tick) * secondsPerTick;

      for (const hit of blockHits(block)) {
        if (hit.tick < this.tick) continue;
        if (hit.tick >= end) break;
        machine.strike(hit, timeAt(hit.tick));
        this.strikes.push({ time: timeAt(hit.tick), drum: hit.drum });
      }
      if (this.store.state.prefs.metronome) {
        const pulse = nextPulse(this.tick, block);
        if (pulse.tick < end) machine.click(timeAt(pulse.tick), pulse.first);
      }
      this.slices.push({
        segmentIndex: this.segmentIndex,
        blockId: block.id,
        itemId,
        tick: this.tick,
        time: this.time,
        secondsPerTick,
      });
      this.time = timeAt(end);
      this.tick = end;
    }
  }

  private halt(): void {
    clearInterval(this.timer);
    if (this.status === 'playing') getEngine(this.store.state.project).machine.silence();
    void this.wakeLock?.release();
    this.wakeLock = null;
  }

  private setStatus(status: PlayerStatus): void {
    this.status = status;
    this.onStatus(status);
  }

  private async keepScreenOn(): Promise<void> {
    try {
      const lock = await navigator.wakeLock?.request('screen');
      if (this.status === 'playing') this.wakeLock = lock ?? null;
      else void lock?.release();
    } catch {
      // Refusé (batterie faible, page masquée) : sans conséquence sur la lecture.
    }
  }
}
