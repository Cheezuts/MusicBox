import {
  clearBar,
  clearRegion,
  copyRegion,
  editTrack,
  ensureTrack,
  extractBar,
  insertBar,
  makeNote,
  MAX_BARS,
  moveNote,
  pasteClip,
  putNote,
  removeBar,
  removeNote,
} from '../core/block.ts';
import { drumInfo, DRUMS } from '../core/drums.ts';
import {
  barTicks,
  blockTicks,
  cellEnd,
  cellsPerBar,
  gridTicks,
  GRID_VALUES,
  longestPulse,
  pulseAt,
  pulses,
  snapFloor,
  unitTicks,
} from '../core/time.ts';
import type { Block, DrumId, Note, Track } from '../core/types.ts';
import { hitDrum } from '../audio/engine.ts';
import type { Position } from '../audio/player.ts';
import type { State, Store } from '../state/store.ts';
import { button, h, iconButton, select, toast } from './dom.ts';
import { draggable, vibrate } from './drag.ts';
import { icon } from './icons.ts';
import { preview } from './preview.ts';
import { openSheet } from './sheet.ts';
import { addTrackSheet, blockSheet, grooveSheet, newBlock, selectBlock, trackSheet } from './sheets.ts';

const HOLD_MS = 220;
const TOUCH_SLOP = 9;
const FINGER_CELL = 34;
const MOUSE_CELL = 25;
const MAX_ROW = 76;
/** Règle et bouton d'ajout de piste, à garder visibles sous les lignes. */
const GRID_CHROME = 86;

interface Spot {
  trackIndex: number;
  track: Track;
  tick: number;
  note: Note | undefined;
}

type Gesture = 'paint' | 'erase' | 'move' | 'select';

export interface GridView {
  element: HTMLElement;
  update: (state: State, previous: State | null) => void;
  playhead: (position: Position | null) => void;
  flash: (drums: DrumId[]) => void;
  toggleAtCursor: () => void;
  copySelection: () => void;
  pasteSelection: () => void;
  duplicateSelection: () => void;
  deleteSelection: () => void;
  dropTarget: {
    move: (x: number, y: number, drum: DrumId) => void;
    drop: (x: number, y: number, drum: DrumId) => void;
    end: () => void;
  };
}

