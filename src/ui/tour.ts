import type { Store, View } from '../state/store.ts';
import { h } from './dom.ts';

const DONE_KEY = 'musicbox:tour';

const STEPS: { view: View; target: string; title: string; text: string }[] = [
  {
    view: 'grid',
    target: '.play',
    title: 'Écoutez d’abord',
    text: 'Un morceau d’exemple est déjà prêt. Lancez la lecture : tout ce que vous changez s’entend aussitôt.',
  },
  {
    view: 'grid',
    target: '.lanes',
    title: 'Posez vos notes',
    text: 'Touchez une case pour ajouter ou retirer une note. Appui long puis glissez pour en remplir plusieurs, ou pour déplacer une note.',
  },
  {
    view: 'grid',
    target: '.tools',
    title: 'Nuancez',
    text: 'Choisissez la valeur de la grille, puis accent, ghost note, flam ou roulement. Changer de grille n’efface jamais vos notes.',
  },
  {
    view: 'grid',
    target: '.bars',
    title: 'Allongez le bloc',
    text: 'Dupliquez une mesure pour la varier. Touchez deux fois une mesure pour l’insérer, l’extraire ou la supprimer.',
  },
  {
    view: 'kit',
    target: '.kit-stage',
    title: 'Jouez en direct',
    text: 'Tapez sur la batterie. Avec Enregistrer, vos frappes s’inscrivent dans le bloc, calées sur la grille.',
  },
  {
    view: 'song',
    target: '.song-arrangement',
    title: 'Assemblez le morceau',
    text: 'Ajoutez les blocs, réordonnez-les en les glissant, répétez-les. Choisissez « Morceau » à côté de la lecture pour tout enchaîner.',
  },
];

export const tourSeen = (): boolean => localStorage.getItem(DONE_KEY) === '1';

export function startTour(store: Store): void {
  let index = 0;
  const hole = h('div', { class: 'tour-hole' });
  const card = h('div', { class: 'tour-card' });
  const dialog = h(
    'dialog',
    { class: 'tour', 'aria-label': 'Visite guidée', onClose: () => finish() },
    hole,
    card,
  );

  const finish = () => {
    localStorage.setItem(DONE_KEY, '1');
    window.removeEventListener('resize', position);
    dialog.remove();
    store.setUi({ view: 'grid' });
  };

  const position = () => {
    const box = document.querySelector(STEPS[index].target)?.getBoundingClientRect();
    if (!box) return;
    const pad = 6;
    const left = Math.max(4, box.left - pad);
    const top = Math.max(4, box.top - pad);
    const bottom = Math.min(innerHeight - 4, box.bottom + pad);
    Object.assign(hole.style, {
      left: `${left}px`,
      top: `${top}px`,
      width: `${Math.min(innerWidth - 4, box.right + pad) - left}px`,
      height: `${bottom - top}px`,
    });
    // La carte se place du côté où il reste le plus de place.
    const below = innerHeight - bottom > top;
    const height = card.offsetHeight;
    const wanted = below ? bottom + 12 : top - height - 12;
    card.style.top = `${Math.min(innerHeight - height - 12, Math.max(12, wanted))}px`;
  };

  const show = () => {
    const { view, title, text } = STEPS[index];
    store.setUi({ view });
    const last = index === STEPS.length - 1;
    card.replaceChildren(
      h('small', {}, `${index + 1} sur ${STEPS.length}`),
      h('h2', {}, title),
      h('p', {}, text),
      h(
        'div',
        {},
        !last && h('button', { type: 'button', class: 'btn', onClick: () => dialog.close() }, 'Passer'),
        h(
          'button',
          {
            type: 'button',
            class: 'btn primary',
            autofocus: true,
            onClick: () => (last ? dialog.close() : (index++, show())),
          },
          last ? 'Commencer' : 'Suivant',
        ),
      ),
    );
    requestAnimationFrame(position);
  };

  document.body.append(dialog);
  dialog.showModal();
  window.addEventListener('resize', position);
  show();
}
