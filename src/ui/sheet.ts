import { h, iconButton } from './dom.ts';

export interface Sheet {
  close: () => void;
  refresh: () => void;
}

/** Panneau modal : glisse depuis le bas sur mobile, centré sur grand écran. */
export function openSheet(title: string, build: (sheet: Sheet) => (Node | null)[]): Sheet {
  const body = h('div', { class: 'sheet-body' });
  const sheet: Sheet = {
    close: () => dialog.close(),
    refresh: () => body.replaceChildren(...build(sheet).filter((node): node is Node => node !== null)),
  };
  const dialog = h(
    'dialog',
    {
      class: 'sheet',
      'aria-label': title,
      onClose: () => dialog.remove(),
      onClick: (event: MouseEvent) => event.target === dialog && dialog.close(),
    },
    h(
      'header',
      {},
      h('h2', {}, title),
      iconButton('close', 'Fermer', () => dialog.close()),
    ),
    body,
  );
  sheet.refresh();
  document.body.append(dialog);
  dialog.showModal();
  return sheet;
}
