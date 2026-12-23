export type DrumId =
  | 'kick'
  | 'snare'
  | 'hihat-closed'
  | 'hihat-open'
  | 'crash'
  | 'ride'
  | 'splash'
  | 'tom-high'
  | 'tom-mid'
  | 'tom-low'
  | 'tom-floor';

export type KitId = 'acoustic' | 'default' | 'rock' | 'metal' | 'jazz' | 'electronic';

export type Dynamic = 'normal' | 'accent' | 'ghost';

export interface Note {
  /** Position depuis le début du bloc, en ticks (480 par noire). */
  tick: number;
  dynamic: Dynamic;
  flam: boolean;
  /** Durée du roulement en ticks ; 0 = frappe simple. */
  roll: number;
}

export interface Track {
  id: string;
  drum: DrumId;
  /** Vide = nom par défaut de l'élément. */
  name: string;
  volume: number;
  muted: boolean;
  solo: boolean;
  /** Kit propre à cette piste ; null = kit du projet. */
  kit: KitId | null;
  notes: Note[];
}

/** 4 = noire, 8 = croche. */
export type BeatUnit = 4 | 8;

export interface Block {
  id: string;
  name: string;
  color: number;
  bars: number;
  /** Chiffrage de la mesure : `beats` / `beatUnit`, par exemple 6/8. */
  beats: number;
  beatUnit: BeatUnit;
  /** 0 = binaire, 100 = swing maximal. */
  swing: number;
  swingUnit: 'eighth' | 'sixteenth';
  tracks: Track[];
}

export interface SongItem {
  id: string;
  blockId: string;
  repeat: number;
}

export interface Sample {
  name: string;
  /** Contenu du fichier audio en base64. */
  data: string;
}

export interface DrumSound {
  volume: number;
  pan: number;
  tune: number;
  decay: number;
  reverb: number;
  sample: Sample | null;
}

export interface Project {
  version: 2;
  id: string;
  name: string;
  updatedAt: number;
  tempo: number;
  volume: number;
  kit: KitId;
  sounds: Record<DrumId, DrumSound>;
  blocks: Block[];
  song: SongItem[];
}
