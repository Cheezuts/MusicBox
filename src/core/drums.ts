import type { DrumId, KitId } from './types.ts';

export interface DrumInfo {
  id: DrumId;
  name: string;
  short: string;
  cymbal: boolean;
  midi: number;
  /** Touche physique (KeyboardEvent.code). */
  key: string;
}

export const DRUMS: readonly DrumInfo[] = [
  { id: 'crash', name: 'Crash', short: 'Crash', cymbal: true, midi: 49, key: 'KeyG' },
  { id: 'splash', name: 'Splash', short: 'Splash', cymbal: true, midi: 55, key: 'KeyH' },
  { id: 'ride', name: 'Ride', short: 'Ride', cymbal: true, midi: 51, key: 'KeyJ' },
  { id: 'hihat-open', name: 'Charley ouvert', short: 'Ch. ouvert', cymbal: true, midi: 46, key: 'KeyV' },
  { id: 'hihat-closed', name: 'Charley fermé', short: 'Ch. fermé', cymbal: true, midi: 42, key: 'KeyC' },
  { id: 'tom-high', name: 'Tom aigu', short: 'Tom aigu', cymbal: false, midi: 48, key: 'KeyA' },
  { id: 'tom-mid', name: 'Tom médium', short: 'Tom méd.', cymbal: false, midi: 47, key: 'KeyS' },
  { id: 'tom-low', name: 'Tom grave', short: 'Tom grave', cymbal: false, midi: 45, key: 'KeyD' },
  { id: 'tom-floor', name: 'Tom basse', short: 'Tom basse', cymbal: false, midi: 41, key: 'KeyF' },
  { id: 'snare', name: 'Caisse claire', short: 'C. claire', cymbal: false, midi: 38, key: 'KeyX' },
  { id: 'kick', name: 'Grosse caisse', short: 'Gr. caisse', cymbal: false, midi: 36, key: 'KeyZ' },
];

const byId = new Map(DRUMS.map((drum) => [drum.id, drum]));

export const drumInfo = (id: DrumId): DrumInfo => byId.get(id)!;
export const isDrumId = (value: unknown): value is DrumId => byId.has(value as DrumId);
export const drumOrder = (id: DrumId): number => DRUMS.findIndex((drum) => drum.id === id);

export const KITS: readonly { id: KitId; name: string }[] = [
  { id: 'acoustic', name: 'Acoustique' },
  { id: 'default', name: 'Studio' },
  { id: 'rock', name: 'Rock' },
  { id: 'metal', name: 'Metal' },
  { id: 'jazz', name: 'Jazz' },
  { id: 'electronic', name: 'Électro' },
];

export const isKitId = (value: unknown): value is KitId => KITS.some((kit) => kit.id === value);
