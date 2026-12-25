import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { drawEach, Machine } from '../src/machine';
import { model } from '../src/model';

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

describe('the model', () => {
  it('has all parts and connections of version 2', () => {
    const count: Record<string, number> = {};
    for (const p of model.parts) count[p.kind] = (count[p.kind] ?? 0) + 1;
    expect(count).toEqual({ node: 24, connector: 133, splitter: 29, sensor: 22, dual: 6, pump: 4, source: 6, sink: 7, adjuster: 9 });
    expect(model.lines).toHaveLength(297);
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
    const connectors = model.parts.flatMap((p, i) => (p.kind === 'connector' ? [i] : []));
    expect(unity).toHaveLength((model.parts.length + connectors.length) * days);
    const row = (i: number) => [...unity.subarray(i * days, (i + 1) * days)];

    const machine: Machine = new Machine(model, (pool, p, c) => (p === 1 ? pool : unity[c * days + machine.day]!));
    for (let d = 0; d < days; d++) machine.runDay();

    machine.state.forEach((s, i) => expect(s.history, model.parts[i]!.label).toEqual(row(i)));
    connectors.forEach((c, k) => expect(machine.state[c]!.chances, model.parts[c]!.label).toEqual(row(model.parts.length + k)));
  });

  it('makes outbreaks of the same size as the Unity version', () => {
    // Three runs of the Unity version peaked at 2,848 to 2,968 exposed people and left 12,227 to 12,699 susceptible.
    const runs = Array.from({ length: 8 }, (_, n) => {
      const machine = new Machine(model, drawEach(dice(n + 1)));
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
