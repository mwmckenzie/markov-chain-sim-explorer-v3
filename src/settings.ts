// Everything that can be set, sorted by kind of part and then by what it is for.
import { Machine } from './machine';
import type { Draw } from './machine';
import { model } from './model';
import type { Kind } from './model';
import { limit, POPULATION } from './vaccination';

export interface Setting {
  kind: Extract<Kind, 'node' | 'source' | 'splitter' | 'adjuster'>;
  group: string;
  name: string;
  /** the part it belongs to */
  part: number;
  unit: 'people' | '%' | 'number';
  min: number;
  max: number;
  step: number;
  /** a daily chance to leave: the average stay can be shown in days */
  stay?: boolean;
  start: number;
  value: number;
  /** Gives the value to a machine. People are only placed before the first day. */
  apply: (machine: Machine) => void;
}

const f = Math.fround;
const find = (name: string) => {
  const i = model.parts.findIndex((p) => p.kind !== 'connector' && p.name === name);
  if (i < 0) throw new Error(`No part is called ${name}`);
  return i;
};
type Range = [min: number, max: number, step: number];
type Rest = Pick<Setting, 'kind' | 'group' | 'name' | 'part' | 'unit' | 'start'> & { stay?: boolean };
const setting = (rest: Rest, [min, max, step]: Range, apply: (m: Machine, value: number) => void): Setting => {
  const s: Setting = { ...rest, min, max, step, value: rest.start, apply: (m) => apply(m, s.value) };
  return s;
};

/** How many people a group has at the start. */
const people = (group: string, name: string, range: Range) => {
  const part = find(name);
  return setting({ kind: 'node', group, name, part, unit: 'people', start: model.parts[part]!.pool ?? 0 }, range, (m, v) => {
    if (m.day === 0) m.state[part]!.pool = v;
  });
};

/** All spread rates are also multiplied by one number, "How easily it spreads". */
export const spread = { value: 1 };
const source = (group: string, name: string, range: Range, times: () => number = () => 1) => {
  const part = find(name);
  return setting({ kind: 'source', group, name, part, unit: 'number', start: model.parts[part]!.pool! }, range, (m, v) => (m.state[part]!.pool = f(v * times())));
};

/** The chance that a splitter sends someone to a certain part. */
const chance = (group: string, name: string, splitter: string, to: string, range: Range, stay = false) => {
  const part = find(splitter), goal = find(to), c = model.parts[part]!.out!.find((o) => model.parts[o]!.to === goal)!;
  return setting({ kind: 'splitter', group, name, part, unit: '%', stay, start: model.parts[c]!.baseline! }, range, (m, v) => (m.state[c]!.baseline = m.state[c]!.chance = f(v)));
};

const most = (group: string, name: string, adjuster: string, range: Range, vaccines = false) => {
  const part = find(adjuster);
  return setting({ kind: 'adjuster', group, name, part, unit: '%', start: model.parts[part]!.lag!.map[1] }, range, (m, v) => Object.assign(m.parts[part]!.lag!, vaccines ? limit(v) : { map: [0, v] }));
};
const full = (group: string, name: string, adjuster: string, range: Range) => {
  const part = find(adjuster);
  return setting({ kind: 'adjuster', group, name, part, unit: 'number', start: model.parts[part]!.lag!.obs[1] }, range, (m, v) => (m.parts[part]!.lag!.obs = [0, v]));
};

const COURSE = 'Course of the disease', LOSS = 'Losing protection', TESTED = 'Who gets tested', WRONG = 'Wrong test results';
const SPREAD: Range = [0, 5, 0.01], SHARE: Range = [0, 1, 0.01], WRONGLY: Range = [0, 0.5, 0.005], LEAVE: Range = [0.02, 1, 0.01], FADE: Range = [0, 0.02, 0.0001];
const groups = ['Symptomatic', 'Asymptomatic', 'Exposed', 'Susceptible', 'Recovered'];

