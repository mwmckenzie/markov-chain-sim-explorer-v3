import data from './data/model.json';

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
  label: string;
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
export const model = data as unknown as Model;
for (const p of model.parts) if (p.x > -4000) p.clock = true;
