import type { Clip, Region } from '../core/block.ts';
import type { Block, Dynamic, DrumId, Project } from '../core/types.ts';

export type View = 'grid' | 'kit' | 'song';
export type Theme = 'auto' | 'dark' | 'light';
export type Accent = 'brass' | 'coral' | 'aqua' | 'rose';

export interface Ui {
  view: View;
  blockId: string;
  gridId: string;
  cursorTick: number;
  cursorTrack: number;
  dynamic: Dynamic;
  flam: boolean;
  roll: boolean;
  selecting: boolean;
  region: Region | null;
  clip: Clip | null;
  wholeBar: boolean;
  playMode: 'block' | 'song';
  loop: boolean;
  recording: boolean;
  drum: DrumId;
  songItemId: string | null;
}

export interface Prefs {
  theme: Theme;
  accent: Accent;
  metronome: boolean;
  countIn: boolean;
  haptics: boolean;
}

export interface State {
  project: Project;
  ui: Ui;
  prefs: Prefs;
}

const PREFS_KEY = 'musicbox:prefs';
const HISTORY_LIMIT = 100;
const COALESCE_MS = 900;

const DEFAULT_PREFS: Prefs = {
  theme: 'auto',
  accent: 'brass',
  metronome: false,
  countIn: false,
  haptics: true,
};

function readPrefs(): Prefs {
  try {
    return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') };
  } catch {
    return DEFAULT_PREFS;
  }
}

const initialUi = (project: Project): Ui => ({
  view: 'grid',
  blockId: project.blocks[0].id,
  gridId: 'sixteenth',
  cursorTick: 0,
  cursorTrack: 0,
  dynamic: 'normal',
  flam: false,
  roll: false,
  selecting: false,
  region: null,
  clip: null,
  wholeBar: false,
  playMode: 'block',
  loop: true,
  recording: false,
  drum: 'snare',
  songItemId: null,
});

type Listener = (state: State, previous: State) => void;

export class Store {
  state: State;
  private past: Project[] = [];
  private future: Project[] = [];
  private lastEdit = { key: '', at: 0 };
  private readonly listeners: Listener[] = [];

  constructor(project: Project) {
    this.state = { project, ui: initialUi(project), prefs: readPrefs() };
  }

  subscribe(listener: Listener): void {
    this.listeners.push(listener);
  }

  get block(): Block {
    const { project, ui } = this.state;
    return project.blocks.find((block) => block.id === ui.blockId) ?? project.blocks[0];
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /**
   * Modifie le projet et l'ajoute à l'historique. Des modifications rapprochées de même `key`
   * (un curseur qu'on fait glisser, un tracé de notes) ne forment qu'une seule étape.
   */
  edit(change: (project: Project) => Project, key = ''): void {
    const { project } = this.state;
    const next = change(project);
    if (next === project) return;
    const now = Date.now();
    const sameEdit = key !== '' && key === this.lastEdit.key && now - this.lastEdit.at < COALESCE_MS;
    if (!sameEdit) this.past = [...this.past.slice(1 - HISTORY_LIMIT), project];
    this.future = [];
    this.lastEdit = { key, at: now };
    this.replace({ ...next, updatedAt: now });
  }

  editBlock(change: (block: Block) => Block, key = '', blockId = this.block.id): void {
    this.edit((project) => {
      const before = project.blocks.find((block) => block.id === blockId);
      const after = before && change(before);
      if (!after || after === before) return project;
      return { ...project, blocks: project.blocks.map((block) => (block === before ? after : block)) };
    }, key);
  }

  undo(): void {
    const previous = this.past.pop();
    if (!previous) return;
    this.future.push(this.state.project);
    this.lastEdit.key = '';
    this.replace(previous);
  }

  redo(): void {
    const next = this.future.pop();
    if (!next) return;
    this.past.push(this.state.project);
    this.lastEdit.key = '';
    this.replace(next);
  }

  /** Ouvre un autre projet : l'historique et l'état d'édition repartent de zéro. */
  open(project: Project): void {
    this.past = [];
    this.future = [];
    const { gridId, loop } = this.state.ui;
    this.set({ ...this.state, project, ui: { ...initialUi(project), gridId, loop } });
  }

  setUi(patch: Partial<Ui>): void {
    this.set({ ...this.state, ui: { ...this.state.ui, ...patch } });
  }

  setPrefs(patch: Partial<Prefs>): void {
    const prefs = { ...this.state.prefs, ...patch };
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Stockage indisponible : la préférence vaut pour cette session.
    }
    this.set({ ...this.state, prefs });
  }

  private replace(project: Project): void {
    const { ui } = this.state;
    const exists = project.blocks.some((block) => block.id === ui.blockId);
    this.set({
      ...this.state,
      project,
      ui: exists ? ui : { ...ui, blockId: project.blocks[0].id, cursorTick: 0, region: null },
    });
  }

  private set(next: State): void {
    const previous = this.state;
    this.state = next;
    for (const listener of this.listeners) listener(next, previous);
  }
}
