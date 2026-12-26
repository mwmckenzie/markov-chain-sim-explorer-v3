// Everything that can be set, sorted by kind of part and then by what it is for.
//
// The numbers stand for Covid-19 before Omicron (the original strain to Delta), among people who have never met it, with
// no lockdowns or masks. The README lists the sources. Two things to know about the model:
//   - Everyone leaves a group with the same chance every day, so the average stay is 1 ÷ chance, and the median is about
//     0.7 of that.
//   - Severe cases go straight from exposed to the hospital. The people they infect before that are counted there.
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
  /** the number for Covid-19, which is used unless someone changes it */
  start: number;
  /** where that number comes from */
  why: string;
  /** the number of version 2 */
  old: number;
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
type Covid = [value: number, why: string];
type Rest = Pick<Setting, 'kind' | 'group' | 'name' | 'part' | 'unit' | 'old'> & { stay?: boolean };
const setting = (rest: Rest, [start, why]: Covid, [min, max, step]: Range, apply: (m: Machine, value: number) => void): Setting => {
  const s: Setting = { ...rest, start, why, min, max, step, value: start, apply: (m) => apply(m, s.value) };
  return s;
};

/** How many people a group has at the start. */
const people = (group: string, name: string, covid: Covid, range: Range) => {
  const part = find(name);
  return setting({ kind: 'node', group, name, part, unit: 'people', old: model.parts[part]!.pool ?? 0 }, covid, range, (m, v) => {
    if (m.day === 0) m.state[part]!.pool = v;
  });
};

/** All spread rates are also multiplied by one number, "How easily it spreads". */
export const spread = { value: 1 };
const source = (group: string, name: string, covid: Covid, range: Range, times: () => number = () => 1) => {
  const part = find(name);
  return setting({ kind: 'source', group, name, part, unit: 'number', old: model.parts[part]!.pool! }, covid, range, (m, v) => (m.state[part]!.pool = f(v * times())));
};

const connector = (splitter: string, to: string) => {
  const goal = find(to);
  return model.parts[find(splitter)]!.out!.find((o) => model.parts[o]!.to === goal)!;
};
const setChance = (m: Machine, c: number, v: number) => (m.state[c]!.baseline = m.state[c]!.chance = f(v));
/** The chance that a splitter sends someone to a certain part. */
const chance = (group: string, name: string, splitter: string, to: string, covid: Covid, range: Range, stay = false, also?: (m: Machine, v: number) => void) => {
  const c = connector(splitter, to);
  return setting({ kind: 'splitter', group, name, part: find(splitter), unit: '%', stay, old: model.parts[c]!.baseline! }, covid, range, (m, v) => {
    setChance(m, c, v);
    also?.(m, v);
  });
};

const most = (group: string, name: string, adjuster: string, covid: Covid, range: Range, vaccines = false) => {
  const part = find(adjuster);
  return setting({ kind: 'adjuster', group, name, part, unit: '%', old: model.parts[part]!.lag!.map[1] }, covid, range, (m, v) => Object.assign(m.parts[part]!.lag!, vaccines ? limit(v) : { map: [0, v] }));
};
const full = (group: string, name: string, adjuster: string, covid: Covid, range: Range) => {
  const part = find(adjuster);
  return setting({ kind: 'adjuster', group, name, part, unit: 'number', old: model.parts[part]!.lag!.obs[1] }, covid, range, (m, v) => (m.parts[part]!.lag!.obs = [0, v]));
};

// In version 2, a quarter of the tests of exposed people got lost between "missed" and "found". Now whoever is not
// missed is found, except with the numbers of version 2.
export const lost = { value: false };
const FOUND = connector('Exposed test results', 'Exposed positives'), HALF = model.parts[FOUND]!.baseline!;
const findRest = (m: Machine) => setChance(m, FOUND, lost.value ? HALF : 1);

const RATES = 'New infections a day from one person', COURSE = 'Course of the disease', LOSS = 'Losing protection', TESTED = 'Who gets tested', WRONG = 'Wrong test results';
const SPREAD: Range = [0, 3, 0.01], SHARE: Range = [0, 1, 0.01], MISSED: Range = [0, 1, 0.01], ALARM: Range = [0, 0.05, 0.0005], LEAVE: Range = [0.02, 1, 0.01], FADE: Range = [0, 0.02, 0.0001];
const NEW = 'A new disease: nobody has met it yet', times = () => spread.value;
const SCREENING = 'About as many as were tested in the US in early 2021, some 2 million a day';
const groups: [string, Covid][] = [
  ['Symptomatic', [0.07, 'So that one positive test comes from every four infections, as the CDC estimates']],
  ['Asymptomatic', [0.005, SCREENING]], ['Exposed', [0.005, SCREENING]], ['Susceptible', [0.005, SCREENING]], ['Recovered', [0.005, SCREENING]],
];

