import { renderWav } from '../audio/engine.ts';
import { toMidi } from '../core/midi.ts';
import { emptyProject, parseProject } from '../core/project.ts';
import { hasCustomSounds, toShareHash } from '../core/share.ts';
import { songSegments, type Segment } from '../core/schedule.ts';
import type { Project } from '../core/types.ts';
import { deleteProject, listProjects, saveProject } from '../state/storage.ts';
import type { Store } from '../state/store.ts';
import { button, download, h, iconButton, segmented, toast } from './dom.ts';
import { openSheet } from './sheet.ts';
import { settingsSheet } from './sheets.ts';

export interface ProjectActions {
  open: (project: Project) => Promise<void>;
  help: () => void;
}

const fileName = (name: string, extension: string) =>
  `${name.trim().replace(/[\\/:*?"<>|]+/g, '-') || 'musicbox'}.${extension}`;

const PUBLIC_URL = 'https://cheezuts.github.io/MusicBox/';
/** Au-delà, plusieurs messageries coupent le lien. */
const LONG_LINK = 4000;

async function shareLink(project: Project): Promise<string> {
  // Ouverte par double-clic, l'app n'a pas d'adresse que d'autres puissent visiter.
  const page = location.protocol === 'file:' ? PUBLIC_URL : location.origin + location.pathname;
  return page + (await toShareHash(project));
}

const date = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

function importProject(actions: ProjectActions, onDone: () => void): void {
  const input = h('input', { type: 'file', accept: '.musicbox,.json,application/json' });
  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const project = parseProject(JSON.parse(await file.text()));
      // Un import n'écrase jamais un projet existant.
      await actions.open({ ...project, id: emptyProject().id });
      onDone();
    } catch (error) {
      toast(error instanceof SyntaxError ? 'Fichier illisible.' : (error as Error).message);
    }
  });
  input.click();
}

