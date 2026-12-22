import { h } from './dom.ts';

const HOLD_MS = 240;
const MOUSE_SLOP = 5;
const TOUCH_SLOP = 9;

export interface DragOptions {
  /** `hold` : appui long au doigt ; `vertical` : départ dès que le doigt quitte la bande horizontale. */
  touch: 'hold' | 'vertical';
  ghost: () => { label: string; color: string };
  move: (x: number, y: number) => void;
  drop: (x: number, y: number) => void;
  end?: () => void;
}

export const vibrate = (ms: number): void => {
  if (document.documentElement.dataset.haptics !== 'off') navigator.vibrate?.(ms);
};

/** Glisser-déposer unifié souris / doigt / stylet (l'API HTML5 ne fonctionne pas au tactile). */
export function draggable(element: HTMLElement, options: DragOptions): void {
  let ghost: HTMLElement | null = null;
  let holdTimer = 0;
  let pointerId = -1;
  let startX = 0;
  let startY = 0;

  const begin = (x: number, y: number) => {
    const { label, color } = options.ghost();
    ghost = h('div', { class: 'drag-ghost', style: { '--color': color } }, label);
    document.body.append(ghost);
    document.body.classList.add('dragging');
    element.classList.add('drag-source');
    vibrate(12);
    follow(x, y);
  };

  const follow = (x: number, y: number) => {
    ghost!.style.transform = `translate(${x}px, ${y}px)`;
    options.move(x, y);
  };

  const finish = () => {
    clearTimeout(holdTimer);
    pointerId = -1;
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', finish);
    if (!ghost) return;
    ghost.remove();
    ghost = null;
    document.body.classList.remove('dragging');
    element.classList.remove('drag-source');
    options.end?.();
  };

  const onMove = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return;
    if (ghost) return follow(event.clientX, event.clientY);
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (event.pointerType === 'mouse') {
      if (Math.hypot(dx, dy) > MOUSE_SLOP) begin(event.clientX, event.clientY);
    } else if (options.touch === 'vertical') {
      if (Math.abs(dy) > TOUCH_SLOP && Math.abs(dy) > Math.abs(dx)) begin(event.clientX, event.clientY);
    } else if (Math.hypot(dx, dy) > TOUCH_SLOP) {
      finish();
    }
  };

  const onUp = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return;
    const dragged = ghost !== null;
    finish();
    if (!dragged) return;
    const swallow = (click: Event) => {
      click.stopPropagation();
      click.preventDefault();
    };
    window.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 50);
    options.drop(event.clientX, event.clientY);
  };

  element.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || pointerId !== -1) return;
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', finish);
    if (event.pointerType !== 'mouse' && options.touch === 'hold') {
      holdTimer = window.setTimeout(() => begin(startX, startY), HOLD_MS);
    }
  });
  // Tant que le glisser est actif, le doigt ne doit plus faire défiler la page.
  element.addEventListener('touchmove', (event) => ghost && event.preventDefault(), { passive: false });
  element.addEventListener('contextmenu', (event) => event.preventDefault());
}