export const settings: Setting[] = [
  people('Not infected', 'Susceptible people', [99990, NEW], [0, POPULATION, 100]),
  people('Not infected', 'Recovered people', [0, NEW], [0, POPULATION, 100]),
  people('Not infected', 'Vaccinated people', [0, NEW], [0, POPULATION, 100]),
  people('Infected', 'Exposed people', [10, 'A handful of people bring it in'], [0, 10000, 10]),
  people('Infected', 'Asymptomatic people', [0, NEW], [0, 5000, 10]),
  people('Infected', 'Symptomatic people', [0, NEW], [0, 5000, 10]),
  people('Infected', 'Hospitalized people', [0, NEW], [0, 1000, 1]),
  people('Infected', 'Critical cases', [0, NEW], [0, 500, 1]),
  people('Deceased', 'Deceased people', [0, NEW], [0, 1000, 1]),

  source(RATES, 'Symptomatic spread rate', [0.61, 'With the other rates, one person infects 2.5 others while nobody is immune (CDC)'], SPREAD, times),
  source(RATES, 'Asymptomatic spread rate', [0.23, '38% of the rate with symptoms (Buitrago-Garcia, 2022)'], SPREAD, times),
  source(RATES, 'Hospital spread rate', [0.49, 'As many in total as with mild symptoms, because most were infected before the hospital'], SPREAD, times),
  source(RATES, 'Critical spread rate', [0.15, 'As many in total as with mild symptoms, because most were infected before the hospital'], SPREAD, times),
  source('Vaccinations a day for each positive test', 'Vaccination rate', [5, 'Roughly the US in 2021: 5 to 6 people fully vaccinated for each reported case'], [0, 20, 0.5]),

  chance(COURSE, 'Incubation ends', 'Incubation ends', 'Severe or mild', [0.25, 'Symptoms start after 6 days (CDC), but people can infect others about 2 days earlier'], LEAVE, true),
  chance(COURSE, 'Severe cases', 'Severe or mild', 'Critical or hospital', [0.051, '7.5 million hospital stays for 146.6 million infections in the US (CDC)'], [0, 0.2, 0.001]),
  chance(COURSE, 'Severe cases that need critical care', 'Critical or hospital', 'Critical cases', [0.25, 'A quarter of hospital patients needed intensive care in 2020 (CDC)'], SHARE),
  chance(COURSE, 'Mild cases without symptoms', 'Symptoms or none', 'Asymptomatic people', [0.3, 'Best estimate of the CDC. Studies range from 14 to 50%'], SHARE),
  chance(COURSE, 'Asymptomatic recovery', 'Asymptomatic recovery', 'Recovered people', [0.2, 'Taken to be the same as with symptoms'], LEAVE, true),
  chance(COURSE, 'Symptomatic recovery', 'Symptomatic recovery', 'Recovered people', [0.2, 'People can infect others for about 5 days (Hakki, 2022)'], LEAVE, true),
  chance(COURSE, 'Hospital recovery', 'Hospital recovery', 'Recovered people', [0.16, 'Median stay of 3 to 5 days without intensive care (CDC)'], LEAVE, true),
  chance(COURSE, 'Critical care ends', 'Critical care ends', 'Death or recovery', [0.05, 'Median stay of 10 to 14 days with intensive care (CDC)'], LEAVE, true),
  chance(COURSE, 'Deaths after critical care', 'Death or recovery', 'Deceased people', [0.49, 'So that 0.63% of all infected people die, as in the US until September 2021 (CDC). Includes deaths outside intensive care'], SHARE),
  chance(LOSS, 'Immunity wears off', 'Immunity wears off', 'Susceptible people', [0.00086, '79% are still protected from infection after 40 weeks (Lancet, 2023)'], FADE, true),
  chance(LOSS, 'Vaccine wears off', 'Vaccine wears off', 'Susceptible people', [0.003, '55% are still protected from infection after 6 months, 46% after 9 (Menegale, 2023)'], FADE, true),
  chance(TESTED, 'Hospital patients tested a day', 'Hospital testing', 'Hospital test results', [0.18, 'About one positive test for each stay'], SHARE),
  chance(TESTED, 'Critical cases tested a day', 'Critical testing', 'Critical test results', [0.057, 'About one positive test for each stay'], SHARE),
  ...['Symptomatic', 'Asymptomatic'].map((g) => chance(WRONG, `${g}: infection missed`, `${g} test results`, `${g} false negatives`, [0.2, 'A PCR test 3 days after symptoms start (Kucirka, 2020)'], MISSED)),
  ...['Hospital', 'Critical'].map((g) => chance(WRONG, `${g}: infection missed`, `${g} test results`, `${g} false negatives`, [0.12, 'First PCR test of patients, from 32 studies'], MISSED)),
  chance(WRONG, 'Exposed: infection missed', 'Exposed test results', 'Exposed false negatives', [0.85, 'A PCR test finds nothing on day 1 and still misses 67% on day 4 (Kucirka, 2020)'], MISSED, false, findRest),
  ...['Susceptible', 'Recovered'].map((g) => chance(WRONG, `${g}: false alarm`, `${g} test results`, `${g} false positives`, [0.001, 'Fewer than 1 in 1,000 tests, judging by the UK infection survey (ONS)'], ALARM)),

  ...groups.map(([g, covid]) => most('Most people tested a day', g, `${g} testing rate`, covid, [0, 0.5, 0.005])),
  ...groups.map(([g]) => full('Positive tests a day that bring full testing', g, `${g} testing rate`, [10, 'No data: the number of version 2'], [1, 200, 1])),
  ...['Susceptible', 'Recovered'].map((g) => most('Most people vaccinated a day', g, `${g} vaccination rate today`, [0.005, 'US peak in April 2021: 3.4 million doses a day for 330 million people, two doses each'], [0, 0.05, 0.001], true)),
];

export const population = settings.filter((s) => s.kind === 'node');
export const exposed = population.find((s) => s.name === 'Exposed people')!;

/** A machine that can be changed without changing the model. */
export function newMachine(draw: Draw): Machine {
  const m = new Machine({ ...model, parts: model.parts.map((p) => (p.lag ? { ...p, lag: { ...p.lag } } : p)) }, draw);
  for (const s of settings) s.apply(m);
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
