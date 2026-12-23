import { getEngine, hitDrum } from '../audio/engine.ts';
import {
  addTrack,
  cloneBlock,
  cloneTrack,
  editTrack,
  makeBlock,
  makeTrack,
  newId,
  setMeter,
} from '../core/block.ts';
import { drumInfo, DRUMS, isKitId, KITS } from '../core/drums.ts';
import { applyGroove, GROOVES } from '../core/grooves.ts';
import { BLOCK_COLORS, clamp, defaultSound, TEMPO_MAX, TEMPO_MIN } from '../core/project.ts';
import { findMeter, meterName, METERS } from '../core/time.ts';
import type { Block, DrumId, DrumSound, Track } from '../core/types.ts';
import type { Accent, Store, Theme } from '../state/store.ts';
import { button, h, iconButton, segmented, select, slider, toast, toggle } from './dom.ts';
import { preview } from './preview.ts';
import { openSheet } from './sheet.ts';

const MAX_SAMPLE_BYTES = 5_000_000;
const percent = (value: number) => `${Math.round(value)} %`;
const field = (label: string, control: HTMLElement) =>
  h('label', { class: 'field' }, h('span', {}, label), control);

function textField(
  label: string,
  value: string,
  placeholder: string,
  onInput: (value: string) => void,
): HTMLElement {
  const input = h('input', { type: 'text', value, placeholder, maxlength: 60, autocomplete: 'off' });
  input.addEventListener('input', () => onInput(input.value));
  return field(label, input);
}

// --- Blocs ----------------------------------------------------------------------------------

export function selectBlock(store: Store, blockId: string): void {
  store.setUi({ blockId, region: null, cursorTick: 0 });
}

function uniqueName(store: Store, base: string): string {
  const names = new Set(store.state.project.blocks.map((block) => block.name));
  const root = base.replace(/ \d+$/, '');
  let index = 2;
  while (names.has(`${root} ${index}`)) index++;
  return names.has(base) ? `${root} ${index}` : base;
}

export function newBlock(store: Store): void {
  const { blocks } = store.state.project;
  const model = store.block;
  const tracks = model.tracks.map((track) => ({
    ...cloneTrack(track),
    notes: [],
    solo: false,
    muted: false,
  }));
  const block: Block = {
    ...makeBlock(uniqueName(store, `Bloc ${blocks.length + 1}`), blocks.length % BLOCK_COLORS, tracks),
    beats: model.beats,
    beatUnit: model.beatUnit,
    swing: model.swing,
    swingUnit: model.swingUnit,
  };
  store.edit((project) => ({ ...project, blocks: [...project.blocks, block] }));
  selectBlock(store, block.id);
}

export function duplicateBlock(store: Store, blockId: string): void {
  const source = store.state.project.blocks.find((block) => block.id === blockId);
  if (!source) return;
  const copy = {
    ...cloneBlock(source, uniqueName(store, source.name)),
    color: (source.color + 1) % BLOCK_COLORS,
  };
  store.edit((project) => ({
    ...project,
    blocks: project.blocks.flatMap((block) => (block.id === blockId ? [block, copy] : [block])),
  }));
  selectBlock(store, copy.id);
}

export function deleteBlock(store: Store, blockId: string): void {
  if (store.state.project.blocks.length <= 1) {
    toast('Un projet garde toujours au moins un bloc.');
    return;
  }
  store.edit((project) => ({
    ...project,
    blocks: project.blocks.filter((block) => block.id !== blockId),
    song: project.song.filter((item) => item.blockId !== blockId),
  }));
  toast('Bloc supprimé.', { label: 'Annuler', run: () => store.undo() });
}

export function appendToSong(store: Store, blockId: string, index?: number): void {
  const item = { id: newId(), blockId, repeat: 1 };
  store.edit((project) => {
    const song = [...project.song];
    song.splice(index ?? song.length, 0, item);
    return { ...project, song };
  });
  store.setUi({ songItemId: item.id });
}

