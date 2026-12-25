import type { Kind } from './model';
import { shape, svg } from './shapes';

/** The legend of the Unity version, on a field of 450 by 650. */
export function legend(to: Element) {
  const rows: [Exclude<Kind, 'connector'>, string, number, number, number, number, number, 'Open Sans' | 'Arimo'][] = [
    ['node', 'Node', 83, 83, 121, 43, 33, 'Open Sans'],
    ['splitter', 'Splitter', 83, 221, 102, 191, 28, 'Arimo'],
    ['sensor', 'Sensor', 254, 226, 273, 198, 19, 'Open Sans'],
    ['pump', 'Pump', 83, 321, 102, 298, 19, 'Open Sans'],
    ['source', 'Source', 254, 321, 273, 293, 19, 'Open Sans'],
    ['adjuster', 'Adjuster', 83, 416, 102, 393, 19, 'Arimo'],
    ['dual', 'Dual Sensor', 254, 416, 273, 388, 19, 'Open Sans'],
    ['sink', 'Sink', 83, 512, 102, 484, 19, 'Open Sans'],
  ];
  for (const [kind, name, x, y, tx, ty, size, font] of rows) {
    const g = svg('g', { transform: `translate(${x} ${y})` });
    g.append(shape(kind, 4.71));
    to.append(g, svg('text', { x: tx, y: ty, 'font-size': size, 'font-family': `${font}, sans-serif`, 'dominant-baseline': 'middle' }, name));
  }
  to.append(
    svg('path', { d: 'M66 607H236', class: 'legend-line' }),
    svg('path', { d: 'M254 587l20 20-20 20-20-20Z', fill: '#fff' }),
    svg('text', { x: 288, y: 607, 'font-size': 25, 'font-family': 'Arimo, sans-serif', 'dominant-baseline': 'middle' }, 'Connector'),
  );
}
