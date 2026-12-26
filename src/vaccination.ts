// The vaccination branch, which version 2 did not have. It is built from the same parts as the rest and follows the
// pattern of the infections: a setting is multiplied by a count, an adjuster turns that into a daily chance, a splitter
// rolls the dice, and a pump moves the people.
//
//   Vaccination rate × All positive tests  =  people who want a vaccine today, for a population of 100,000
//
// Only susceptible people get vaccinated here. Recovered people do too in reality, but the model knows one kind of
// protection at a time: they would swap theirs for one that wears off faster, while having both protects best.
//
// The adjuster follows that number slowly and never goes above a limit. The rate is 0 here, as in version 2; settings.ts
// holds the one that is used.
import type { Lag, Model, Part } from './model';

export const POPULATION = 100000;
/** the largest share of people that can be vaccinated in a day */
const LIMIT = 0.005;

const SUSCEPTIBLE = 143, VACCINATED = 199, EVERYONE = 59, POSITIVE_TESTS = 237;
const COUNT = { susceptible: 153, vaccinated: 135 };

export const limit = (share: number): Pick<Lag, 'obs' | 'map'> => ({ obs: [0, share * POPULATION], map: [0, share] });

/** Adds the branch at the end, because the order of the parts is the order in which they act. */
export function withVaccination({ parts: old, lines: before }: Model): Model {
  const parts = old.map((p) => ({ ...p, out: p.out && [...p.out] })), lines = [...before];
  const add = (part: Omit<Part, 'name' | 'x' | 'y'>) => parts.push({ name: '', x: 0, y: 0, out: undefined, ...part }) - 1;
  const connect = (from: number, to: number, baseline = 1) => {
    const c = add({ kind: 'connector', label: `${parts[from]!.label} to ${parts[to]!.label}`, baseline, clamped: true, to });
    (parts[from]!.out ??= []).push(c);
    lines.push([from, c, 1], [c, to, 1]);
    return c;
  };

  const rate = add({ kind: 'source', label: 'Vaccination Rate', pool: 0, out: [] });
  const wanted = add({ kind: 'dual', label: 'VaccinationRateToPositiveTests Product', op: 2, reads: [rate, POSITIVE_TESTS], out: [] });
  lines.push([rate, wanted, 1], [POSITIVE_TESTS, wanted, 1]);
  const adjuster = add({ kind: 'adjuster', label: 'Susceptible VaccinationRate', lag: { step: 1, freq: 0.05, damp: 1, response: 0, ...limit(LIMIT) } });
  const splitter = add({ kind: 'splitter', label: 'Susceptible Vaccination', out: [] });
  const pump = add({ kind: 'pump', label: 'Susceptible Vaccinations', source: SUSCEPTIBLE, out: [] });
  connect(wanted, adjuster);
  connect(COUNT.susceptible, splitter);
  parts[adjuster]!.target = connect(splitter, pump, 0);
  lines.push([adjuster, parts[adjuster]!.target!, 1], [SUSCEPTIBLE, pump, 1]);
  connect(pump, VACCINATED);
  // Nobody was ever vaccinated in version 2, so vaccinated people were missing from the total there.
  connect(COUNT.vaccinated, EVERYONE);
  return { parts, lines };
}