export function blockSheet(store: Store, blockId: string): void {
  openSheet('Bloc', (sheet) => {
    const block = store.state.project.blocks.find((candidate) => candidate.id === blockId);
    if (!block) return [];
    const change = (edit: (block: Block) => Block, key = '') =>
      store.editBlock(edit, key && `${key}-${blockId}`, blockId);
    const run = (action: () => void) => () => {
      sheet.close();
      action();
    };
    const metersIn = (unit: Block['beatUnit']) =>
      METERS.filter((meter) => meter.beatUnit === unit).map((meter) => ({
        id: meterName(meter),
        name: meterName(meter),
      }));
    const meterHint = h('p', { class: 'hint' });
    const showMeterHint = (unit: Block['beatUnit']) => {
      const { tempo } = store.state.project;
      meterHint.hidden = unit === 4;
      meterHint.textContent = `Le tempo reste compté à la noire : à ${tempo} BPM, la noire pointée bat à ${Math.round(tempo / 1.5)}.`;
    };
    showMeterHint(block.beatUnit);
    return [
      textField('Nom', block.name, 'Couplet, refrain…', (name) =>
        change((current) => ({ ...current, name }), 'block-name'),
      ),
      h(
        'div',
        { class: 'swatches', role: 'group', 'aria-label': 'Couleur' },
        ...Array.from({ length: BLOCK_COLORS }, (_, color) =>
          h('button', {
            type: 'button',
            'aria-label': `Couleur ${color + 1}`,
            'aria-pressed': String(color === block.color),
            style: { '--color': `var(--block-${color})` },
            onClick: () => {
              change((current) => ({ ...current, color }));
              sheet.refresh();
            },
          }),
        ),
      ),
      field(
        'Mesure',
        select(
          'Mesure',
          [
            { name: 'En noires', options: metersIn(4) },
            { name: 'En croches', options: metersIn(8) },
          ],
          meterName(block),
          (name) => {
            const meter = findMeter(name);
            if (!meter) return;
            change((current) => setMeter(current, meter));
            store.setUi({ cursorTick: 0, region: null });
            showMeterHint(meter.beatUnit);
          },
        ),
      ),
      meterHint,
      slider({
        label: 'Swing',
        value: block.swing,
        min: 0,
        max: 100,
        format: (value) => (value === 0 ? 'Droit' : value >= 64 && value <= 70 ? 'Ternaire' : percent(value)),
        onInput: (swing) => change((current) => ({ ...current, swing }), 'swing'),
      }),
      segmented(
        'Swing appliqué sur',
        [
          { id: 'eighth', name: 'Swing à la croche' },
          { id: 'sixteenth', name: 'À la double' },
        ],
        block.swingUnit,
        (swingUnit) => change((current) => ({ ...current, swingUnit })),
      ),
      h(
        'div',
        { class: 'menu' },
        button(
          'Ajouter au morceau',
          run(() => {
            appendToSong(store, blockId);
            toast(`« ${block.name} » ajouté à la fin du morceau.`);
          }),
          { icon: 'song' },
        ),
        button(
          'Cloner le bloc',
          run(() => duplicateBlock(store, blockId)),
          { icon: 'copy' },
        ),
        button(
          'Supprimer le bloc',
          run(() => deleteBlock(store, blockId)),
          { icon: 'trash', class: 'danger' },
        ),
      ),
    ];
  });
}

// --- Pistes ---------------------------------------------------------------------------------

export function addTrackSheet(store: Store): void {
  openSheet('Ajouter une piste', (sheet) => [
    h(
      'div',
      { class: 'drum-list' },
      ...DRUMS.map((drum) =>
        h(
          'button',
          {
            type: 'button',
            style: { '--color': `var(--${drum.id})` },
            onClick: () => {
              store.editBlock((block) => addTrack(block, makeTrack(drum.id)));
              hitDrum(store.state.project, drum.id);
              sheet.close();
            },
          },
          h('i', { class: `note normal${drum.cymbal ? ' cymbal' : ''}` }),
          drum.name,
          store.block.tracks.some((track) => track.drum === drum.id) && h('small', {}, 'déjà présent'),
        ),
      ),
    ),
  ]);
}

