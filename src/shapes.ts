// The shapes and colors of the parts. One unit is one unit of the Unity scene.
import type { Kind } from './model';

export type Shown = Exclude<Kind, 'connector'>;
export interface Look {
  sides: number; // 0 is a circle
  radius: number;
  /** the smallest radius on the screen, in pixels */
  least: number;
  fill: string | null;
  line: string;
  /** which names are placed first when there is not enough room for all */
  rank: number;
}
export const INK = '#111c30';
export const LOOKS: Record<Shown, Look> = {
  node: { sides: 0, radius: 10, least: 6.5, fill: '#ffffff', line: INK, rank: 0 },
  sink: { sides: 6, radius: 7, least: 5, fill: '#ff6f6f', line: INK, rank: 1 },
  splitter: { sides: 3, radius: 8.5, least: 6, fill: '#ffa24a', line: INK, rank: 2 },
  source: { sides: 6, radius: 7, least: 5, fill: '#57d98d', line: INK, rank: 3 },
  pump: { sides: 4, radius: 7, least: 5, fill: '#57d98d', line: INK, rank: 3 },
  dual: { sides: 5, radius: 7, least: 5, fill: '#e58bf5', line: INK, rank: 4 },
  adjuster: { sides: 4, radius: 6.5, least: 5, fill: null, line: '#e58bf5', rank: 5 },
  sensor: { sides: 5, radius: 7, least: 5, fill: '#5cc8f7', line: INK, rank: 6 },
};

export const KINDS: [kind: Shown, name: string, what: string][] = [
  ['node', 'Node', 'A group of people, such as everyone who is susceptible.'],
  ['splitter', 'Splitter', 'Sends people different ways: stay another day, or move on.'],
  ['sensor', 'Sensor', 'Reads a number somewhere, without changing it.'],
  ['adjuster', 'Adjuster', 'Changes the chance on a connector while the model runs.'],
  ['dual', 'Dual sensor', 'Reads two numbers and combines them, such as a part of a total.'],
  ['pump', 'Pump', 'Gets a number and moves that many people out of a group.'],
  ['source', 'Source', 'Holds a setting, such as how easily the disease spreads.'],
  ['sink', 'Sink', 'Adds up what flows in, such as all tests of a day.'],
];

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

/** The same shape for the key and the page, with a radius in pixels. */
export function shape(kind: Shown, r: number, cls = '') {
  const { sides, fill, line } = LOOKS[kind];
  const attrs = { class: `shape ${kind} ${cls}`, fill: fill ?? 'none', stroke: line, 'stroke-width': r * (fill ? 0.18 : 0.26), 'stroke-linejoin': 'round' };
  return sides ? svg('polygon', { points: corners(sides, r).map((p) => p.map((v) => v.toFixed(1)).join()).join(' '), ...attrs }) : svg('circle', { r, ...attrs });
}

/** A small picture of a part. */
export function icon(kind: Shown) {
  const pic = svg('svg', { viewBox: '-12 -12 24 24', 'aria-hidden': 'true', class: 'icon' });
  pic.append(shape(kind, kind === 'node' ? 8.5 : kind === 'splitter' ? 10.5 : 9.5));
  return pic;
}
