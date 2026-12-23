import { loadAcoustic } from './audio/acoustic.ts';
import { syncEngine } from './audio/engine.ts';
import { Player } from './audio/player.ts';
import { demoProject } from './core/project.ts';
import { fromShareHash, isShareHash } from './core/share.ts';
import type { Project } from './core/types.ts';
import { lastProject, saveProject } from './state/storage.ts';
import { Store, type State, type View } from './state/store.ts';
import { h, iconButton, toast } from './ui/dom.ts';
import { createGrid } from './ui/grid.ts';
import { icon, type IconName } from './ui/icons.ts';
import { setupKeyboard } from './ui/keyboard.ts';
import { createKit } from './ui/kit.ts';
import { menuSheet } from './ui/project-sheets.ts';
import { helpSheet } from './ui/sheets.ts';
import { createSong } from './ui/song.ts';
import { startTour, tourSeen } from './ui/tour.ts';
import { createTransport } from './ui/transport.ts';

const SAVE_DELAY = 500;

const VIEWS: { id: View; name: string; icon: IconName }[] = [
  { id: 'grid', name: 'Grille', icon: 'grid' },
  { id: 'kit', name: 'Batterie', icon: 'drum' },
  { id: 'song', name: 'Morceau', icon: 'song' },
];

async function loadInitial(): Promise<Project> {
  try {
    return (await lastProject()) ?? demoProject();
  } catch {
    return demoProject();
  }
}

function autosave(store: Store): { flush: () => Promise<void> } {
  let timer = 0;
  let warned = false;
  const flush = async () => {
    clearTimeout(timer);
    timer = 0;
    try {
      await saveProject(store.state.project);
    } catch {
      if (!warned) toast('Enregistrement impossible sur cet appareil : pensez à exporter votre projet.');
      warned = true;
    }
  };
  store.subscribe((state, previous) => {
    if (state.project === previous.project) return;
    clearTimeout(timer);
    timer = window.setTimeout(flush, SAVE_DELAY);
  });
  document.addEventListener('visibilitychange', () => document.hidden && timer && void flush());
  window.addEventListener('pagehide', () => timer && void flush());
  return { flush };
}

function applyTheme({ prefs, ui }: State): void {
  const { dataset } = document.documentElement;
  const dark =
    prefs.theme === 'dark' || (prefs.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  dataset.theme = dark ? 'dark' : 'light';
  dataset.accent = prefs.accent;
  dataset.haptics = prefs.haptics ? 'on' : 'off';
  document.body.dataset.view = ui.view;
  const background = getComputedStyle(document.body).backgroundColor;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', background);
}

async function main(): Promise<void> {
  const store = new Store(await loadInitial());
  const player = new Player(store);
  const saving = autosave(store);
  const grid = createGrid(store);
  const kit = createKit(store, player, grid);
  const song = createSong(store, player);
  const transport = createTransport(store, player);

  const name = h('input', {
    class: 'project-name',
    type: 'text',
    maxlength: 60,
    'aria-label': 'Nom du projet',
    autocomplete: 'off',
    spellcheck: 'false',
  });
  name.addEventListener('input', () =>
    store.edit((project) => ({ ...project, name: name.value }), 'project-name'),
  );
  name.addEventListener('keydown', (event) => event.key === 'Enter' && name.blur());
  const undo = iconButton('undo', 'Annuler', () => store.undo());
  const redo = iconButton('redo', 'Rétablir', () => store.redo());

  const actions = {
    async open(project: Project) {
      await saving.flush();
      player.stop();
      store.open(project);
      await saving.flush();
    },
    help: () => helpSheet(() => startTour(store)),
  };
  const menu = iconButton('menu', 'Menu et projets', () => menuSheet(store, actions));
  const tabs = VIEWS.map((view) =>
    h(
      'button',
      { type: 'button', 'data-tab': view.id, onClick: () => store.setUi({ view: view.id }) },
      icon(view.icon),
      view.name,
    ),
  );

  document
    .getElementById('app')!
    .replaceChildren(
      h('header', { class: 'topbar' }, menu, name, undo, redo),
      h('main', {}, grid.element, kit.element, song.element),
      transport.element,
      h('nav', { 'aria-label': 'Vues' }, ...tabs),
    );

  const update = (state: State, previous: State | null) => {
    if (!previous || state.prefs !== previous.prefs || state.ui.view !== previous.ui.view) applyTheme(state);
    if (document.activeElement !== name) name.value = state.project.name;
    undo.disabled = !store.canUndo;
    redo.disabled = !store.canRedo;
    tabs.forEach((tab, index) => tab.setAttribute('aria-current', String(VIEWS[index].id === state.ui.view)));
    grid.update(state, previous);
    kit.update(state, previous);
    song.update(state, previous);
    transport.update(state, previous);
    if (previous && state.project !== previous.project) syncEngine(state.project, previous.project);
  };
  store.subscribe(update);
  update(store.state, null);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(store.state));

  let lastBlock = '';
  const frame = () => {
    if (player.status !== 'playing') return;
    const position = player.position();
    // En mode morceau, la grille suit le bloc entendu.
    if (position && store.state.ui.playMode === 'song' && position.blockId !== lastBlock) {
      lastBlock = position.blockId;
      store.setUi({ blockId: position.blockId, region: null });
    }
    grid.playhead(position);
    song.playhead(position);
    transport.playhead(position);
    const strikes = player.takeStrikes();
    if (strikes.length) {
      grid.flash(strikes);
      kit.flash(strikes);
    }
    requestAnimationFrame(frame);
  };
  player.onStatus = (status) => {
    lastBlock = '';
    transport.status(status);
    if (status === 'playing') return void requestAnimationFrame(frame);
    grid.playhead(null);
    song.playhead(null);
    if (store.state.ui.recording) store.setUi({ recording: false });
  };

  setupKeyboard(store, player, grid, kit, () =>
    transport.element.querySelector<HTMLButtonElement>('.play')!.click(),
  );

  loadAcoustic().catch(() => toast('Sons acoustiques indisponibles : le kit Studio les remplace.'));
  const openShared = async () => {
    const { hash } = location;
    if (!isShareHash(hash)) return;
    // Retiré de l'adresse, sinon recharger la page ajouterait une nouvelle copie.
    history.replaceState(null, '', location.pathname + location.search);
    try {
      const shared = await fromShareHash(hash);
      if (!shared) return;
      document.querySelectorAll('dialog').forEach((dialog) => dialog.close());
      await actions.open(shared);
      toast(`« ${shared.name} » ajouté à vos projets.`);
    } catch (error) {
      toast((error as Error).message);
    }
  };
  window.addEventListener('hashchange', () => void openShared());
  await openShared();
  if (!tourSeen()) startTour(store);
  if ('serviceWorker' in navigator && location.protocol === 'https:')
    void navigator.serviceWorker.register('sw.js');
}

void main();
