import { describe, expect, it } from 'vitest';
import { niceStep } from '../src/chart';
import { along, curve } from '../src/curves';
import type { Point } from '../src/curves';
import { flows, model } from '../src/model';

const parts = model.parts.filter((p) => p.kind !== 'connector');

describe('names', () => {
  it('are all different and made of normal words', () => {
    expect(new Set(parts.map((p) => p.name.toLowerCase())).size).toBe(parts.length);
    for (const p of parts) {
      expect(p.name).toMatch(/^[A-Z][a-z]+( [a-z÷×]+)*$/);
      expect(p.name).not.toMatch(/(conv|pos|neg|susc|symp|avail) |aggregate|proportion/i);
    }
  });
  it('tells apart adjusters that share a label', () => {
    expect(parts.filter((p) => p.label === 'SympPos TestingRate').map((p) => p.name).sort()).toEqual(
      ['Asymptomatic testing rate', 'Exposed testing rate', 'Recovered testing rate', 'Susceptible testing rate']);
  });
});

describe('curves', () => {
  const at = (i: number): Point => [model.parts[i]!.x, -model.parts[i]!.y];
  const turn = (a: Point, b: Point, c: Point) => {
    const d = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
    return Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
  };

  it('go through the connector without a corner, for every line of the network', () => {
    for (const { from, via, to } of flows) {
      const c = curve(at(from), at(to), via === undefined ? undefined : at(via)), name = `${model.parts[from]!.name} to ${model.parts[to]!.name}`;
      expect(c.flat().every(Number.isFinite), name).toBe(true);
      expect(c[0]).toEqual(at(from));
      expect(c.at(-1)).toEqual(at(to));
      if (via !== undefined) {
        expect(c[3]).toEqual(at(via));
        expect(turn(c[2]!, c[3]!, c[4]!), name).toBeLessThan(1e-6);
      }
      // No sharp bend anywhere, and no detours.
      const points = along(c, 60).filter((p, i, all) => !i || Math.hypot(p[0] - all[i - 1]![0], p[1] - all[i - 1]![1]) > 1e-9);
      for (let i = 2; i < points.length; i++) expect(turn(points[i - 2]!, points[i - 1]!, points[i]!), name).toBeLessThan(0.35);
      const length = points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i]![0], p[1] - points[i]![1]), 0);
      const way = [from, ...(via === undefined ? [] : [via]), to].map(at);
      const direct = way.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - way[i]![0], p[1] - way[i]![1]), 0);
      expect(length / direct, name).toBeLessThan(1.2);
    }
  });

  it('change gradually while a part goes around another one', () => {
    let before = along(curve([0, 0], [300, 0], [150, 20]));
    for (let a = 1; a <= 720; a++) {
      const t = (a / 360) * Math.PI, now = along(curve([0, 0], [300 * Math.cos(t), 300 * Math.sin(t)], [150 * Math.cos(t) - 20 * Math.sin(t), 150 * Math.sin(t) + 20 * Math.cos(t)]));
      now.forEach((p, i) => expect(Math.hypot(p[0] - before[i]![0], p[1] - before[i]![1])).toBeLessThan(9));
      before = now;
    }
  });

  it('manages places that coincide', () => {
    for (const c of [curve([0, 0], [0, 0], [5, 5]), curve([0, 0], [9, 9], [0, 0]), curve([1, 1], [1, 1])]) expect(c.flat().every(Number.isFinite)).toBe(true);
  });
});

it('chart scales use round steps', () => {
  expect([niceStep(97, 5), niceStep(2843, 4), niceStep(0.07, 4), niceStep(3, 9, true)]).toEqual([20, 1000, 0.02, 1]);
});
