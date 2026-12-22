import type { Player } from '../audio/player.ts';
import { DRUMS } from '../core/drums.ts';
import type { Store } from '../state/store.ts';
import type { GridView } from './grid.ts';
import type { KitView } from './kit.ts';
import { stepCursor } from './transport.ts';

export function setupKeyboard(
  store: Store,
  player: Player,
  grid: GridView,
  kit: KitView,
  play: () => void,
): void {
  const moveTrack = (delta: number) => {
    const last = store.block.tracks.length - 1;
    store.setUi({ cursorTrack: Math.min(last, Math.max(0, store.state.ui.cursorTrack + delta)) });
  };

  const commands: Record<string, () => void> = {
    z: () => store.undo(),
    y: () => store.redo(),
    c: grid.copySelection,
    v: grid.pasteSelection,
    d: grid.duplicateSelection,
  };

  const keys: Record<string, () => void> = {
    ' ': play,
    ArrowLeft: () => stepCursor(store, -1),
    ArrowRight: () => stepCursor(store, 1),
    ArrowUp: () => moveTrack(-1),
    ArrowDown: () => moveTrack(1),
    Home: () => store.setUi({ cursorTick: 0 }),
    Enter: grid.toggleAtCursor,
    Delete: grid.deleteSelection,
    Backspace: grid.deleteSelection,
    l: () => store.setUi({ loop: !store.state.ui.loop }),
    '1': () => store.setUi({ dynamic: 'normal', flam: false, roll: false }),
    '2': () => store.setUi({ dynamic: 'accent' }),
    '3': () => store.setUi({ dynamic: 'ghost' }),
    '4': () => store.setUi({ flam: !store.state.ui.flam, roll: false }),
    '5': () => store.setUi({ roll: !store.state.ui.roll, flam: false }),
    Escape: () => {
      if (store.state.ui.region || store.state.ui.selecting) store.setUi({ region: null, selecting: false });
      else player.stop();
    },
  };

  document.addEventListener('keydown', (event) => {
    const element = event.target as HTMLElement;
    if (element.closest('dialog, input, select, textarea') || event.altKey) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (event.ctrlKey || event.metaKey) {
      const command = key === 'z' && event.shiftKey ? () => store.redo() : commands[key];
      if (!command) return;
      event.preventDefault();
      return command();
    }
    // Entrée active le bouton qui a le focus ; Espace reste toujours lecture / pause.
    if (key === 'Enter' && element.closest('button')) return;
    // Sur un clavier AZERTY, la rangée des chiffres donne des symboles : on lit la touche physique.
    const digit = /^(?:Digit|Numpad)([1-5])$/.exec(event.code)?.[1];
    const action = keys[digit ?? key];
    if (action) {
      event.preventDefault();
      return action();
    }
    const drum = DRUMS.find((candidate) => candidate.key === event.code);
    if (drum && !event.repeat) kit.hit(drum.id);
  });
  // Les navigateurs déclenchent les boutons au relâchement d'Espace.
  document.addEventListener('keyup', (event) => {
    if (
      event.key === ' ' &&
      (event.target as HTMLElement).closest('button') &&
      !(event.target as HTMLElement).closest('dialog')
    )
      event.preventDefault();
  });
}