export function trackSheet(store: Store, trackId: string): void {
  const { id: blockId } = store.block;
  const initial = store.block.tracks.find((track) => track.id === trackId);
  if (!initial) return;
  openSheet(initial.name || drumInfo(initial.drum).name, (sheet) => {
    const track = store.block.tracks.find((candidate) => candidate.id === trackId);
    if (!track) return [];
    const change = (patch: Partial<Track>, key = '') =>
      store.editBlock(
        (block) => editTrack(block, trackId, (current) => ({ ...current, ...patch })),
        key && `${key}-${trackId}`,
        blockId,
      );
    const run = (action: () => void) => () => {
      sheet.close();
      action();
    };
    return [
      h(
        'div',
        { class: 'pair' },
        toggle('Couper', track.muted, (muted) => change({ muted })),
        toggle('Solo', track.solo, (solo) => change({ solo })),
      ),
      slider({
        label: 'Volume de la piste',
        value: track.volume,
        min: 0,
        max: 100,
        format: percent,
        onInput: (volume) => change({ volume }, 'track-volume'),
      }),
      field(
        'Élément',
        select(
          'Élément',
          [{ name: '', options: DRUMS.map(({ id, name }) => ({ id, name })) }],
          track.drum,
          (drum) => {
            change({ drum: drum as DrumId });
            hitDrum(store.state.project, drum as DrumId);
          },
        ),
      ),
      field(
        'Son dans ce bloc',
        select(
          'Son dans ce bloc',
          [
            {
              name: '',
              options: [
                { id: '', name: 'Comme le reste du projet' },
                ...KITS.map(({ id, name }) => ({ id, name: `Kit ${name}` })),
              ],
            },
          ],
          track.kit ?? '',
          (kit) => change({ kit: isKitId(kit) ? kit : null }),
        ),
      ),
      textField('Nom affiché', track.name, drumInfo(track.drum).name, (name) =>
        change({ name }, 'track-name'),
      ),
      h(
        'div',
        { class: 'menu' },
        button(
          'Régler le son partout',
          run(() => soundSheet(store, track.drum)),
          { icon: 'sound' },
        ),
        button(
          'Cloner la piste',
          run(() =>
            store.editBlock(
              (block) => ({
                ...block,
                tracks: block.tracks.flatMap((current) =>
                  current.id === trackId ? [current, cloneTrack(current)] : [current],
                ),
              }),
              '',
              blockId,
            ),
          ),
          { icon: 'copy' },
        ),
        button(
          'Vider la piste',
          run(() => change({ notes: [] })),
          { icon: 'close' },
        ),
        button(
          'Supprimer la piste',
          run(() => {
            store.editBlock(
              (block) => ({ ...block, tracks: block.tracks.filter((current) => current.id !== trackId) }),
              '',
              blockId,
            );
            toast('Piste supprimée.', { label: 'Annuler', run: () => store.undo() });
          }),
          { icon: 'trash', class: 'danger' },
        ),
      ),
    ];
  });
}

export function grooveSheet(store: Store): void {
  openSheet('Grooves', (sheet) => [
    h(
      'p',
      { class: 'hint' },
      'Un point de départ à modifier. Le groove remplace le contenu du bloc affiché.',
    ),
    h(
      'div',
      { class: 'groove-list' },
      ...GROOVES.map((groove) =>
        h(
          'button',
          {
            type: 'button',
            onClick: () => {
              store.editBlock((block) => applyGroove(block, groove));
              store.setUi({
                gridId: groove.step === 160 ? 'eighth-triplet' : 'sixteenth',
                region: null,
                cursorTick: 0,
              });
              sheet.close();
              toast(`${groove.name} : tempo conseillé ${groove.tempo}.`, {
                label: 'Appliquer le tempo',
                run: () => store.edit((project) => ({ ...project, tempo: groove.tempo })),
              });
            },
          },
          preview(applyGroove(makeBlock(''), groove)),
          h('b', {}, groove.name),
          h('small', {}, groove.style),
        ),
      ),
    ),
  ]);
}

// --- Sons -----------------------------------------------------------------------------------

function pickFile(accept: string, onFile: (file: File) => void): void {
  const input = h('input', { type: 'file', accept });
  input.addEventListener('change', () => input.files?.[0] && onFile(input.files[0]));
  input.click();
}

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function kitSelect(store: Store): HTMLSelectElement {
  return select(
    'Kit de batterie',
    [{ name: '', options: KITS.map(({ id, name }) => ({ id, name })) }],
    store.state.project.kit,
    (kit) => {
      if (!isKitId(kit)) return;
      store.edit((project) => ({ ...project, kit }));
      hitDrum(store.state.project, 'kick');
      setTimeout(() => hitDrum(store.state.project, 'snare'), 220);
      setTimeout(() => hitDrum(store.state.project, 'hihat-open'), 440);
    },
  );
}

