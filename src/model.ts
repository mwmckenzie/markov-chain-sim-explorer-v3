import layout from './data/layout.json';
import data from './data/model.json';
import { readable } from './names';
import { withVaccination } from './vaccination';

export type Kind = 'node' | 'connector' | 'splitter' | 'sensor' | 'pump' | 'source' | 'sink' | 'adjuster' | 'dual';

/** How an adjuster turns a signal into a chance: it follows the signal slowly, then maps it to a range. */
export interface Lag {
  step: number;
  obs: [number, number];
  map: [number, number];
  freq: number;
  damp: number;
  response: number;
}

/** One part, as it was saved in the Unity scene of version 2. Other parts are given by their place in the list. */
export interface Part {
  kind: Kind;
  /** the label in the Unity scene */
  label: string;
  /** the name people see */
  name: string;
  x: number;
  y: number;
  pool?: number;
  /** connector: the chance it starts with, whether it is kept between 0 and 1, and where it leads */
  baseline?: number;
  clamped?: boolean;
  to?: number | null;
  /** node, source, sensor, splitter, dual, pump: the connectors it sends through */
  out?: number[];
  /** sensor, dual: the parts it reads */
  reads?: number[];
  /** dual: add, subtract, multiply or divide */
  op?: 0 | 1 | 2 | 3;
  /** pump: the node it takes people from */
  source?: number;
  /** adjuster: the connector whose chance it sets */
  target?: number;
  lag?: Lag;
  /** one of the few parts far to the right that count the days */
  clock?: boolean;
}

export interface Model {
  parts: Part[];
  /** from, to, and how strongly the line is drawn */
  lines: [from: number, to: number, alpha: number][];
}

/** The order of the parts is also the order in which they act, so it must not change. */
export const model = withVaccination(data as unknown as Model);
// Places since the lines are curved. Parts that are not listed are where they were in version 2.
for (const [i, [x, y]] of Object.entries(layout as unknown as Record<string, [number, number]>)) Object.assign(model.parts[Number(i)]!, { x, y });
const sender = new Map(model.parts.flatMap((p) => (p.out ?? []).map((c) => [c, p] as const)));
for (const p of model.parts) {
  if (p.x > -4000) p.clock = true;
  p.name = readable(p.kind, p.label, p.target === undefined ? undefined : sender.get(p.target)?.label);
}

/** One line of the network: from a part, through a connector if there is one, to another part (or to a connector it sets). */
export interface Flow {
  from: number;
  to: number;
  via?: number;
  /** carries people, not just a number */
  people: boolean;
}
const carries = (i: number) => ['node', 'splitter', 'pump'].includes(model.parts[i]!.kind);
export const flows: Flow[] = [
  ...model.parts.flatMap((p, from) =>
    (p.out ?? []).flatMap((via) => {
      const to = model.parts[via]!.to; // some connectors lead nowhere: test results are thrown away after a day
      // A pump gets a number: how many people it should move out of a group.
      return to == null ? [] : [{ from, via, to, people: carries(from) && carries(to) && model.parts[to]!.kind !== 'pump' }];
    }),
  ),
  // What sensors, pumps and adjusters are linked to, without a connector in between.
  ...model.lines.flatMap(([a, b]) => {
    const [p, q] = [model.parts[a]!, model.parts[b]!];
    if (p.kind === 'connector' || (q.kind === 'connector' && p.kind !== 'adjuster') || p.out?.includes(b)) return [];
    return [{ from: a, to: b, people: carries(a) && q.kind === 'pump' }];
  }),
];
