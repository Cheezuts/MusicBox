import { hitDrum } from '../audio/engine.ts';
import type { Player } from '../audio/player.ts';
import { ensureTrack, makeNote, putNote } from '../core/block.ts';
import { drumInfo, DRUMS } from '../core/drums.ts';
import { barTicks, blockTicks, gridTicks, snapNearest } from '../core/time.ts';
import type { DrumId } from '../core/types.ts';
import type { State, Store } from '../state/store.ts';
import { h } from './dom.ts';
import { draggable, vibrate } from './drag.ts';
import type { GridView } from './grid.ts';
import { icon } from './icons.ts';
import { kitSelect, soundSheet } from './sheets.ts';

/** Position et diamètre de chaque élément, en % de la largeur du kit vu du dessus. */
const LAYOUT: Record<DrumId, { x: number; y: number; size: number; layer: number }> = {
  kick: { x: 50, y: 79, size: 34, layer: 1 },
  'tom-high': { x: 37, y: 46, size: 23, layer: 2 },
  'tom-mid': { x: 62, y: 46, size: 23, layer: 2 },
  'tom-low': { x: 80, y: 63, size: 25, layer: 2 },
  'tom-floor': { x: 84, y: 91, size: 29, layer: 2 },
  snare: { x: 24, y: 71, size: 28, layer: 2 },
  'hihat-closed': { x: 12, y: 47, size: 22, layer: 3 },
  'hihat-open': { x: 13, y: 96, size: 22, layer: 3 },
  crash: { x: 20, y: 19, size: 31, layer: 4 },
  splash: { x: 50, y: 17, size: 20, layer: 4 },
  ride: { x: 81, y: 21, size: 34, layer: 4 },
};

export interface KitView {
  element: HTMLElement;
  update: (state: State, previous: State | null) => void;
  flash: (drums: DrumId[]) => void;
  hit: (drum: DrumId) => void;
}

export function createKit(store: Store, player: Player, grid: GridView): KitView {
  const pieces = new Map<DrumId, HTMLElement>();
  const bar = h('div', { class: 'kit-bar' });

  function flash(drums: DrumId[]): void {
    for (const drum of new Set(drums)) {
      const { cymbal } = drumInfo(drum);
      pieces
        .get(drum)
        ?.querySelector('i')
        ?.animate(
          cymbal
            ? [
                { transform: 'rotateX(24deg) rotateY(-14deg)', filter: 'brightness(1.6)' },
                { transform: 'rotateX(-13deg) rotateY(8deg)', offset: 0.35 },
                { transform: 'rotateX(6deg) rotateY(-3deg)', offset: 0.65 },
                { transform: 'none', filter: 'none' },
              ]
            : [
                { transform: 'scale(.93)', filter: 'brightness(1.5)' },
                { transform: 'scale(1.02)', offset: 0.4 },
                { transform: 'none', filter: 'none' },
              ],
          { duration: cymbal ? 620 : 200, easing: 'ease-out' },
        );
    }
  }

  function record(drum: DrumId): void {
    const position = player.position();
    const { block } = store;
    if (!store.state.ui.recording || !position || position.blockId !== block.id) return;
    const step = gridTicks(store.state.ui.gridId);
    const tick = snapNearest(position.tick, step, barTicks(block)) % blockTicks(block);
    const { dynamic, flam } = store.state.ui;
    store.editBlock((current) => {
      const { block: ready, track } = ensureTrack(current, drum);
      return putNote(ready, track.id, makeNote(tick, { dynamic, flam }));
    });
  }

  function hit(drum: DrumId): void {
    hitDrum(store.state.project, drum);
    flash([drum]);
    record(drum);
    if (store.state.ui.drum !== drum) store.setUi({ drum });
  }

  const stage = h(
    'div',
    { class: 'kit-stage', role: 'group', 'aria-label': 'Batterie' },
    ...DRUMS.map((drum) => {
      const { x, y, size, layer } = LAYOUT[drum.id];
      const piece = h(
        'button',
        {
          type: 'button',
          class: `piece ${drum.cymbal ? 'cymbal' : 'shell'}`,
          'data-drum': drum.id,
          style: {
            '--x': `${x}%`,
            '--y': `${y / 1.12}%`,
            '--size': `${size}%`,
            '--color': `var(--${drum.id})`,
            'z-index': String(layer),
          },
        },
        h('i'),
        h('span', {}, drum.short, h('kbd', {}, drum.key.slice(3))),
      );
      piece.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        vibrate(10);
        hit(drum.id);
      });
      piece.addEventListener('click', (event) => event.detail === 0 && hit(drum.id));
      draggable(piece, {
        touch: 'hold',
        ghost: () => ({ label: drum.name, color: `var(--${drum.id})` }),
        move: (dragX, dragY) => grid.dropTarget.move(dragX, dragY, drum.id),
        drop: (dragX, dragY) => grid.dropTarget.drop(dragX, dragY, drum.id),
        end: () => grid.dropTarget.end(),
      });
      pieces.set(drum.id, piece);
      return piece;
    }),
  );

  // Affiche la lettre réellement gravée sur la touche (AZERTY, QWERTY…), si le navigateur la connaît.
  const { keyboard } = navigator as Navigator & {
    keyboard?: { getLayoutMap(): Promise<Map<string, string>> };
  };
  void keyboard
    ?.getLayoutMap()
    .then((layout) => {
      for (const drum of DRUMS) {
        const letter = layout.get(drum.key);
        if (letter) pieces.get(drum.id)!.querySelector('kbd')!.textContent = letter.toUpperCase();
      }
    })
    .catch(() => undefined);

  function toggleRecording(): void {
    if (store.state.ui.recording) {
      store.setUi({ recording: false });
      return;
    }
    // L'arrêt désarme l'enregistrement : il doit précéder l'activation.
    if (store.state.ui.playMode === 'song') player.stop();
    store.setUi({ recording: true, playMode: 'block', loop: true });
    player.play();
  }

  return {
    element: h(
      'section',
      { class: 'view kit-view', 'aria-label': 'Batterie' },
      bar,
      h('div', { class: 'kit-floor' }, stage),
    ),
    update(state, previous) {
      const { recording, drum } = state.ui;
      if (
        previous &&
        previous.project.kit === state.project.kit &&
        previous.ui.recording === recording &&
        previous.ui.drum === drum
      )
        return;
      bar.replaceChildren(
        kitSelect(store),
        h(
          'button',
          {
            type: 'button',
            class: 'btn record',
            'aria-pressed': String(recording),
            onClick: toggleRecording,
          },
          icon('record'),
          h('span', {}, recording ? 'Enregistre…' : 'Enregistrer'),
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'btn',
            'aria-label': `Régler le son : ${drumInfo(drum).name}`,
            onClick: () => soundSheet(store, drum),
          },
          icon('sound'),
          h('span', {}, drumInfo(drum).short),
        ),
      );
    },
    flash,
    hit,
  };
}