export function soundSheet(store: Store, drum: DrumId): void {
  openSheet(`Son · ${drumInfo(drum).name}`, (sheet) => {
    const sound = store.state.project.sounds[drum];
    const change = (patch: Partial<DrumSound>, key = '') =>
      store.edit(
        (project) => ({
          ...project,
          sounds: { ...project.sounds, [drum]: { ...project.sounds[drum], ...patch } },
        }),
        key && `${key}-${drum}`,
      );
    const importSample = () =>
      pickFile('audio/*', async (file) => {
        if (file.size > MAX_SAMPLE_BYTES) {
          toast('Fichier trop lourd : 5 Mo maximum.');
          return;
        }
        const sample = { name: file.name, data: await readBase64(file) };
        if (!(await getEngine(store.state.project).machine.canPlay(sample))) {
          toast('Format audio non lisible. Essayez un fichier WAV ou MP3.');
          return;
        }
        change({ sample });
        hitDrum(store.state.project, drum);
        sheet.refresh();
      });
    const semitones = (value: number) => (value > 0 ? `+${value}` : String(value));
    const side = (value: number) =>
      value === 0 ? 'Centre' : `${Math.abs(value)} % ${value < 0 ? 'G' : 'D'}`;
    return [
      h(
        'p',
        { class: 'hint' },
        'Ces réglages valent pour tout le projet. Pour un seul bloc, passez par les réglages de la piste.',
      ),
      button('Écouter', () => hitDrum(store.state.project, drum), { icon: 'play', class: 'primary' }),
      slider({
        label: 'Volume',
        value: sound.volume,
        min: 0,
        max: 100,
        format: percent,
        onInput: (volume) => change({ volume }, 'volume'),
      }),
      slider({
        label: 'Hauteur',
        value: sound.tune,
        min: -12,
        max: 12,
        format: semitones,
        onInput: (tune) => change({ tune }, 'tune'),
      }),
      slider({
        label: 'Durée',
        value: sound.decay,
        min: 10,
        max: 100,
        format: percent,
        onInput: (decay) => change({ decay }, 'decay'),
      }),
      slider({
        label: 'Panoramique',
        value: sound.pan,
        min: -100,
        max: 100,
        step: 5,
        format: side,
        onInput: (pan) => change({ pan }, 'pan'),
      }),
      slider({
        label: 'Réverbération',
        value: sound.reverb,
        min: 0,
        max: 100,
        format: percent,
        onInput: (reverb) => change({ reverb }, 'reverb'),
      }),
      h(
        'div',
        { class: 'menu' },
        button(
          sound.sample ? `Remplacer « ${sound.sample.name} »` : 'Importer un son (WAV, MP3…)',
          importSample,
          { icon: 'folder' },
        ),
        sound.sample &&
          button(
            'Revenir au son du kit',
            () => {
              change({ sample: null });
              sheet.refresh();
            },
            { icon: 'undo' },
          ),
        button(
          'Réinitialiser les réglages',
          () => {
            change({ ...defaultSound(), sample: sound.sample });
            sheet.refresh();
          },
          { icon: 'close' },
        ),
      ),
    ];
  });
}

// --- Tempo et réglages ----------------------------------------------------------------------

export function setTempo(store: Store, tempo: number): void {
  store.edit((project) => ({ ...project, tempo: clamp(Math.round(tempo), TEMPO_MIN, TEMPO_MAX) }), 'tempo');
}

export function tempoSheet(store: Store): void {
  let taps: number[] = [];
  openSheet('Tempo et volume', () => {
    const input = h('input', {
      type: 'number',
      inputmode: 'numeric',
      min: TEMPO_MIN,
      max: TEMPO_MAX,
      value: store.state.project.tempo,
      'aria-label': 'Tempo en BPM',
    });
    const range = h('input', {
      type: 'range',
      min: TEMPO_MIN,
      max: TEMPO_MAX,
      value: store.state.project.tempo,
      'aria-label': 'Tempo',
    });
    const apply = (tempo: number) => {
      if (!Number.isFinite(tempo)) return;
      setTempo(store, tempo);
      show();
    };
    const show = () => {
      const { tempo } = store.state.project;
      input.value = String(tempo);
      range.value = String(tempo);
      range.style.setProperty('--fill', `${((tempo - TEMPO_MIN) / (TEMPO_MAX - TEMPO_MIN)) * 100}%`);
    };
    input.addEventListener('change', () => apply(input.valueAsNumber || store.state.project.tempo));
    range.addEventListener('input', () => apply(range.valueAsNumber));
    const tapTempo = () => {
      const now = performance.now();
      if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
      taps = [...taps.slice(-5), now];
      if (taps.length > 1) apply(60_000 / ((now - taps[0]) / (taps.length - 1)));
    };
    show();
    return [
      h(
        'div',
        { class: 'tempo-dial' },
        iconButton('minus', 'Ralentir', () => apply(store.state.project.tempo - 1)),
        h('div', {}, input, h('span', {}, 'BPM')),
        iconButton('plus', 'Accélérer', () => apply(store.state.project.tempo + 1)),
      ),
      range,
      button('Taper le tempo', tapTempo, { class: 'tap' }),
      slider({
        label: 'Volume général',
        value: store.state.project.volume,
        min: 0,
        max: 100,
        format: percent,
        onInput: (volume) => store.edit((project) => ({ ...project, volume }), 'master'),
      }),
      toggle('Métronome', store.state.prefs.metronome, (metronome) => store.setPrefs({ metronome })),
      toggle('Décompte d’une mesure avant de jouer', store.state.prefs.countIn, (countIn) =>
        store.setPrefs({ countIn }),
      ),
    ];
  });
}

