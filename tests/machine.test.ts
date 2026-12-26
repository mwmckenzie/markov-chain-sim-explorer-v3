import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { drawEach, Machine } from '../src/machine';
import original from '../src/data/model.json';
import { model } from '../src/model';
import type { Model } from '../src/model';
import { balance, lost, newMachine, population, settings } from '../src/settings';
import { newSmall, SMALL } from '../src/small';

const node = (label: string) => model.parts.findIndex((p) => p.kind === 'node' && p.label === label);
const groups = ['Susceptible', 'Exposed', 'Asymptomatic', 'Symptomatic', 'Hospitalized', 'CriticalCase', 'Recovered', 'Deceased', 'Vaccinated']
  .map((name) => node(`${name} Population`));

/** A small generator with a fixed start, so that the tests always see the same runs. */
function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

/** All settings for Covid-19, or those of version 2. */
const use = (key: 'start' | 'old') => {
  for (const s of settings) s.value = s[key];
  lost.value = key === 'old';
};
const part = (name: string) => model.parts.findIndex((p) => p.kind !== 'connector' && p.name === name);
const OLD = original.parts.length;

describe('the model', () => {
  it('has all parts and connections of version 2', () => {
    const count: Record<string, number> = {};
    for (const p of model.parts.slice(0, OLD)) count[p.kind] = (count[p.kind] ?? 0) + 1;
    expect(count).toEqual({ node: 24, connector: 133, splitter: 29, sensor: 22, dual: 6, pump: 4, source: 6, sink: 7, adjuster: 9 });
    expect(model.lines.slice(0, 297)).toEqual(original.lines);
    expect(groups).not.toContain(-1);
  });
});

describe('the machine', () => {
  // The fixture holds 210 days of the Unity version, read from its memory while it ran: the history of all 240 parts,
  // then the chances of the 133 connectors. Its random draws are given to the port. Everything else must follow from them.
  it('gives exactly the numbers of the Unity version for the same draws', () => {
    const days = 210;
    const raw = gunzipSync(readFileSync(new URL('fixtures/unity-run.f32.gz', import.meta.url)));
    const unity = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
    const connectors = model.parts.flatMap((p, i) => (p.kind === 'connector' && i < OLD ? [i] : []));
    expect(unity).toHaveLength((OLD + connectors.length) * days);
    const row = (i: number) => [...unity.subarray(i * days, (i + 1) * days)];

    use('old');
    const machine: Machine = newMachine((pool, p, c) => (p === 1 ? pool : c >= OLD ? pool * p : unity[c * days + machine.day]!));
    for (let d = 0; d < days; d++) machine.runDay();

    machine.state.slice(0, OLD).forEach((s, i) => expect(s.history, model.parts[i]!.label).toEqual(row(i)));
    connectors.forEach((c, k) => expect(machine.state[c]!.chances, model.parts[c]!.label).toEqual(row(OLD + k)));
  });

  it('makes outbreaks of the same size as the Unity version', () => {
    use('old');
    // Three runs of the Unity version peaked at 2,848 to 2,968 exposed people and left 12,227 to 12,699 susceptible.
    const runs = Array.from({ length: 8 }, (_, n) => {
      const machine = newMachine(drawEach(dice(n + 1)));
      for (let d = 0; d < 210; d++) machine.runDay();
      return machine;
    });
    const average = (value: (m: Machine) => number) => runs.reduce((sum, m) => sum + value(m), 0) / runs.length;
    const peak = average((m) => Math.max(...m.state[node('Exposed Population')]!.history));
    const left = average((m) => m.state[node('Susceptible Population')]!.pool);
    expect(peak).toBeGreaterThan(2700);
    expect(peak).toBeLessThan(3300);
    expect(left).toBeGreaterThan(11800);
    expect(left).toBeLessThan(13200);
  });

  it('never loses or invents people', () => {
    const machine = new Machine(model, drawEach(dice(7)));
    for (let d = 0; d < 300; d++) {
      machine.runDay();
      const people = groups.map((i) => machine.state[i]!.pool);
      expect(people.reduce((a, b) => a + b, 0)).toBe(100000);
      expect(Math.min(...people)).toBeGreaterThanOrEqual(0);
    }
    expect(machine.state[node('Day Simulation')]!.pool).toBe(300);
  });
});

