// The shapes of the parts, with the sizes and colors of the Unity version. One unit is one unit of the Unity scene.
import type { Kind } from './model';

export interface Look {
  sides: number; // 0 is a circle
  radius: number;
  fill: string | null;
  /** the dark (adjuster: pink) line inside the edge: outer radius and width */
  line: [radius: number, width: number, color: string];
  /** outer radius and width of the dashed outlines */
  locked: [radius: number, width: number];
  selected: [radius: number, width: number];
  label: [x: number, y: number, size: number, font: 'Open Sans' | 'Arimo'];
  value: [size: number, color: string];
  /** place of the three small buttons, seen from the center */
  controls: [x: number, y: number];
}

const small = { line: [5, 1, '#000'], locked: [6.8, 1], selected: [8, 1], value: [2, '#000'] } satisfies Partial<Look>;

export const LOOKS: Record<Exclude<Kind, 'connector'>, Look> = {
  node: { sides: 0, radius: 10, fill: '#fff', line: [10, 1.83, '#000'], locked: [12, 1.83], selected: [14, 1.83], label: [8, 8.9, 7, 'Open Sans'], value: [5, '#000'], controls: [14, 18] },
  splitter: { sides: 3, radius: 8, fill: 'url(#splitter)', line: [7, 1, '#000'], locked: [10, 1], selected: [12, 1], label: [4, 7.3, 6, 'Arimo'], value: [2, '#000'], controls: [10, 16] },
  sensor: { ...small, sides: 5, radius: 6, fill: '#00dffe', label: [4, 6, 4, 'Open Sans'], controls: [10, 14] },
  dual: { ...small, sides: 5, radius: 6, fill: '#fd00ee', label: [4, 6, 4, 'Open Sans'], controls: [10, 14] },
  source: { ...small, sides: 6, radius: 6, fill: '#00ff50', label: [4, 6, 4, 'Open Sans'], controls: [10, 14] },
  sink: { ...small, sides: 6, radius: 6, fill: '#fe0000', label: [4, 5.9, 4, 'Open Sans'], value: [2, '#fff'], controls: [10, 14] },
  pump: { ...small, sides: 4, radius: 6, fill: '#00fd50', locked: [7, 1], label: [4, 5, 4, 'Open Sans'], controls: [10, 13] },
  adjuster: { ...small, sides: 4, radius: 5, fill: null, line: [5, 1, '#fe00ee'], locked: [6.5, 1], label: [4, 5, 4, 'Arimo'], value: [2, '#fff'], controls: [10, 13] },
};

/** Corners of a regular shape that stands on its base, with y pointing down. */
export const corners = (sides: number, r: number) =>
  Array.from({ length: sides }, (_, i) => {
    const a = (i * 2 * Math.PI) / sides;
    return [r * Math.sin(a), -r * Math.cos(a)] as const;
  });

const NS = 'http://www.w3.org/2000/svg';
export function svg(tag: string, attrs: Record<string, string | number> = {}, text?: string) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  if (text !== undefined) e.textContent = text;
  return e;
}

/** The same shape for the legend and the page. */
export function shape(kind: Exclude<Kind, 'connector'>, scale: number, cls = '') {
  const { sides, radius, fill, line } = LOOKS[kind];
  const g = svg('g', { class: `shape ${kind} ${cls}` });
  const one = (r: number, attrs: Record<string, string | number>) => {
    r *= scale;
    g.append(sides ? svg('polygon', { points: corners(sides, r).map((p) => p.map((v) => v.toFixed(1)).join()).join(' '), ...attrs }) : svg('circle', { r, ...attrs }));
  };
  if (fill) one(radius, { fill });
  one(sides ? line[0] : line[0] - line[1] / 2, { fill: 'none', stroke: line[2], 'stroke-width': line[1] * scale });
  return g;
}
