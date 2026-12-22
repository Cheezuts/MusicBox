import { icon, type IconName } from './icons.ts';

type Child = Node | string | null | undefined | false;
type Props = Record<string, unknown>;

/** Crée un élément. `onX` ajoute un écouteur, `style` accepte des variables CSS, le texte n'est jamais du HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) {
      element.addEventListener(name.slice(2).toLowerCase(), value as EventListener);
    } else if (name === 'style') {
      for (const [property, setting] of Object.entries(value as Record<string, string>)) {
        element.style.setProperty(property, setting);
      }
    } else if (name === 'value') {
      (element as unknown as HTMLInputElement).value = String(value);
    } else {
      element.setAttribute(name, value === true ? '' : String(value));
    }
  }
  element.append(...children.filter((child): child is Node | string => Boolean(child)));
  return element;
}

export function iconButton(
  name: IconName,
  label: string,
  onClick: () => void,
  className = '',
): HTMLButtonElement {
  return h(
    'button',
    { type: 'button', class: `icon-btn ${className}`, 'aria-label': label, title: label, onClick },
    icon(name),
  );
}

export function button(
  label: string,
  onClick: () => void,
  options: { icon?: IconName; class?: string } = {},
) {
  return h(
    'button',
    { type: 'button', class: `btn ${options.class ?? ''}`, onClick },
    options.icon && icon(options.icon),
    h('span', {}, label),
  );
}

export function slider(options: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  format?: (value: number) => string;
  onInput: (value: number) => void;
}): HTMLElement {
  const format = options.format ?? String;
  const output = h('output', {}, format(options.value));
  const input = h('input', {
    type: 'range',
    min: options.min,
    max: options.max,
    step: options.step ?? 1,
    value: options.value,
    'aria-label': options.label,
  });
  const paint = () => {
    const ratio = (input.valueAsNumber - options.min) / (options.max - options.min);
    input.style.setProperty('--fill', `${ratio * 100}%`);
    output.textContent = format(input.valueAsNumber);
  };
  input.addEventListener('input', () => {
    paint();
    options.onInput(input.valueAsNumber);
  });
  paint();
  return h('label', { class: 'slider' }, h('span', {}, options.label), output, input);
}

export function toggle(label: string, checked: boolean, onChange: (checked: boolean) => void): HTMLElement {
  const input = h('input', { type: 'checkbox', role: 'switch', checked });
  input.addEventListener('change', () => onChange(input.checked));
  return h('label', { class: 'switch' }, h('span', {}, label), input);
}

export function segmented<T extends string>(
  label: string,
  options: readonly { id: T; name: string }[],
  value: T,
  onChange: (value: T) => void,
): HTMLElement {
  const buttons = options.map((option) =>
    h(
      'button',
      {
        type: 'button',
        'aria-pressed': String(option.id === value),
        onClick: () => {
          buttons.forEach((other, index) =>
            other.setAttribute('aria-pressed', String(options[index].id === option.id)),
          );
          onChange(option.id);
        },
      },
      option.name,
    ),
  );
  return h('div', { class: 'segmented', role: 'group', 'aria-label': label }, ...buttons);
}

export function select(
  label: string,
  groups: { name: string; options: { id: string; name: string }[] }[],
  value: string,
  onChange: (value: string) => void,
): HTMLSelectElement {
  const option = ({ id, name }: { id: string; name: string }) => h('option', { value: id }, name);
  const element = h(
    'select',
    { 'aria-label': label, onChange: () => onChange(element.value) },
    ...groups.flatMap((group): HTMLElement[] =>
      group.name
        ? [h('optgroup', { label: group.name }, ...group.options.map(option))]
        : group.options.map(option),
    ),
  );
  element.value = value;
  return element;
}

let toastTimer = 0;

export function toast(message: string, action?: { label: string; run: () => void }): void {
  document.querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  const element = h('div', { class: 'toast', role: 'status', popover: 'manual' }, message);
  if (action) {
    element.append(
      h('button', { type: 'button', onClick: () => (element.remove(), action.run()) }, action.label),
    );
  }
  document.body.append(element);
  // La couche supérieure garde le message visible au-dessus des panneaux ouverts.
  element.showPopover?.();
  toastTimer = window.setTimeout(() => element.remove(), 4000);
}

export function download(data: BlobPart, fileName: string, type: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = h('a', { href: url, download: fileName });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