describe('Covid-19', () => {
  const run = (seed: number, days = 365, rate = 5) => {
    use('start');
    settings.find((s) => s.name === 'Vaccination rate')!.value = rate;
    const m = newMachine(drawEach(dice(seed)));
    for (let d = 0; d < days; d++) m.runDay();
    use('start');
    return m;
  };
  const history = (m: Machine, name: string) => m.state[part(name)]!.history;
  const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
  const people = { symptomatic: 'Symptomatic people', asymptomatic: 'Asymptomatic people', hospital: 'Hospitalized people', critical: 'Critical cases' };

  it('has the numbers that its settings were chosen for', () => {
    const runs = [1, 2, 3].map((n) => run(n)), all = (name: string) => sum(runs.map((m) => sum(history(m, name))));
    const infected = 30 + sum(['symptomatic people', 'asymptomatic people', 'hospitalized people', 'critical cases'].map((n) => all(`Infected by ${n}`)));
    const spread = (name: string) => settings.find((s) => s.name === `${name} spread rate`)!.start;
    // one person infects 2.5 others while everyone is susceptible
    const others = spread('Symptomatic') * all(people.symptomatic) + spread('Asymptomatic') * all(people.asymptomatic) + spread('Hospital') * all(people.hospital) + spread('Critical') * all(people.critical);
    expect(others / infected).toBeGreaterThan(2.4);
    expect(others / infected).toBeLessThan(2.6);
    // 0.63% die, and one infection in four is reported
    const died = sum(runs.map((m) => m.state[part('Deceased people')]!.pool)) / infected;
    expect(died).toBeGreaterThan(0.0055);
    expect(died).toBeLessThan(0.0071);
    expect(all('All positive tests') / infected).toBeGreaterThan(0.22);
    expect(all('All positive tests') / infected).toBeLessThan(0.27);
  });
  it('protection wears off as studies have measured', () => {
    const left = (name: string, days: number) => (1 - settings.find((s) => s.name === name)!.start) ** days;
    expect(left('Immunity wears off', 280)).toBeCloseTo(0.786, 2);
    expect(Math.abs(left('Vaccine wears off', 183) - 0.546)).toBeLessThan(0.04);
    expect(Math.abs(left('Vaccine wears off', 274) - 0.459)).toBeLessThan(0.04);
  });
  it('vaccinates more people at a higher rate, but never more than the daily limit', () => {
    const [none, some, many] = [0, 2, 20].map((rate) => history(run(4, 200, rate), 'Vaccinated people')) as [number[], number[], number[]];
    expect(Math.max(...none)).toBe(0);
    expect(some.at(-1)).toBeGreaterThan(3500);
    expect(many.at(-1)).toBeGreaterThan(some.at(-1)!);
    // 0.5% of 100,000, and a little for chance
    many.forEach((v, d) => expect(v - (many[d - 1] ?? 0)).toBeLessThan(620));
  });
  it('leaves recovered people their own protection, which lasts longer', () => {
    const into = model.parts.filter((p) => p.kind === 'pump' && p.out!.some((c) => model.parts[c]!.to === part('Vaccinated people')));
    expect(into.map((p) => model.parts[p.source!]!.name)).toEqual(['Susceptible people']);
  });
  it('keeps all people, and counts the vaccinated ones among everyone', () => {
    const m = run(5, 200);
    expect(sum(groups.map((i) => m.state[i]!.pool))).toBe(100000);
    expect(history(m, 'Everyone').at(-1)).toBe(100000);
  });
});

describe('the small machine', () => {
  it('works like the big one', () => {
    const random = dice(6), m = newSmall((n, p) => drawEach(random)(n, p, 0)), now = (i: number) => m.state[i]!.history.at(-1)!;
    for (let d = 0; d < 90; d++) {
      const [susceptible, infectious] = [m.state[SMALL.S]!.pool, m.state[SMALL.I]!.pool];
      m.runDay();
      expect(now(SMALL.sensor)).toBe(infectious);
      expect(now(SMALL.infect)).toBe(infectious); // the splitter rolls once for each of them
      expect(now(SMALL.dual)).toBeCloseTo((0.61 / 1000) * susceptible, 5);
      expect(m.state[SMALL.target]!.chances.at(-1)).toBeCloseTo(now(SMALL.dual), 5);
      expect(now(SMALL.pump)).toBe(Math.min(susceptible, now(SMALL.target)));
      expect(susceptible - m.state[SMALL.S]!.pool).toBe(now(SMALL.pump));
      expect([SMALL.S, SMALL.E, SMALL.I, SMALL.R].reduce((sum, i) => sum + m.state[i]!.pool, 0)).toBe(1000);
    }
    expect(m.state[SMALL.R]!.pool).toBeGreaterThan(700);
  });
});

describe('people at the start', () => {
  const values = population.map((s) => s.old), caps = population.map((s) => s.max), sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
  it('always add up to 100,000, whatever is moved or held', () => {
    const random = dice(5);
    let now = values;
    for (let n = 0; n < 5000; n++) {
      const i = Math.floor(random() * 9), held = new Set(values.map((_, k) => k).filter((k) => k !== i && random() < 0.3));
      const next = balance(now, i, random() * caps[i]! * 1.2, held, caps, [0, 1, 2]);
      expect(sum(next)).toBe(100000);
      next.forEach((v, k) => {
        expect(Number.isInteger(v) && v >= 0 && v <= caps[k]!).toBe(true);
        if (held.has(k)) expect(v).toBe(now[k]);
      });
      now = next;
    }
  });
  it('small groups keep their size while the large ones have room', () => {
    const next = balance(values, 2, 30000, new Set(), caps, [0, 1, 2]);
    expect(next.slice(2)).toEqual([30000, ...values.slice(3)]);
    expect(next[0]! / next[1]!).toBeCloseTo(values[0]! / values[1]!, 2);
  });
});

describe('the draw', () => {
  it('sends everyone at a chance of 1, nobody at 0, and whole multiples above 1', () => {
    const draw = drawEach(dice(1));
    expect(draw(37, 1, 0)).toBe(37);
    expect(draw(37, 0, 0)).toBe(0);
    expect(draw(37, 2, 0)).toBe(74);
  });
  it('sends about the right share', () => {
    const draw = drawEach(dice(2));
    const count = draw(100000, 0.25, 0);
    expect(Math.abs(count - 25000)).toBeLessThan(700);
  });
});