export function settingsSheet(store: Store): void {
  const { prefs } = store.state;
  const finishes: { id: Accent; name: string }[] = [
    { id: 'brass', name: 'Laiton' },
    { id: 'coral', name: 'Corail' },
    { id: 'aqua', name: 'Aqua' },
    { id: 'rose', name: 'Rose' },
  ];
  const themes: { id: Theme; name: string }[] = [
    { id: 'auto', name: 'Auto' },
    { id: 'dark', name: 'Sombre' },
    { id: 'light', name: 'Clair' },
  ];
  openSheet('Paramètres', () => [
    h('h3', {}, 'Thème'),
    segmented('Thème', themes, prefs.theme, (theme) => store.setPrefs({ theme })),
    h('h3', {}, 'Couleur de l’interface'),
    segmented('Couleur de l’interface', finishes, prefs.accent, (accent) => store.setPrefs({ accent })),
    'vibrate' in navigator
      ? toggle('Vibrer au toucher', prefs.haptics, (haptics) => store.setPrefs({ haptics }))
      : null,
    h('h3', {}, 'Sons personnalisés et VST'),
    h(
      'p',
      { class: 'hint' },
      'Un navigateur ne peut pas charger de VST. Exportez plutôt vos sons en WAV ou MP3, puis importez-les élément par élément :',
    ),
    h(
      'div',
      { class: 'drum-list' },
      ...DRUMS.map((drum) =>
        h(
          'button',
          {
            type: 'button',
            style: { '--color': `var(--${drum.id})` },
            onClick: () => soundSheet(store, drum.id),
          },
          h('i', { class: `note normal${drum.cymbal ? ' cymbal' : ''}` }),
          drum.name,
          store.state.project.sounds[drum.id].sample && h('small', {}, 'personnalisé'),
        ),
      ),
    ),
  ]);
}

export function helpSheet(startTour: () => void): void {
  const keys: [string, string][] = [
    ['Espace', 'Lecture / pause'],
    ['Échap', 'Annuler la sélection, arrêter'],
    ['← →  ↑ ↓', 'Se déplacer dans la grille'],
    ['Entrée', 'Poser ou retirer une note'],
    ['Suppr', 'Effacer la sélection ou la colonne'],
    ['1 à 5', 'Normale, accent, ghost, flam, roulement'],
    ['Ctrl Z / Ctrl Y', 'Annuler / rétablir'],
    ['Ctrl C / V / D', 'Copier / coller / dupliquer'],
    ['L', 'Boucle'],
    ['Lettres', 'Jouer la batterie (touches indiquées sur le kit)'],
  ];
  const gestures: [string, string][] = [
    ['Toucher une case', 'pose une note, la retoucher la retire.'],
    ['Appui long puis glisser', 'depuis une case vide, remplit une série ; depuis une note, la déplace.'],
    ['Glisser un élément', 'de la bande du bas vers la grille pour créer sa note, et sa piste si besoin.'],
    ['Toucher le nom d’une piste', 'ouvre volume, solo, son et suppression.'],
    ['Retoucher une mesure', 'affiche copier, insérer ou extraire.'],
  ];
  openSheet('Aide', (sheet) => [
    button(
      'Lancer la visite guidée',
      () => {
        sheet.close();
        startTour();
      },
      { icon: 'play', class: 'primary' },
    ),
    h('h3', {}, 'Gestes'),
    h(
      'ul',
      { class: 'help-list' },
      ...gestures.map(([gesture, effect]) => h('li', {}, h('b', {}, gesture), ` ${effect}`)),
    ),
    h('h3', {}, 'Clavier'),
    h('dl', { class: 'keys' }, ...keys.flatMap(([key, effect]) => [h('dt', {}, key), h('dd', {}, effect)])),
  ]);
}