export function exportSheet(store: Store): void {
  let scope: 'song' | 'block' = store.state.project.song.length ? 'song' : 'block';
  const segments = (): Segment[] =>
    scope === 'song' ? songSegments(store.state.project) : [{ block: store.block, itemId: '' }];
  const title = () =>
    scope === 'song' ? store.state.project.name : `${store.state.project.name} - ${store.block.name}`;

  const { project: shared } = store.state;
  // Préparé d'avance : Safari n'autorise partage et copie que dans l'instant du toucher.
  let link = '';
  const share = button('Partager par lien', () => void sendLink(), { icon: 'link' });
  share.disabled = true;
  const linkField = h('input', {
    type: 'text',
    readonly: true,
    hidden: true,
    'aria-label': 'Lien de partage',
  });
  const sendLink = async () => {
    try {
      if (matchMedia('(pointer: coarse)').matches && 'share' in navigator) {
        await navigator.share({ title: shared.name, url: link });
        return;
      }
      await navigator.clipboard.writeText(link);
      toast(
        link.length > LONG_LINK ? 'Lien copié. Il est long : vérifiez qu’il arrive entier.' : 'Lien copié.',
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      linkField.hidden = false;
      linkField.select();
      toast('Copie automatique impossible : copiez le lien affiché.');
    }
  };
  shareLink(shared)
    .then((url) => {
      link = url;
      linkField.value = url;
      share.disabled = false;
    })
    .catch(() => toast('Partage par lien indisponible sur ce navigateur.'));

  const exportMidi = (split: boolean) => {
    if (!segments().length) return void toast('Le morceau est vide : ajoutez-y des blocs.');
    const name = split ? `${title()} - pistes` : title();
    download(
      toMidi(segments(), store.state.project.tempo, title(), split),
      fileName(name, 'mid'),
      'audio/midi',
    );
  };

  openSheet('Exporter', () => {
    const wav = button(
      'Audio WAV',
      async () => {
        if (!segments().length) return void toast('Le morceau est vide : ajoutez-y des blocs.');
        wav.disabled = true;
        try {
          download(await renderWav(store.state.project, segments()), fileName(title(), 'wav'), 'audio/wav');
        } catch {
          toast('Export audio impossible sur cet appareil : morceau trop long ?');
        } finally {
          wav.disabled = false;
        }
      },
      { icon: 'sound' },
    );
    return [
      segmented(
        'Contenu à exporter',
        [
          { id: 'song', name: 'Tout le morceau' },
          { id: 'block', name: `Bloc « ${store.block.name} »` },
        ],
        scope,
        (value) => (scope = value),
      ),
      h('div', { class: 'menu' }, wav),
      h('h3', {}, 'MIDI pour un logiciel de MAO'),
      h(
        'p',
        { class: 'hint' },
        'Le MIDI contient les notes, pas le son : dans Reaper ou un autre logiciel, c’est une batterie virtuelle qui les joue.',
      ),
      h(
        'div',
        { class: 'menu' },
        button('Toute la batterie sur une piste', () => exportMidi(false), { icon: 'drum' }),
        button('Une piste par élément', () => exportMidi(true), { icon: 'song' }),
      ),
      h('h3', {}, 'Projet modifiable'),
      h(
        'div',
        { class: 'menu' },
        share,
        linkField,
        button(
          'Fichier .musicbox',
          () => {
            const { project } = store.state;
            download(JSON.stringify(project), fileName(project.name, 'musicbox'), 'application/json');
          },
          { icon: 'export' },
        ),
      ),
      h(
        'p',
        { class: 'hint' },
        hasCustomSounds(shared)
          ? 'Le lien ne contient pas vos sons importés : pour les garder, envoyez le fichier .musicbox.'
          : 'Le lien contient une copie du projet : vos modifications suivantes n’y apparaîtront pas.',
      ),
    ];
  });
}

export function menuSheet(store: Store, actions: ProjectActions): void {
  const list = h('ul', { class: 'project-list' });
  const sheet = openSheet('MusicBox', () => {
    const leave = (action: () => void) => () => {
      sheet.close();
      action();
    };
    return [
      h(
        'div',
        { class: 'menu' },
        button(
          'Nouveau projet',
          leave(() => void actions.open(emptyProject())),
          { icon: 'plus' },
        ),
        button(
          'Exporter',
          leave(() => exportSheet(store)),
          { icon: 'export' },
        ),
        button('Importer un fichier .musicbox', () => importProject(actions, sheet.close), {
          icon: 'import',
        }),
        button(
          'Paramètres',
          leave(() => settingsSheet(store)),
          { icon: 'settings' },
        ),
        button('Aide', leave(actions.help), { icon: 'help' }),
      ),
      h('h3', {}, 'Mes projets'),
      h('p', { class: 'hint' }, 'Enregistrés automatiquement sur cet appareil.'),
      list,
    ];
  });

  const fill = async () => {
    const projects = await listProjects();
    list.replaceChildren(
      ...projects.map((project) => {
        const current = project.id === store.state.project.id;
        return h(
          'li',
          { class: current ? 'current' : '' },
          h(
            'button',
            { type: 'button', onClick: () => (sheet.close(), current || void actions.open(project)) },
            h('b', {}, project.name || 'Sans titre'),
            h('small', {}, current ? 'Ouvert' : date.format(project.updatedAt)),
          ),
          !current &&
            iconButton('trash', `Supprimer ${project.name}`, async () => {
              await deleteProject(project.id);
              await fill();
              toast(`« ${project.name} » supprimé.`, {
                label: 'Annuler',
                run: () =>
                  void saveProject(project)
                    .then(() => saveProject(store.state.project))
                    .then(fill),
              });
            }),
        );
      }),
    );
  };
  void saveProject(store.state.project)
    .then(fill)
    .catch(() =>
      list.replaceChildren(
        h('li', { class: 'hint' }, 'Stockage indisponible : pensez à exporter votre projet.'),
      ),
    );
}
