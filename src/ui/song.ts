import type { Player, Position } from '../audio/player.ts';
import { MAX_REPEAT } from '../core/project.ts';
import { segmentsSeconds, songSegments } from '../core/schedule.ts';
import { blockTicks, formatDuration, meterName } from '../core/time.ts';
import type { SongItem } from '../core/types.ts';
import type { State, Store } from '../state/store.ts';
import { button, h, iconButton, toast } from './dom.ts';
import { draggable } from './drag.ts';
import { preview } from './preview.ts';
import { appendToSong, blockSheet, duplicateBlock, newBlock, selectBlock } from './sheets.ts';

export interface SongView {
  element: HTMLElement;
  update: (state: State, previous: State | null) => void;
  playhead: (position: Position | null) => void;
}

export function createSong(store: Store, player: Player): SongView {
  const library = h('div', { class: 'library' });
  const timeline = h('ol', { class: 'timeline' });
  const summary = h('span', { class: 'summary' });
  const itemActions = h('div', { class: 'item-actions', role: 'toolbar', 'aria-label': 'Bloc sélectionné' });
  const marker = h('li', { class: 'drop-marker', 'aria-hidden': 'true' });
  const clear = button(
    'Vider',
    () => {
      store.edit((project) => ({ ...project, song: [] }));
      toast('Morceau vidé.', { label: 'Annuler', run: () => store.undo() });
    },
    { icon: 'trash' },
  );

  const items = () => [...timeline.querySelectorAll<HTMLElement>('.song-item')];

  /** Index d'insertion pour un point de l'écran, ou -1 hors de la zone. */
  function dropIndex(x: number, y: number): number {
    const zone = timeline.getBoundingClientRect();
    if (x < zone.left || x > zone.right || y < zone.top - 24 || y > zone.bottom + 24) return -1;
    const index = items().findIndex((item) => {
      const box = item.getBoundingClientRect();
      return y < box.top || (y < box.bottom && x < box.left + box.width / 2);
    });
    return index < 0 ? items().length : index;
  }

  /** Repère absolu : il n'écarte pas les blocs, donc l'index visé ne saute pas sous le doigt. */
  function showMarker(x: number, y: number): void {
    const index = dropIndex(x, y);
    marker.classList.toggle('visible', index >= 0);
    if (index < 0) return;
    const all = items();
    const zone = timeline.getBoundingClientRect();
    const box = (all[index] ?? all[all.length - 1])?.getBoundingClientRect();
    marker.style.left = `${box ? (index < all.length ? box.left - 6 : box.right + 2) - zone.left : 4}px`;
    marker.style.top = `${box ? box.top - zone.top : 4}px`;
    marker.style.height = `${box?.height ?? 64}px`;
  }

  const hideMarker = () => marker.classList.remove('visible');

  function moveItem(id: string, to: number): void {
    store.edit((project) => {
      const from = project.song.findIndex((item) => item.id === id);
      const target = to > from ? to - 1 : to;
      if (from < 0 || target === from) return project;
      const song = [...project.song];
      song.splice(target, 0, ...song.splice(from, 1));
      return { ...project, song };
    });
  }

  function changeItem(id: string, change: (item: SongItem) => SongItem): void {
    store.edit((project) => ({
      ...project,
      song: project.song.map((item) => (item.id === id ? change(item) : item)),
    }));
  }

  function renderLibrary(state: State): void {
    library.replaceChildren(
      ...state.project.blocks.map((block) => {
        const card = h(
          'div',
          {
            class: `card${block.id === state.ui.blockId ? ' current' : ''}`,
            style: { '--color': `var(--block-${block.color})` },
          },
          h(
            'button',
            {
              type: 'button',
              class: 'card-main',
              title: 'Modifier dans la grille',
              onClick: () => {
                selectBlock(store, block.id);
                store.setUi({ view: 'grid' });
              },
            },
            h('b', {}, block.name),
            preview(block),
            h('small', {}, `${block.bars} mes. · ${meterName(block)}`),
          ),
          iconButton('plus', `Ajouter ${block.name} au morceau`, () => appendToSong(store, block.id)),
          iconButton('copy', `Cloner ${block.name}`, () => duplicateBlock(store, block.id)),
          iconButton('more', `Réglages de ${block.name}`, () => blockSheet(store, block.id)),
        );
        draggable(card, {
          touch: 'hold',
          ghost: () => ({ label: block.name, color: `var(--block-${block.color})` }),
          move: showMarker,
          drop: (x, y) => {
            const index = dropIndex(x, y);
            if (index >= 0) appendToSong(store, block.id, index);
          },
          end: hideMarker,
        });
        return card;
      }),
      button(
        'Nouveau bloc',
        () => {
          newBlock(store);
          store.setUi({ view: 'grid' });
        },
        { icon: 'plus', class: 'new-card' },
      ),
    );
  }

  function renderTimeline(state: State): void {
    const { blocks, song } = state.project;
    timeline.replaceChildren(
      ...song.map((item, index) => {
        const block = blocks.find((candidate) => candidate.id === item.blockId)!;
        const selected = item.id === state.ui.songItemId;
        const element = h(
          'li',
          {
            class: 'song-item',
            'data-item': item.id,
            style: {
              '--color': `var(--block-${block.color})`,
              '--span': String((blockTicks(block) * item.repeat) / 1920),
            },
          },
          h(
            'button',
            {
              type: 'button',
              'aria-pressed': String(selected),
              'aria-label': `${index + 1}. ${block.name}, joué ${item.repeat} fois`,
              onClick: () => store.setUi({ songItemId: selected ? null : item.id }),
            },
            h('b', {}, block.name),
            preview(block),
            item.repeat > 1 && h('em', {}, `×${item.repeat}`),
          ),
        );
        draggable(element, {
          touch: 'hold',
          ghost: () => ({ label: block.name, color: `var(--block-${block.color})` }),
          move: showMarker,
          drop: (x, y) => {
            const target = dropIndex(x, y);
            if (target >= 0) moveItem(item.id, target);
          },
          end: hideMarker,
        });
        return element;
      }),
      ...(song.length
        ? []
        : [
            h(
              'li',
              { class: 'empty' },
              'Touchez + sur un bloc, ou glissez-le ici, pour composer votre morceau.',
            ),
          ]),
      marker,
    );
    const segments = songSegments(state.project);
    const bars = segments.reduce((sum, { block }) => sum + block.bars, 0);
    summary.textContent = bars
      ? `${bars} mesures · ${formatDuration(segmentsSeconds(segments, state.project.tempo))}`
      : '';
    clear.hidden = song.length === 0;
  }

  function renderActions(state: State): void {
    const index = state.project.song.findIndex((item) => item.id === state.ui.songItemId);
    const item = state.project.song[index];
    itemActions.hidden = !item;
    if (!item) return itemActions.replaceChildren();
    const repeat = (delta: number) => () =>
      changeItem(item.id, (current) => ({
        ...current,
        repeat: Math.min(MAX_REPEAT, Math.max(1, current.repeat + delta)),
      }));
    itemActions.replaceChildren(
      h(
        'div',
        { class: 'stepper' },
        iconButton('minus', 'Jouer une fois de moins', repeat(-1)),
        h('output', {}, `×${item.repeat}`),
        iconButton('plus', 'Jouer une fois de plus', repeat(1)),
      ),
      iconButton('prev', 'Avancer dans le morceau', () => index > 0 && moveItem(item.id, index - 1)),
      iconButton(
        'next',
        'Reculer dans le morceau',
        () => index < state.project.song.length - 1 && moveItem(item.id, index + 2),
      ),
      iconButton('play', 'Lire à partir d’ici', () => {
        const songItemId = item.id;
        player.stop();
        store.setUi({ playMode: 'song', songItemId });
        player.play();
      }),
      iconButton('edit', 'Modifier le bloc', () => {
        selectBlock(store, item.blockId);
        store.setUi({ view: 'grid' });
      }),
      iconButton('copy', 'Cloner', () => appendToSong(store, item.blockId, index + 1)),
      iconButton('trash', 'Retirer du morceau', () => {
        store.edit((project) => ({ ...project, song: project.song.filter((other) => other.id !== item.id) }));
        store.setUi({ songItemId: null });
      }),
    );
  }

  let playing = '';

  return {
    element: h(
      'section',
      { class: 'view song-view', 'aria-label': 'Morceau' },
      h('div', { class: 'song-library' }, h('h2', {}, 'Blocs'), library),
      h(
        'div',
        { class: 'song-arrangement' },
        h('header', {}, h('h2', {}, 'Morceau'), summary, clear),
        timeline,
        itemActions,
      ),
    ),
    update(state, previous) {
      const projectChanged = !previous || state.project !== previous.project;
      const uiChanged = !previous || state.ui.songItemId !== previous.ui.songItemId;
      if (projectChanged || state.ui.blockId !== previous?.ui.blockId) renderLibrary(state);
      if (projectChanged || uiChanged) {
        renderTimeline(state);
        renderActions(state);
        playing = '';
      }
    },
    playhead(position) {
      const itemId = position?.itemId ?? '';
      if (itemId === playing) return;
      playing = itemId;
      for (const item of items()) item.classList.toggle('playing', item.dataset.item === itemId);
    },
  };
}
