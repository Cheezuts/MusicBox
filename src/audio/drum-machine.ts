import { DRUMS } from '../core/drums.ts';
import type { DrumId, KitId, Project, Sample } from '../core/types.ts';
import { acousticTake, decodeBase64, loadAcoustic } from './acoustic.ts';
import { renderDrum } from './synth.ts';

export interface Strike {
  drum: DrumId;
  velocity: number;
  level: number;
  flam: boolean;
  kit: KitId | null;
}

const FLAM_SECONDS = 0.028;
const REVERB_SECONDS = 1.4;

interface Playing {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

interface Sound {
  buffer: AudioBuffer;
  rate: number;
  gain: number;
  cut: number;
}

/** Joue des frappes sur n'importe quel contexte audio : lecture en direct comme rendu hors ligne. */
export class DrumMachine {
  private readonly context: BaseAudioContext;
  private readonly master: GainNode;
  private readonly reverb: ConvolverNode;
  private readonly synthesized = new Map<string, AudioBuffer>();
  private readonly samples = new Map<string, AudioBuffer>();
  private readonly playing = new Set<Playing>();
  private openHat: Playing | null = null;
  private project: Project;

  constructor(context: BaseAudioContext, project: Project) {
    this.context = context;
    this.project = project;
    this.master = context.createGain();
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.ratio.value = 6;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.12;
    this.reverb = context.createConvolver();
    this.reverb.buffer = this.roomImpulse();
    this.reverb.connect(this.master);
    this.master.connect(limiter).connect(context.destination);
    this.master.gain.value = this.masterLevel();
  }

  private masterLevel(): number {
    return (this.project.volume / 100) ** 1.5 * 0.9;
  }

  update(project: Project): void {
    this.project = project;
    this.master.gain.setTargetAtTime(this.masterLevel(), this.context.currentTime, 0.02);
  }

  /** Décode les sons importés du projet ; renvoie les éléments dont le fichier est illisible. */
  async loadSamples(): Promise<DrumId[]> {
    const failed: DrumId[] = [];
    if (this.usesAcoustic()) await loadAcoustic().catch(() => undefined);
    await Promise.all(
      DRUMS.map(async ({ id }) => {
        const sample = this.project.sounds[id].sample;
        if (sample && !(await this.canPlay(sample))) failed.push(id);
      }),
    );
    return failed;
  }

  private usesAcoustic(): boolean {
    const { kit, blocks } = this.project;
    return (
      kit === 'acoustic' || blocks.some((block) => block.tracks.some((track) => track.kit === 'acoustic'))
    );
  }

  async canPlay(sample: Sample): Promise<boolean> {
    if (this.samples.has(sample.data)) return true;
    try {
      this.samples.set(sample.data, await this.context.decodeAudioData(decodeBase64(sample.data)));
      return true;
    } catch {
      return false;
    }
  }

  strike({ drum, velocity, level, flam, kit }: Strike, time: number): void {
    if (flam) {
      this.playOnce(
        drum,
        velocity * 0.45,
        level,
        kit,
        Math.max(this.context.currentTime, time - FLAM_SECONDS),
      );
    }
    this.playOnce(drum, velocity, level, kit, time);
  }

  click(time: number, accent: boolean): void {
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.frequency.value = accent ? 1760 : 1175;
    gain.gain.setValueAtTime(accent ? 0.35 : 0.22, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.05);
    oscillator.connect(gain).connect(this.master);
    oscillator.start(time);
    oscillator.stop(time + 0.06);
    const playing = { source: oscillator as unknown as AudioBufferSourceNode, gain };
    this.track(playing);
  }

  silence(): void {
    const now = this.context.currentTime;
    for (const { source, gain } of this.playing) {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.015);
      source.stop(now + 0.1);
    }
    this.openHat = null;
  }

  private track(playing: Playing): void {
    this.playing.add(playing);
    playing.source.onended = () => {
      this.playing.delete(playing);
      playing.gain.disconnect();
    };
  }

  private soundFor(drum: DrumId, velocity: number, kit: KitId | null): Sound {
    const sample = this.project.sounds[drum].sample;
    const imported = kit === null && sample ? this.samples.get(sample.data) : undefined;
    if (imported) return { buffer: imported, rate: 1, gain: 1, cut: 0 };
    const chosen = kit ?? this.project.kit;
    if (chosen === 'acoustic') {
      const take = acousticTake(drum, velocity);
      if (take) return take;
    }
    // Le kit Studio dépanne tant que les prises acoustiques ne sont pas chargées.
    const kitId = chosen === 'acoustic' ? 'default' : chosen;
    const key = `${kitId}/${drum}`;
    let buffer = this.synthesized.get(key);
    if (!buffer) {
      const data = renderDrum(kitId, drum, this.context.sampleRate);
      buffer = this.context.createBuffer(1, data.length, this.context.sampleRate);
      buffer.copyToChannel(data, 0);
      this.synthesized.set(key, buffer);
    }
    return { buffer, rate: 1, gain: 1, cut: 0 };
  }

  private playOnce(drum: DrumId, velocity: number, level: number, kit: KitId | null, time: number): void {
    const sound = this.project.sounds[drum];
    const { buffer, rate, gain: trim, cut } = this.soundFor(drum, velocity, kit);
    const volume = velocity ** 1.4 * level * (sound.volume / 80) * trim;
    if (volume <= 0) return;

    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate * 2 ** (sound.tune / 12);

    const gain = this.context.createGain();
    gain.gain.setValueAtTime(volume, time);
    if (sound.decay < 100 || cut > 0) {
      const audible = ((cut || buffer.duration) * sound.decay) / 100;
      gain.gain.setTargetAtTime(0, time + audible * 0.25, audible * 0.25);
    }

    const panner = this.context.createStereoPanner();
    panner.pan.value = sound.pan / 100;
    source.connect(gain).connect(panner).connect(this.master);
    if (sound.reverb > 0) {
      const send = this.context.createGain();
      send.gain.value = sound.reverb / 100;
      panner.connect(send).connect(this.reverb);
    }

    const playing = { source, gain };
    if (drum === 'hihat-closed' || drum === 'hihat-open') {
      this.openHat?.gain.gain.setTargetAtTime(0, time, 0.012);
      this.openHat = drum === 'hihat-open' ? playing : null;
    }
    this.track(playing);
    source.start(time);
  }

  private roomImpulse(): AudioBuffer {
    const rate = this.context.sampleRate;
    const length = Math.round(REVERB_SECONDS * rate);
    const impulse = this.context.createBuffer(2, length, rate);
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp((-6 * i) / length);
      }
    }
    return impulse;
  }
}