export function createGrid(store: Store): GridView {
  const finger = matchMedia('(pointer: coarse)');
  const blocks = h('div', { class: 'block-tabs', role: 'group', 'aria-label': 'Blocs' });
  const bars = h('div', { class: 'bars', role: 'group', 'aria-label': 'Mesures' });
  const tools = h('div', { class: 'tools', role: 'toolbar', 'aria-label': 'Outils de saisie' });
  const ruler = h('div', { class: 'ruler' });
  const rows = h('div', { class: 'rows' });
  const surface = h('div', { class: 'surface' });
  const overlay = h('div', { class: 'overlay' });
  const cursor = h('div', { class: 'cursor' });
  const head = h('div', { class: 'playhead', hidden: true });
  const regionBox = h('div', { class: 'region', hidden: true });
  const target = h('div', { class: 'target', hidden: true });
  overlay.append(cursor, regionBox, target, head);
  const lanes = h('div', { class: 'lanes' }, rows, overlay, surface);
  const add = button('Ajouter une piste', () => addTrackSheet(store), { icon: 'plus', class: 'add-track' });
  const canvas = h('div', { class: 'canvas' }, ruler, lanes, add);
  const scroller = h(
    'div',
    {
      class: 'scroller',
      tabindex: 0,
      role: 'application',
      'aria-label': 'Grille du bloc. Flèches pour se déplacer, Entrée pour poser ou retirer une note.',
    },
    canvas,
  );
  const pads = h('div', { class: 'pads', role: 'group', 'aria-label': 'Éléments à glisser sur la grille' });
  const actions = h('div', { class: 'selection-actions', role: 'toolbar', 'aria-label': 'Sélection' });
  const live = h('p', { class: 'visually-hidden', 'aria-live': 'polite' });
  const element = h(
    'section',
    { class: 'view grid-view', 'aria-label': 'Grille' },
    blocks,
    bars,
    tools,
    scroller,
    pads,
    actions,
    live,
  );

  let pixelsPerTick = 0.1;
  let labelWidth = 76;
  let lastSize = '';
  let shownBar = 0;

  const step = () => gridTicks(store.state.ui.gridId);
  const ui = () => store.state.ui;
  let rowSize = 46;
  const rowHeight = () => rowSize;

  // --- Mise à l'échelle -------------------------------------------------------------------

  /** Choisit l'empan visible pour que les cases restent assez larges pour le doigt. */
  function measure(block: Block): void {
    labelWidth = parseFloat(getComputedStyle(element).getPropertyValue('--label')) || 76;
    const smallestRow = parseFloat(getComputedStyle(element).getPropertyValue('--row-min')) || 46;
    const share = (scroller.clientHeight - GRID_CHROME) / Math.max(1, block.tracks.length);
    rowSize = Math.floor(Math.max(smallestRow, Math.min(MAX_ROW, share)));
    element.style.setProperty('--row', `${rowSize}px`);
    const available = Math.max(120, scroller.clientWidth - labelWidth - 6);
    const bar = barTicks(block);
    const smallest = finger.matches ? FINGER_CELL : MOUSE_CELL;
    const spans = [
      block.bars * bar,
      4 * bar,
      2 * bar,
      bar,
      2 * longestPulse(block),
      longestPulse(block),
    ].filter((span) => span <= block.bars * bar);
    const span = ui().wholeBar
      ? bar
      : spans.find((candidate) => (available * step()) / candidate >= smallest);
    pixelsPerTick = span ? available / span : smallest / step();
  }

  /** Dessine les cases d'une mesure dans un masque répété, plutôt que des milliers d'éléments. */
  function cellMask(block: Block): string {
    const bar = barTicks(block);
    const width = bar * pixelsPerTick;
    const height = rowHeight();
    const gap = Math.min(2, step() * pixelsPerTick * 0.1);
    let rects = '';
    for (let cell = 0; cell < cellsPerBar(block, step()); cell++) {
      const start = cell * step();
      const end = Math.min(start + step(), bar);
      const onBeat = pulseAt(start, block).index % 2 === 0;
      rects += `<rect x="${start * pixelsPerTick + gap}" y="3" width="${Math.max(1, (end - start) * pixelsPerTick - gap * 2)}" height="${height - 6}" rx="6" fill-opacity="${onBeat ? 1 : 0.5}"/>`;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${rects}</svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }

  // --- Rendu ------------------------------------------------------------------------------

  function renderNote(note: Note, block: Block, cymbal: boolean): HTMLElement {
    const start = snapFloor(note.tick, step(), barTicks(block));
    const cell = (cellEnd(start, step(), barTicks(block)) - start) * pixelsPerTick;
    const width = Math.max(7, Math.min(cell - 4, cymbal ? rowSize - 12 : 64));
    const classes = ['note', note.dynamic, cymbal && 'cymbal', note.flam && 'flam', note.roll && 'roll'];
    const offset = (cell - width) / 2;
    return h('i', {
      class: classes.filter(Boolean).join(' '),
      style: { left: `${note.tick * pixelsPerTick + offset}px`, width: `${width}px` },
    });
  }

  function renderRow(track: Track, block: Block): HTMLElement {
    const info = drumInfo(track.drum);
    const name = track.name || info.name;
    const flip = (key: 'muted' | 'solo') =>
      store.editBlock((current) => editTrack(current, track.id, (row) => ({ ...row, [key]: !row[key] })));
    const silent = track.muted || (block.tracks.some((other) => other.solo) && !track.solo);
    const quick = (key: 'muted' | 'solo', letter: string, label: string) =>
      h(
        'button',
        {
          type: 'button',
          class: `quick ${key}`,
          'aria-pressed': String(track[key]),
          'aria-label': `${label} ${name}`,
          title: label,
          onClick: () => flip(key),
        },
        letter,
      );
    return h(
      'div',
      {
        class: `row${silent ? ' silent' : ''}`,
        'data-drum': track.drum,
        style: { '--color': `var(--${track.drum})` },
      },
      h(
        'div',
        { class: 'label' },
        h(
          'button',
          {
            type: 'button',
            class: 'label-name',
            'aria-label': `Réglages de la piste ${name}`,
            onClick: () => trackSheet(store, track.id),
          },
          h('span', { class: 'long' }, name),
          h('span', { class: 'short' }, track.name || info.short),
          track.muted && h('b', { class: 'badge' }, 'Muet'),
          track.solo && h('b', { class: 'badge' }, 'Solo'),
        ),
        quick('muted', 'M', 'Couper'),
        quick('solo', 'S', 'Solo'),
      ),
      h('div', { class: 'lane' }, ...track.notes.map((note) => renderNote(note, block, info.cymbal))),
    );
  }

  function renderRuler(block: Block): void {
    const beats = Array.from({ length: block.bars }, (_, bar) =>
      pulses(block).map((pulse) => {
        const left = labelWidth + (bar * barTicks(block) + pulse) * pixelsPerTick;
        return h(
          'span',
          { class: pulse === 0 ? 'bar-start' : '', style: { left: `${left}px` } },
          pulse === 0 ? String(bar + 1) : `${bar + 1}.${pulse / unitTicks(block) + 1}`,
        );
      }),
    ).flat();
    ruler.replaceChildren(h('div', { class: 'ruler-corner' }), ...beats);
  }

  function renderCanvas(block: Block): void {
    measure(block);
    const width = blockTicks(block) * pixelsPerTick;
    canvas.style.setProperty('--width', `${width}px`);
    canvas.style.setProperty('--bar-width', `${barTicks(block) * pixelsPerTick}px`);
    rows.replaceChildren(...block.tracks.map((track) => renderRow(track, block)));
    canvas.style.setProperty('--cells', cellMask(block));
    renderRuler(block);
    renderMarks(block);
  }

  function place(
    mark: HTMLElement,
    fromTick: number,
    toTick: number,
    fromTrack: number,
    toTrack: number,
  ): void {
    const height = rowHeight();
    mark.hidden = false;
    mark.style.left = `${fromTick * pixelsPerTick}px`;
    mark.style.width = `${(toTick - fromTick) * pixelsPerTick}px`;
    mark.style.top = `${fromTrack * height}px`;
    mark.style.height = `${(toTrack - fromTrack + 1) * height}px`;
  }

  function renderMarks(block: Block): void {
    const { cursorTick, region } = ui();
    const start = snapFloor(cursorTick, step(), barTicks(block));
    place(cursor, start, cellEnd(start, step(), barTicks(block)), 0, Math.max(0, block.tracks.length - 1));
    cursor.style.setProperty('--track', String(Math.min(ui().cursorTrack, block.tracks.length - 1)));
    regionBox.hidden = !region;
    if (region) place(regionBox, region.fromTick, region.toTick, region.fromTrack, region.toTrack);
  }

  function renderBlocks(state: State): void {
    blocks.replaceChildren(
      ...state.project.blocks.map((block) =>
        h(
          'button',
          {
            type: 'button',
            class: 'block-tab',
            'data-block': block.id,
            'aria-pressed': String(block.id === store.block.id),
            style: { '--color': `var(--block-${block.color})` },
            onClick: () => selectBlock(store, block.id),
          },
          block.name,
        ),
      ),
      iconButton('plus', 'Nouveau bloc', () => newBlock(store)),
      iconButton('more', 'Réglages du bloc', () => blockSheet(store, store.block.id), 'end'),
    );
    blocks.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function renderBars(block: Block): void {
    bars.replaceChildren(
      ...Array.from({ length: block.bars }, (_, bar) =>
        h(
          'button',
          {
            type: 'button',
            class: `bar${bar === shownBar ? ' shown' : ''}`,
            'aria-label': `Mesure ${bar + 1}`,
            title: 'Toucher pour afficher, toucher encore pour les actions',
            onClick: () => (bar === shownBar ? barSheet(bar) : showBar(bar)),
          },
          h('b', {}, String(bar + 1)),
          preview(block, bar),
        ),
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'bar-add',
          disabled: block.bars >= MAX_BARS,
          'aria-label': 'Dupliquer la mesure affichée',
          title: 'Dupliquer la mesure affichée',
          onClick: () => addBar(shownBar, true),
        },
        icon('copy'),
        '+1 mesure',
      ),
    );
  }

  function renderTools(state: State): void {
    const { dynamic, flam, roll, selecting, wholeBar } = state.ui;
    const chip = (label: string, pressed: boolean, onClick: () => void, glyph: string) =>
      h(
        'button',
        { type: 'button', class: 'chip', 'aria-pressed': String(pressed), onClick },
        h('i', { class: `note ${glyph}` }),
        label,
      );
    const pick = (patch: Partial<State['ui']>) => store.setUi({ ...patch, selecting: false, region: null });
    const scroll = tools.scrollLeft;
    tools.replaceChildren(
      h(
        'label',
        { class: 'grid-value' },
        h('span', { class: 'visually-hidden' }, 'Valeur de la grille'),
        select(
          'Valeur de la grille',
          (['Binaire', 'Triolets', 'Pointées'] as const).map((group) => ({
            name: group,
            options: GRID_VALUES.filter((value) => value.group === group),
          })),
          state.ui.gridId,
          (gridId) => store.setUi({ gridId }),
        ),
      ),
      h(
        'div',
        { class: 'chips', role: 'group', 'aria-label': 'Type de frappe' },
        chip('Normale', dynamic === 'normal', () => pick({ dynamic: 'normal' }), 'normal'),
        chip(
          'Accent',
          dynamic === 'accent',
          () => pick({ dynamic: dynamic === 'accent' ? 'normal' : 'accent' }),
          'accent',
        ),
        chip(
          'Ghost',
          dynamic === 'ghost',
          () => pick({ dynamic: dynamic === 'ghost' ? 'normal' : 'ghost' }),
          'ghost',
        ),
        chip('Flam', flam, () => pick({ flam: !flam, roll: false }), 'normal flam'),
        chip('Roulement', roll, () => pick({ roll: !roll, flam: false }), 'normal roll'),
      ),
      h(
        'div',
        { class: 'tool-buttons' },
        h(
          'button',
          {
            type: 'button',
            class: 'chip',
            'aria-pressed': String(selecting),
            onClick: () => store.setUi({ selecting: !selecting, region: null }),
          },
          icon('select'),
          'Sélection',
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'chip',
            'aria-pressed': String(wholeBar),
            title: 'Faire tenir une mesure entière à l’écran',
            onClick: () => store.setUi({ wholeBar: !wholeBar }),
          },
          icon('zoom'),
          'Mesure entière',
        ),
        h(
          'button',
          { type: 'button', class: 'chip', onClick: () => grooveSheet(store) },
          icon('wand'),
          'Grooves',
        ),
      ),
    );
    tools.scrollLeft = scroll;
  }

  function renderActions(state: State): void {
    const { region, clip, selecting } = state.ui;
    element.classList.toggle('selecting', selecting);
    const act = (name: Parameters<typeof icon>[0], label: string, run: () => void, disabled: boolean) =>
      h('button', { type: 'button', disabled, onClick: run }, icon(name), h('span', {}, label));
    actions.replaceChildren(
      ...(region || clip
        ? [
            act('copy', 'Copier', copySelection, !region),
            act('paste', 'Coller', pasteSelection, !clip),
            act('next', 'Dupliquer', duplicateSelection, !region),
            act('trash', 'Effacer', deleteSelection, !region),
          ]
        : [h('p', {}, 'Glissez sur la grille pour sélectionner des notes.')]),
    );
  }

  function renderPads(): void {
    pads.replaceChildren(
      ...DRUMS.map((drum) => {
        const pad = h(
          'button',
          {
            type: 'button',
            class: `pad${drum.cymbal ? ' cymbal' : ''}`,
            'data-drum': drum.id,
            style: { '--color': `var(--${drum.id})` },
            onClick: () => hitDrum(store.state.project, drum.id),
          },
          h('i'),
          drum.short,
        );
        draggable(pad, {
          touch: 'vertical',
          ghost: () => ({ label: drum.name, color: `var(--${drum.id})` }),
          move: (x, y) => dropTarget.move(x, y, drum.id),
          drop: (x, y) => dropTarget.drop(x, y, drum.id),
          end: () => dropTarget.end(),
        });
        return pad;
      }),
    );
  }

  // --- Mesures ----------------------------------------------------------------------------

  function setShownBar(bar: number): void {
    if (bar === shownBar) return;
    shownBar = bar;
    [...bars.querySelectorAll('.bar')].forEach((tab, index) => tab.classList.toggle('shown', index === bar));
  }

  function showBar(bar: number, smooth = true): void {
    setShownBar(bar);
    const left = bar * barTicks(store.block) * pixelsPerTick;
    if (
      left + scroller.clientWidth - labelWidth > scroller.scrollWidth + 4 &&
      scroller.scrollWidth <= scroller.clientWidth
    )
      return;
    scroller.scrollTo({ left, behavior: smooth ? 'smooth' : 'auto' });
  }

  function addBar(bar: number, copy: boolean): void {
    store.editBlock((block) => insertBar(block, bar, copy));
    showBar(bar + 1);
  }

  function barSheet(bar: number): void {
    const { block } = store;
    openSheet(`Mesure ${bar + 1}`, (sheet) => {
      const run = (action: () => void) => () => {
        sheet.close();
        action();
      };
      const full = block.bars >= MAX_BARS;
      return [
        h(
          'div',
          { class: 'menu' },
          !full &&
            button(
              'Dupliquer la mesure',
              run(() => addBar(bar, true)),
              { icon: 'copy' },
            ),
          !full &&
            button(
              'Insérer une mesure vide après',
              run(() => addBar(bar, false)),
              { icon: 'plus' },
            ),
          button(
            'En faire un nouveau bloc',
            run(() => {
              const extracted = extractBar(block, bar, `${block.name} · m${bar + 1}`);
              store.edit((project) => ({ ...project, blocks: [...project.blocks, extracted] }));
              selectBlock(store, extracted.id);
            }),
            { icon: 'song' },
          ),
          button(
            'Vider la mesure',
            run(() => store.editBlock((current) => clearBar(current, bar))),
            { icon: 'close' },
          ),
          block.bars > 1 &&
            button(
              'Supprimer la mesure',
              run(() => {
                store.editBlock((current) => removeBar(current, bar));
                showBar(Math.max(0, bar - 1));
              }),
              { icon: 'trash', class: 'danger' },
            ),
        ),
      ];
    });
  }

  scroller.addEventListener('scroll', () => {
    const bar = Math.round(scroller.scrollLeft / (barTicks(store.block) * pixelsPerTick) - 0.1);
    const atEnd = scroller.scrollLeft + scroller.clientWidth >= scroller.scrollWidth - 2;
    if (!atEnd || bar > shownBar) setShownBar(Math.min(store.block.bars - 1, Math.max(0, bar)));
  });

  // --- Saisie -----------------------------------------------------------------------------

  function locate(x: number, y: number, clampInside = false): Spot | null {
    const { block } = store;
    const box = surface.getBoundingClientRect();
    if (!block.tracks.length) return null;
    let trackIndex = Math.floor((y - box.top) / rowHeight());
    let raw = (x - box.left) / pixelsPerTick;
    if (clampInside) {
      trackIndex = Math.min(block.tracks.length - 1, Math.max(0, trackIndex));
      raw = Math.min(blockTicks(block) - 1, Math.max(0, raw));
    }
    const track = block.tracks[trackIndex];
    if (!track || raw < 0 || raw >= blockTicks(block)) return null;
    const tick = snapFloor(raw, step(), barTicks(block));
    const end = cellEnd(tick, step(), barTicks(block));
    const inCell = track.notes.filter((note) => note.tick >= tick && note.tick < end);
    const distance = (note: Note) => Math.abs(note.tick + step() / 2 - raw);
    const note = inCell.sort((a, b) => distance(a) - distance(b))[0];
    return { trackIndex, track, tick, note };
  }

  function brush(tick: number): Note {
    const { dynamic, flam, roll } = ui();
    return makeNote(tick, { dynamic, flam, roll: roll ? step() : 0 });
  }

  function announce(spot: Spot, placed: boolean): void {
    live.textContent = `${drumInfo(spot.track.drum).name} : note ${placed ? 'ajoutée' : 'retirée'}`;
  }

  /** Sur une note existante, une frappe spéciale la transforme ; sinon on la retire. */
  function tap(spot: Spot): void {
    const { note, track } = spot;
    const wanted = brush(note?.tick ?? spot.tick);
    const special = wanted.dynamic !== 'normal' || wanted.flam || wanted.roll > 0;
    const same =
      note && note.dynamic === wanted.dynamic && note.flam === wanted.flam && note.roll === wanted.roll;
    vibrate(8);
    const removing = note !== undefined && (!special || same === true);
    store.editBlock((block) =>
      removing ? removeNote(block, track.id, note.tick) : putNote(block, track.id, wanted),
    );
    if (!removing) hitDrum(store.state.project, track.drum, 0.7);
    announce(spot, !removing);
    store.setUi({ cursorTick: spot.tick, cursorTrack: spot.trackIndex });
  }

  let gesture: Gesture | null = null;
  let gestureKey = '';
  let origin: Spot | null = null;
  let originX = 0;
  let originY = 0;
  let activePointer = -1;
  let holdTimer = 0;

  function startGesture(kind: Gesture): void {
    if (!origin) return;
    gesture = kind;
    gestureKey = `${kind}-${Date.now()}`;
    surface.classList.add('active');
    if (kind === 'move') vibrate(14);
    if (kind === 'paint') {
      vibrate(10);
      hitDrum(store.state.project, origin.track.drum, 0.7);
    }
    continueGesture(originX, originY);
  }

  function continueGesture(x: number, y: number): void {
    if (!origin || !gesture) return;
    if (gesture === 'move') {
      const spot = locate(x, y);
      target.hidden = !spot;
      if (spot)
        place(
          target,
          spot.tick,
          cellEnd(spot.tick, step(), barTicks(store.block)),
          spot.trackIndex,
          spot.trackIndex,
        );
      return;
    }
    const spot = locate(x, y, true);
    if (!spot) return;
    if (gesture === 'select') {
      const end = (tick: number) => cellEnd(tick, step(), barTicks(store.block));
      store.setUi({
        region: {
          fromTick: Math.min(origin.tick, spot.tick),
          toTick: Math.max(end(origin.tick), end(spot.tick)),
          fromTrack: Math.min(origin.trackIndex, spot.trackIndex),
          toTrack: Math.max(origin.trackIndex, spot.trackIndex),
        },
      });
    } else if (gesture === 'erase') {
      const { note } = spot;
      if (note) store.editBlock((block) => removeNote(block, spot.track.id, note.tick), gestureKey);
    } else {
      paintUntil(origin, spot.tick);
      origin = { ...origin, tick: spot.tick };
    }
  }

  /** Remplit toutes les cases entre deux points : un geste rapide ne saute aucune case. */
  function paintUntil(from: Spot, tick: number): void {
    const bar = barTicks(store.block);
    store.editBlock((block) => {
      let result = block;
      const last = Math.max(from.tick, tick);
      for (let cell = Math.min(from.tick, tick); cell <= last; cell = cellEnd(cell, step(), bar)) {
        const end = cellEnd(cell, step(), bar);
        const track = result.tracks[from.trackIndex];
        if (!track.notes.some((note) => note.tick >= cell && note.tick < end))
          result = putNote(result, track.id, brush(cell));
      }
      return result;
    }, gestureKey);
  }

  function endGesture(): void {
    clearTimeout(holdTimer);
    gesture = null;
    origin = null;
    activePointer = -1;
    target.hidden = true;
    surface.classList.remove('active');
  }

  surface.addEventListener('pointerdown', (event) => {
    if (activePointer !== -1) return;
    origin = locate(event.clientX, event.clientY);
    if (!origin) return;
    activePointer = event.pointerId;
    originX = event.clientX;
    originY = event.clientY;
    if (ui().selecting) {
      surface.setPointerCapture(event.pointerId);
      startGesture('select');
    } else if (event.button === 2) {
      surface.setPointerCapture(event.pointerId);
      startGesture('erase');
    } else if (event.pointerType === 'mouse') {
      surface.setPointerCapture(event.pointerId);
    } else {
      holdTimer = window.setTimeout(() => startGesture(origin?.note ? 'move' : 'paint'), HOLD_MS);
    }
  });

  surface.addEventListener('pointermove', (event) => {
    if (event.pointerId !== activePointer) return;
    if (gesture) return continueGesture(event.clientX, event.clientY);
    const distance = Math.hypot(event.clientX - originX, event.clientY - originY);
    if (event.pointerType === 'mouse') {
      if (distance > 6) {
        startGesture(origin?.note ? 'move' : 'paint');
        continueGesture(event.clientX, event.clientY);
      }
    } else if (distance > TOUCH_SLOP) {
      endGesture();
    }
  });

  surface.addEventListener('pointerup', (event) => {
    if (event.pointerId !== activePointer) return;
    const from = origin;
    const kind = gesture;
    endGesture();
    if (!from) return;
    if (!kind) return tap(from);
    if (kind === 'move' && from.note) {
      const to = locate(event.clientX, event.clientY);
      const { note } = from;
      if (!to || (to.track.id === from.track.id && to.tick === from.tick)) return;
      store.editBlock((block) =>
        moveNote(block, { trackId: from.track.id, tick: note.tick }, { trackId: to.track.id, tick: to.tick }),
      );
      hitDrum(store.state.project, to.track.drum, 0.7);
    }
  });

  surface.addEventListener('pointercancel', endGesture);
  surface.addEventListener('contextmenu', (event) => event.preventDefault());
  surface.addEventListener('touchmove', (event) => gesture && event.preventDefault(), { passive: false });

  // --- Dépôt depuis la batterie -------------------------------------------------------------

  function dropSpot(x: number, y: number, drum: DrumId): { tick: number; index: number } | null {
    const box = scroller.getBoundingClientRect();
    if (x < box.left + labelWidth || x > box.right || y < box.top || y > box.bottom) return null;
    const { block } = store;
    const raw = (x - surface.getBoundingClientRect().left) / pixelsPerTick;
    if (raw < 0 || raw >= blockTicks(block)) return null;
    const under = Math.floor((y - surface.getBoundingClientRect().top) / rowHeight());
    const index =
      block.tracks[under]?.drum === drum ? under : block.tracks.findIndex((track) => track.drum === drum);
    return { tick: snapFloor(raw, step(), barTicks(block)), index };
  }

  const dropTarget: GridView['dropTarget'] = {
    move(x, y, drum) {
      const spot = dropSpot(x, y, drum);
      target.hidden = !spot;
      if (!spot) return;
      const last = store.block.tracks.length - 1;
      const [from, to] = spot.index < 0 ? [0, Math.max(0, last)] : [spot.index, spot.index];
      place(target, spot.tick, cellEnd(spot.tick, step(), barTicks(store.block)), from, to);
    },
    drop(x, y, drum) {
      const spot = dropSpot(x, y, drum);
      if (!spot) return;
      store.editBlock((block) => {
        const existing = block.tracks[spot.index];
        if (existing) return putNote(block, existing.id, brush(spot.tick));
        const created = ensureTrack(block, drum);
        return putNote(created.block, created.track.id, brush(spot.tick));
      });
      hitDrum(store.state.project, drum, 0.7);
      vibrate(10);
    },
    end() {
      target.hidden = true;
    },
  };

  // --- Sélection --------------------------------------------------------------------------

  function copySelection(): void {
    const { region } = ui();
    if (!region) return;
    store.setUi({ clip: copyRegion(store.block, region) });
    toast('Notes copiées. Placez-vous ailleurs, même dans un autre bloc, puis collez.');
  }

  function pasteSelection(): void {
    const { clip, region, cursorTick } = ui();
    if (!clip) return;
    const at = region?.fromTick ?? snapFloor(cursorTick, step(), barTicks(store.block));
    store.editBlock((block) => pasteClip(block, clip, at));
  }

  function duplicateSelection(): void {
    const { region } = ui();
    if (!region) return;
    if (region.toTick >= blockTicks(store.block)) {
      toast('Pas de place après la sélection : ajoutez une mesure.');
      return;
    }
    const length = region.toTick - region.fromTick;
    store.editBlock((block) => pasteClip(block, copyRegion(block, region), region.toTick));
    const toTick = Math.min(blockTicks(store.block), region.toTick + length);
    store.setUi({ region: { ...region, fromTick: region.toTick, toTick } });
  }

  function deleteSelection(): void {
    const { region, cursorTick } = ui();
    const { block } = store;
    const from = snapFloor(cursorTick, step(), barTicks(block));
    const column = {
      fromTick: from,
      toTick: cellEnd(from, step(), barTicks(block)),
      fromTrack: 0,
      toTrack: block.tracks.length - 1,
    };
    store.editBlock((current) => clearRegion(current, region ?? column));
  }

  function toggleAtCursor(): void {
    const { block } = store;
    const trackIndex = Math.min(ui().cursorTrack, block.tracks.length - 1);
    const track = block.tracks[trackIndex];
    if (!track) return;
    const tick = snapFloor(ui().cursorTick, step(), barTicks(block));
    const end = cellEnd(tick, step(), barTicks(block));
    tap({ trackIndex, track, tick, note: track.notes.find((note) => note.tick >= tick && note.tick < end) });
  }

  // --- Lecture ----------------------------------------------------------------------------

  let playingTab = '';

  function playhead(position: Position | null): void {
    const playingId = position?.blockId ?? '';
    if (playingId !== playingTab) {
      playingTab = playingId;
      blocks
        .querySelectorAll<HTMLElement>('.block-tab')
        .forEach((tab) => tab.classList.toggle('playing', tab.dataset.block === playingId));
    }
    const here = position !== null && position.blockId === store.block.id;
    head.hidden = !here;
    cursor.classList.toggle('dim', position !== null);
    if (!here) return;
    const x = position.tick * pixelsPerTick;
    head.style.transform = `translateX(${x}px)`;
    if (gesture) return;
    // Défilement page par page : la grille reste stable entre deux sauts.
    const visible = scroller.clientWidth - labelWidth;
    if (x < scroller.scrollLeft - 1 || x > scroller.scrollLeft + visible - 4) {
      const visibleTicks = (visible + 8) / pixelsPerTick;
      const beat = longestPulse(store.block);
      const grain = visibleTicks >= beat ? beat : step();
      const page = Math.max(grain, Math.floor(visibleTicks / grain) * grain);
      scroller.scrollLeft = Math.floor(position.tick / page) * page * pixelsPerTick;
    }
  }

  function flash(drums: DrumId[]): void {
    for (const drum of new Set(drums)) {
      rows
        .querySelectorAll(`[data-drum="${drum}"] .label-name`)
        .forEach((label) =>
          label.animate(
            [
              { background: `color-mix(in oklab, var(--${drum}) 55%, transparent)` },
              { background: 'transparent' },
            ],
            260,
          ),
        );
    }
  }

  new ResizeObserver(() => {
    const size = `${scroller.clientWidth}x${scroller.clientHeight}`;
    if (size === lastSize || !scroller.clientWidth) return;
    lastSize = size;
    renderCanvas(store.block);
  }).observe(scroller);

  renderPads();

  return {
    element,
    update(state, previous) {
      const changed = (key: keyof State['ui']) => !previous || state.ui[key] !== previous.ui[key];
      const projectChanged = !previous || state.project !== previous.project;
      const blockChanged = projectChanged || changed('blockId');
      if (changed('blockId')) shownBar = 0;
      shownBar = Math.min(shownBar, store.block.bars - 1);
      if (blockChanged) {
        renderBlocks(state);
        renderBars(store.block);
        playingTab = '';
      }
      if (blockChanged || changed('gridId') || changed('wholeBar') || changed('view'))
        renderCanvas(store.block);
      else if (changed('cursorTick') || changed('cursorTrack') || changed('region')) renderMarks(store.block);
      if (changed('blockId')) scroller.scrollLeft = 0;
      if (
        changed('gridId') ||
        changed('dynamic') ||
        changed('flam') ||
        changed('roll') ||
        changed('selecting') ||
        changed('wholeBar')
      )
        renderTools(state);
      if (changed('region') || changed('clip') || changed('selecting')) renderActions(state);
    },
    playhead,
    flash,
    toggleAtCursor,
    copySelection,
    pasteSelection,
    duplicateSelection,
    deleteSelection,
    dropTarget,
  };
}