export const settings: Setting[] = [
  people('Not infected', 'Susceptible people', [0, POPULATION, 100]),
  people('Not infected', 'Recovered people', [0, POPULATION, 100]),
  people('Not infected', 'Vaccinated people', [0, POPULATION, 100]),
  people('Infected', 'Exposed people', [0, 10000, 10]),
  people('Infected', 'Asymptomatic people', [0, 5000, 10]),
  people('Infected', 'Symptomatic people', [0, 5000, 10]),
  people('Infected', 'Hospitalized people', [0, 1000, 1]),
  people('Infected', 'Critical cases', [0, 500, 1]),
  people('Deceased', 'Deceased people', [0, 1000, 1]),

  ...['Asymptomatic', 'Symptomatic', 'Hospital', 'Critical'].map((g) => source('New infections a day from one person', `${g} spread rate`, SPREAD, () => spread.value)),
  source('Vaccinations a day for each positive test', 'Vaccination rate', [0, 20, 0.5]),

  chance(COURSE, 'Incubation ends', 'Incubation ends', 'Severe or mild', LEAVE, true),
  chance(COURSE, 'Severe cases', 'Severe or mild', 'Critical or hospital', [0, 0.1, 0.0005]),
  chance(COURSE, 'Severe cases that turn critical at once', 'Critical or hospital', 'Critical cases', [0, 0.5, 0.001]),
  chance(COURSE, 'Mild cases without symptoms', 'Symptoms or none', 'Asymptomatic people', SHARE),
  chance(COURSE, 'Asymptomatic recovery', 'Asymptomatic recovery', 'Recovered people', LEAVE, true),
  chance(COURSE, 'Symptomatic recovery', 'Symptomatic recovery', 'Recovered people', LEAVE, true),
  chance(COURSE, 'Hospital recovery', 'Hospital recovery', 'Recovered people', LEAVE, true),
  chance(COURSE, 'Critical care ends', 'Critical care ends', 'Death or recovery', LEAVE, true),
  chance(COURSE, 'Deaths after critical care', 'Death or recovery', 'Deceased people', SHARE),
  chance(LOSS, 'Immunity wears off', 'Immunity wears off', 'Susceptible people', FADE, true),
  chance(LOSS, 'Vaccine wears off', 'Vaccine wears off', 'Susceptible people', FADE, true),
  chance(TESTED, 'Hospital patients tested a day', 'Hospital testing', 'Hospital test results', SHARE),
  chance(TESTED, 'Critical cases tested a day', 'Critical testing', 'Critical test results', SHARE),
  ...['Symptomatic', 'Asymptomatic', 'Hospital', 'Critical', 'Exposed'].map((g) => chance(WRONG, `${g}: infection missed`, `${g} test results`, `${g} false negatives`, WRONGLY)),
  chance(WRONG, 'Exposed: infection found', 'Exposed test results', 'Exposed positives', SHARE),
  ...['Susceptible', 'Recovered'].map((g) => chance(WRONG, `${g}: false alarm`, `${g} test results`, `${g} false positives`, WRONGLY)),

  ...groups.map((g) => most('Most people tested a day', g, `${g} testing rate`, [0, 0.5, 0.005])),
  ...groups.map((g) => full('Positive tests a day that bring full testing', g, `${g} testing rate`, [1, 200, 1])),
  ...['Susceptible', 'Recovered'].map((g) => most('Most people vaccinated a day', g, `${g} vaccination rate today`, [0, 0.05, 0.001], true)),
];

export const population = settings.filter((s) => s.kind === 'node');
export const exposed = population.find((s) => s.name === 'Exposed people')!;

/** A machine that can be changed without changing the model. */
export function newMachine(draw: Draw): Machine {
  const m = new Machine({ ...model, parts: model.parts.map((p) => (p.lag ? { ...p, lag: { ...p.lag } } : p)) }, draw);
  for (const s of settings) if (s.value !== s.start || s.kind === 'source') s.apply(m);
  return m;
}

/** Shares whole people out by weight, without going above the caps. */
function share(amount: number, weights: number[], caps: number[]): number[] {
  const got = weights.map(() => 0);
  const w = weights.some((v) => v > 0) ? weights : weights.map(() => 1);
  let left = amount;
  while (left > 0) {
    const open = got.map((_, i) => i).filter((i) => got[i]! < caps[i]! && w[i]! > 0);
    const list = open.length ? open : got.map((_, i) => i).filter((i) => got[i]! < caps[i]!);
    if (!list.length) break;
    const sum = list.reduce((s, i) => s + (w[i]! || 1), 0), now = left;
    for (const i of list) {
      const more = Math.min(caps[i]! - got[i]!, Math.floor((now * (w[i]! || 1)) / sum));
      got[i]! += more;
      left -= more;
    }
    // What is left after rounding down goes to the largest groups, one each.
    if (left === now || left < list.length) for (const i of [...list].sort((a, b) => w[b]! - w[a]!)) if (left > 0 && got[i]! < caps[i]!) (got[i]!++, left--);
  }
  return got;
}

/**
 * Sets one group and lets the others make room, so that the total stays the same. The large groups (`reserve`) give and
 * take in proportion to their size. The small ones only change when the large ones are empty or held.
 */
export function balance(values: readonly number[], i: number, to: number, held: ReadonlySet<number>, caps: readonly number[], reserve: readonly number[]): number[] {
  const total = values.reduce((a, b) => a + b, 0), out = [...values];
  const others = values.map((_, k) => k).filter((k) => k !== i && !held.has(k));
  const free = total - values.reduce((s, v, k) => s + (k !== i && held.has(k) ? v : 0), 0);
  const room = others.reduce((s, k) => s + caps[k]!, 0);
  out[i] = Math.max(0, free - room, Math.min(caps[i]!, free, Math.round(to)));
  const rest = free - out[i]!;
  const large = others.filter((k) => reserve.includes(k)), small = others.filter((k) => !reserve.includes(k));
  const kept = small.reduce((s, k) => s + values[k]!, 0);
  const give = (list: number[], amount: number) => share(amount, list.map((k) => values[k]!), list.map((k) => caps[k]!)).forEach((v, n) => (out[list[n]!] = v));
  const wanted = large.length ? Math.max(0, rest - kept) : 0, most = large.reduce((s, k) => s + caps[k]!, 0);
  give(large, Math.min(wanted, most));
  if (rest - Math.min(wanted, most) !== kept) give(small, rest - Math.min(wanted, most));
  return out;
}
