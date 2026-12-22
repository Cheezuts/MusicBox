import type { Player, PlayerStatus, Position } from '../audio/player.ts';
import { barTicks, blockTicks, cellEnd, cellIndex, cellsPerBar, gridTicks, snapFloor } from '../core/time.ts';
import type { State, Store } from '../state/store.ts';
import { h, iconButton, segmented, toast } from './dom.ts';
import { icon } from './icons.ts';
import { tempoSheet } from './sheets.ts';

export interface TransportView {
  element: HTMLElement;
  update: (state: State, previous: State | null) => void;
  status: (status: PlayerStatus) => void;
  playhead: (position: Position | null) => void;
}

/** Déplace le curseur d'une case, en respectant les mesures incomplètes. */
export function stepCursor(store: Store, direction: -1 | 1): void {
  const { block } = store;
  const step = gridTicks(store.state.ui.gridId);
  const bar = barTicks(block);
  const total = blockTicks(block);
  const current = snapFloor(store.state.ui.cursorTick, step, bar);
  const next =
    direction > 0 ? cellEnd(current, step, bar) % total : snapFloor((current - 1 + total) % total, step, bar);
  store.setUi({ cursorTick: next });
}

export function createTransport(store: Store, player: Player): TransportView {
  const mode = h('div', { class: 'mode' });
  const counter = h('output', { class: 'counter', 'aria-label': 'Position dans le bloc' });
  const play = h(
    'button',
    { type: 'button', class: 'play', 'aria-label': 'Lecture', onClick: () => start() },
    icon('play'),
  );
  const stop = iconButton('stop', 'Arrêter et revenir au début', () => player.stop());
  const loop = iconButton('loop', 'Lecture en boucle', () => store.setUi({ loop: !store.state.ui.loop }));
  const tempo = h('button', {
    type: 'button',
    class: 'tempo',
    'aria-label': 'Tempo et volume',
    onClick: () => tempoSheet(store),
  });
  let shown = '';

  function start(): void {
    const { project, ui } = store.state;
    if (ui.playMode === 'song' && !project.song.length) {
      toast('Le morceau est vide.', { label: 'Composer', run: () => store.setUi({ view: 'song' }) });
      return;
    }
    player.toggle();
  }

  function count(tick: number, block = store.block): void {
    const step = gridTicks(store.state.ui.gridId);
    const text = `${cellIndex(tick, step, block) + 1}/${cellsPerBar(block, step) * block.bars}`;
    if (text === shown) return;
    shown = text;
    counter.textContent = text;
  }

  return {
    element: h(
      'div',
      { class: 'transport', role: 'group', 'aria-label': 'Lecture' },
      mode,
      h(
        'div',
        { class: 'position' },
        iconButton('prev', 'Case précédente', () => stepCursor(store, -1)),
        counter,
        iconButton('next', 'Case suivante', () => stepCursor(store, 1)),
      ),
      h('div', { class: 'buttons' }, stop, play, loop),
      tempo,
    ),
    update(state, previous) {
      const { ui, project } = state;
      if (!previous || ui.playMode !== previous.ui.playMode) {
        mode.replaceChildren(
          segmented(
            'Lire',
            [
              { id: 'block', name: 'Bloc' },
              { id: 'song', name: 'Morceau' },
            ],
            ui.playMode,
            (playMode) => {
              const wasPlaying =
                player.status === 'playing' && (playMode === 'block' || store.state.project.song.length > 0);
              player.stop();
              store.setUi({ playMode });
              if (wasPlaying) player.play();
            },
          ),
        );
      }
      loop.setAttribute('aria-pressed', String(ui.loop));
      if (!previous || project.tempo !== previous.project.tempo) {
        tempo.replaceChildren(h('b', {}, String(project.tempo)), h('span', {}, 'BPM'));
      }
      if (player.status !== 'playing') count(ui.cursorTick);
    },
    status(status) {
      const playing = status === 'playing';
      play.replaceChildren(icon(playing ? 'pause' : 'play'));
      play.setAttribute('aria-label', playing ? 'Pause' : 'Lecture');
      play.classList.toggle('active', playing);
      if (!playing) count(store.state.ui.cursorTick);
    },
    playhead(position) {
      const block = store.state.project.blocks.find((candidate) => candidate.id === position?.blockId);
      if (position && block) count(Math.min(position.tick, blockTicks(block) - 1), block);
    },
  };
}
