import { addTrack, makeNote, makeTrack } from './block.ts';
import { PPQ } from './time.ts';
import type { Block, DrumId, Note } from './types.ts';

/**
 * Une ligne par élément, un caractère par case :
 * x frappe, X accent, o ghost note, f flam, r roulement, . silence. Les espaces sont ignorés.
 */
export interface Groove {
  id: string;
  name: string;
  style: string;
  tempo: number;
  step: number;
  beats?: number;
  beatUnit?: Block['beatUnit'];
  swing?: number;
  swingUnit?: Block['swingUnit'];
  rows: Partial<Record<DrumId, string>>;
}

const SIXTEENTH = PPQ / 4;
const TRIPLET = PPQ / 3;

export const GROOVES: readonly Groove[] = [
  {
    id: 'rock',
    name: 'Rock de base',
    style: 'Rock',
    tempo: 120,
    step: SIXTEENTH,
    rows: {
      'hihat-closed': 'X.x. X.x. X.x. X.x.',
      snare: '.... X... .... X...',
      kick: 'X... .... x.x. ....',
    },
  },
  {
    id: 'rock-refrain',
    name: 'Rock refrain',
    style: 'Rock',
    tempo: 120,
    step: SIXTEENTH,
    rows: {
      crash: 'X... .... .... ....',
      ride: '..x. x.x. x.x. x.x.',
      snare: '.... X... .... X...',
      kick: 'X.x. .... x.x. ..x.',
    },
  },
  {
    id: 'rock-fill',
    name: 'Break de toms',
    style: 'Rock',
    tempo: 120,
    step: SIXTEENTH,
    rows: {
      'hihat-closed': 'x.x. .... .... ....',
      snare: '.... Xxxx .... ....',
      'tom-high': '.... .... Xxx. ....',
      'tom-low': '.... .... ...x Xx..',
      'tom-floor': '.... .... .... ..XX',
      kick: 'X... x... x... x...',
    },
  },
  {
    id: 'metal',
    name: 'Double pédale',
    style: 'Metal',
    tempo: 160,
    step: SIXTEENTH,
    rows: {
      crash: 'X... .... .... ....',
      ride: '.... X... X... X...',
      snare: '.... X... .... X...',
      kick: 'xxxx xxxx xxxx xxxx',
    },
  },
  {
    id: 'funk',
    name: 'Funk',
    style: 'Funk',
    tempo: 100,
    step: SIXTEENTH,
    rows: { 'hihat-closed': 'XxxxXxxxXxxxXxxx', snare: '.... X..o .o.. X..o', kick: 'X.x. .... ..x. .x..' },
  },
  {
    id: 'funk-ghost',
    name: 'Funk ghost notes',
    style: 'Funk',
    tempo: 94,
    step: SIXTEENTH,
    rows: {
      'hihat-closed': 'x.x. x.x. x.x. x...',
      'hihat-open': '.... .... .... ..x.',
      snare: '.o.o X.oo .o.o X.o.',
      kick: 'X..x ..x. ..x. ....',
    },
  },
  {
    id: 'hiphop',
    name: 'Boom bap',
    style: 'Hip-hop',
    tempo: 90,
    step: SIXTEENTH,
    swing: 45,
    swingUnit: 'sixteenth',
    rows: {
      'hihat-closed': 'x.x. x.x. x.x. x.x.',
      snare: '.... X... .... X...',
      kick: 'X..x ...x ..x. ....',
    },
  },
  {
    id: 'breakbeat',
    name: 'Breakbeat',
    style: 'Électro',
    tempo: 136,
    step: SIXTEENTH,
    rows: { ride: 'x.x. x.x. x.x. x.x.', snare: '.... X..o .o.. X..o', kick: 'X.x. .... ..xx ....' },
  },
  {
    id: 'house',
    name: 'House',
    style: 'Électro',
    tempo: 124,
    step: SIXTEENTH,
    rows: {
      'hihat-open': '..x. ..x. ..x. ..x.',
      'hihat-closed': 'x... x... x... x..x',
      snare: '.... x... .... x...',
      kick: 'X... X... X... X...',
    },
  },
  {
    id: 'jazz',
    name: 'Swing',
    style: 'Jazz',
    tempo: 140,
    step: TRIPLET,
    rows: {
      ride: 'x.. X.x x.. X.x',
      'hihat-closed': '... x.. ... x..',
      snare: '... ..o ... ...',
      kick: 'o.. o.. o.. o..',
    },
  },
  {
    id: 'shuffle',
    name: 'Blues shuffle',
    style: 'Blues',
    tempo: 110,
    step: TRIPLET,
    rows: { 'hihat-closed': 'x.x x.x x.x x.x', snare: '..o X.o ..o X.o', kick: 'X.. ..x x.. ...' },
  },
  {
    id: 'bossa',
    name: 'Bossa nova',
    style: 'Latin',
    tempo: 130,
    step: SIXTEENTH,
    rows: {
      'hihat-closed': 'x.x. x.x. x.x. x.x.',
      snare: 'x..x ..x. ..x. .x..',
      kick: 'X..x x..x x..x x..x',
    },
  },
  {
    id: 'samba',
    name: 'Samba',
    style: 'Latin',
    tempo: 104,
    step: SIXTEENTH,
    rows: {
      'hihat-closed': '..x. ..x. ..x. ..x.',
      snare: 'X.xx .xX. x.xx .xX.',
      kick: 'x..X x..X x..X x..X',
    },
  },
  {
    id: 'reggae',
    name: 'One drop',
    style: 'Reggae',
    tempo: 76,
    step: SIXTEENTH,
    swing: 30,
    swingUnit: 'sixteenth',
    rows: {
      'hihat-closed': 'x.X. x.X. x.X. x.X.',
      snare: '.... .... X... ....',
      kick: '.... .... X... ....',
    },
  },
  {
    id: 'waltz',
    name: 'Valse',
    style: 'Trois temps',
    tempo: 100,
    step: SIXTEENTH,
    beats: 3,
    rows: { ride: 'X... x.x. x.x.', snare: '.... x... x...', kick: 'X... .... ....' },
  },
  {
    id: 'ballad-6-8',
    name: 'Ballade 6/8',
    style: 'En croches',
    tempo: 90,
    step: SIXTEENTH,
    beats: 6,
    beatUnit: 8,
    rows: { 'hihat-closed': 'X.x.x. x.x.x.', snare: '...... X.....', kick: 'X..... ....x.' },
  },
  {
    id: 'blues-12-8',
    name: 'Blues lent 12/8',
    style: 'En croches',
    tempo: 90,
    step: SIXTEENTH,
    beats: 12,
    beatUnit: 8,
    rows: {
      ride: 'X.x.x. X.x.x. X.x.x. X.x.x.',
      snare: '...... X..... ...... X.....',
      kick: 'X..... ....x. X..... ......',
    },
  },
  {
    id: 'rock-7-8',
    name: 'Rock 7/8',
    style: 'En croches',
    tempo: 130,
    step: SIXTEENTH,
    beats: 7,
    beatUnit: 8,
    rows: { 'hihat-closed': 'X.x. X.x. X.x.x.', snare: '.... X... ....X.', kick: 'X... .... X.x...' },
  },
];

const SYMBOLS: Record<string, (step: number) => Partial<Note>> = {
  x: () => ({}),
  X: () => ({ dynamic: 'accent' }),
  o: () => ({ dynamic: 'ghost' }),
  f: () => ({ flam: true }),
  r: (step) => ({ roll: step }),
};

export const parseRow = (row: string, step: number): Note[] =>
  [...row.replaceAll(' ', '')].flatMap((symbol, index) =>
    symbol in SYMBOLS ? [makeNote(index * step, SYMBOLS[symbol](step))] : [],
  );

/** Remplace le contenu du bloc par le groove, sans toucher à son identité (nom, couleur, id). */
export function applyGroove(block: Block, groove: Groove): Block {
  const empty: Block = {
    ...block,
    bars: 1,
    beats: groove.beats ?? 4,
    beatUnit: groove.beatUnit ?? 4,
    swing: groove.swing ?? 0,
    swingUnit: groove.swingUnit ?? 'eighth',
    tracks: [],
  };
  return Object.entries(groove.rows).reduce(
    (result, [drum, row]) => addTrack(result, makeTrack(drum as DrumId, parseRow(row, groove.step))),
    empty,
  );
}
