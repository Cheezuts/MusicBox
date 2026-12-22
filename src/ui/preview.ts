import { barTicks, blockTicks } from '../core/time.ts';
import type { Block } from '../core/types.ts';

const NS = 'http://www.w3.org/2000/svg';

/** Miniature des notes d'un bloc, ou d'une seule de ses mesures. */
export function preview(block: Block, bar?: number): SVGSVGElement {
  const start = bar === undefined ? 0 : bar * barTicks(block);
  const length = bar === undefined ? blockTicks(block) : barTicks(block);
  const rows = Math.max(3, block.tracks.length);
  const width = Math.max(60, barTicks(block) / 26);
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${length} ${rows * 100}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('class', 'preview');
  svg.setAttribute('aria-hidden', 'true');
  block.tracks.forEach((track, row) => {
    for (const note of track.notes) {
      if (note.tick < start || note.tick >= start + length) continue;
      const mark = document.createElementNS(NS, 'rect');
      mark.setAttribute('x', String(note.tick - start));
      mark.setAttribute('y', String(row * 100 + 18));
      mark.setAttribute('width', String(width));
      mark.setAttribute('height', '64');
      mark.setAttribute('opacity', note.dynamic === 'ghost' ? '0.45' : '1');
      svg.append(mark);
    }
  });
  return svg;
}
