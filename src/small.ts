// The small machine on the page. It has the same kinds of parts as the big one, wired in the same way, and runs on the
// same engine.
import { along, curve, pathOf } from './curves';
import type { Point } from './curves';
import { full } from './format';
import { Machine } from './machine';
import type { Model, Part } from './model';
import { settings } from './settings';
import { shape, svg } from './shapes';
import type { Shown } from './shapes';

const PEOPLE = 1000, EXPOSED = 5;
const covid = (name: string) => settings.find((s) => s.name === name)!.start;

const parts: Part[] = [], lines: Model['lines'] = [];
const add = (kind: Part['kind'], name: string, x: number, y: number, more: Partial<Part> = {}) => parts.push({ kind, label: name, name, x, y, ...more }) - 1;
const connect = (from: number, to: number, baseline = 1, x = 0, y = 0) => {
  const c = add('connector', '', x, y, { baseline, clamped: true, to });
  parts[from]!.out!.push(c);
  return c;
};

// The dual sensor comes before the sensor, so that the chance is ready when the splitter rolls the dice.
const S = add('node', 'Susceptible', 60, 85, { pool: PEOPLE - EXPOSED, out: [] });
const E = add('node', 'Exposed', 315, 85, { pool: EXPOSED, out: [] });
const I = add('node', 'Infectious', 490, 85, { pool: 0, out: [] });
const R = add('node', 'Recovered', 665, 85, { pool: 0, out: [] });
const rate = add('source', 'Spread rate', 190, 372, { pool: covid('Symptomatic spread rate') / PEOPLE, out: [] });
const dual = add('dual', 'Dual sensor', 60, 310, { op: 2, reads: [rate, S], out: [] });
const sensor = add('sensor', 'Sensor', 490, 275, { reads: [I], out: [] });
const adjuster = add('adjuster', 'Adjuster', 120, 180);
const infect = add('splitter', 'Splitter', 190, 275, { out: [] });
const pump = add('pump', 'Pump', 190, 85, { source: S, out: [] });
const ill = add('splitter', '', 403, 85, { out: [] });
const heal = add('splitter', '', 578, 85, { out: [] });

connect(dual, adjuster);
connect(sensor, infect);
parts[adjuster]!.target = connect(infect, pump, 0, 190, 180);
connect(pump, E);
connect(E, ill);
connect(ill, I, covid('Incubation ends'));
connect(ill, E, 1, 359, 138);
connect(I, heal);
connect(heal, R, covid('Symptomatic recovery'));
connect(heal, I, 1, 534, 138);

const model: Model = { parts, lines };
/** Rolls the dice for every person. */
const draw = (n: number, p: number) => {
  let k = 0;
  for (let i = 0; i < n; i++) if (Math.random() < p) k++;
  return k;
};

export const newSmall = (roll: (n: number, p: number) => number = draw) => new Machine(model, (n, p) => (p === 1 ? n : roll(n, p)));
export const SMALL = { S, E, I, R, dual, sensor, infect, pump, target: parts[adjuster]!.target! };

export function smallMachine() {
  const $ = (id: string) => document.getElementById(id)!, small = $('small'), chart = $('small-chart');
  const write = (x: number, y: number, text: string, cls = '', anchor = 'middle') => {
    const e = svg('text', { x, y, class: cls, 'text-anchor': anchor }, text);
    small.append(e);
    return e;
  };
  const at = (i: number): Point => [parts[i]!.x, parts[i]!.y];

  // Lines that carry people are thick and dashed. Lines that only pass on a number are thin.
  const flows: [Element, number][] = [];
  const line = (from: number, to: number, via?: Point, amount?: number) => {
    const c = curve(at(from), at(to), via), e = svg('path', { d: pathOf(c), class: amount === undefined ? 'read' : 'flow' });
    small.append(e);
    if (amount !== undefined) {
      flows.push([e, amount]);
      return;
    }
    const points = along(c), k = Math.floor(points.length * 0.55), [a, b] = [points[k - 1]!, points[k + 1]!];
    const angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    small.append(svg('path', { d: 'M-4-5L5 0L-4 5Z', class: 'tip', transform: `translate(${points[k]![0]} ${points[k]![1]}) rotate(${angle})` }));
  };
  const out = (i: number, n = 0) => parts[i]!.out![n]!;
  line(S, pump, undefined, pump);
  line(pump, E, undefined, out(pump));
  line(E, ill, undefined, out(E));
  line(ill, I, undefined, out(ill));
  line(ill, E, [359, 138], out(ill, 1));
  line(I, heal, undefined, out(I));
  line(heal, R, undefined, out(heal));
  line(heal, I, [534, 138], out(heal, 1));
  line(I, sensor);
  line(sensor, infect);
  line(infect, pump);
  line(S, dual);
  line(rate, dual);
  line(dual, adjuster);
  small.append(svg('path', { d: 'M120 180H186', class: 'read' }), svg('path', { d: 'M-4-5L5 0L-4 5Z', class: 'tip', transform: 'translate(160 180)' }));

  parts.forEach((p, i) => {
    if (p.kind === 'connector') return;
    const e = shape(p.kind as Shown, p.kind === 'node' ? 32 : p.kind === 'splitter' ? 17 : 15);
    e.setAttribute('transform', `translate(${p.x} ${p.y})`);
    small.append(e);
    if (p.kind === 'node') write(p.x, 34, p.name);
    else if (i === adjuster) write(p.x, 156, p.name);
    else if (i === pump) write(p.x, 56, p.name);
    else if (i === rate) write(p.x + 24, p.y + 6, p.name, '', 'start');
    else if (i === infect || i === sensor) write(p.x, p.y + 38, p.name);
    else if (i === dual) write(p.x, p.y + 38, p.name);
  });
  write(403, 52, 'Splitter');
  write(578, 52, 'Splitter');
  const nums = [S, E, I, R].map((i) => [write(parts[i]!.x, 92, '', 'num'), i] as const);
  const value = {
    pump: write(204, 122, '', 'val', 'start'),
    chance: write(202, 186, '', 'val', 'start'),
    sensor: write(514, 281, '', 'val', 'start'),
    rate: write(214, 397, full(parts[rate]!.pool!), 'val', 'start'),
  };

  const path = svg('path'), caption = svg('text', { x: 0, y: 18 });
  chart.append(path, caption);
  const steps = [...$('small-steps').children] as HTMLElement[];

  let m = newSmall(), past = [0];
  const last = (i: number) => m.state[i]!.history.at(-1) ?? 0;
  function show() {
    const { day } = m;
    for (const [e, i] of nums) e.textContent = String(m.state[i]!.pool);
    for (const [e, i] of flows) e.setAttribute('stroke-width', String(last(i) ? 2 + 1.1 * Math.log2(1 + last(i)) : 1));
    const [sick, chance, hits] = [last(sensor), last(dual), last(pump)], percent = `${full(Number((chance * 100).toPrecision(2)))}%`;
    value.pump.textContent = day ? `${hits} today` : '';
    value.chance.textContent = day ? percent : '';
    value.sensor.textContent = day ? String(sick) : '';
    const susceptible = Math.round(chance / parts[rate]!.pool!);
    const people = (n: number) => (n === 1 ? '1 person' : `${full(n)} people`);
    const say = day
      ? [
          `The sensor counts ${sick} infectious.`,
          `The dual sensor multiplies ${full(susceptible)} susceptible by the spread rate: a chance of ${percent}. The adjuster sets it.`,
          `The splitter rolls the dice ${sick === 1 ? 'once' : `${sick} times`} with that chance: ${hits} new infection${hits === 1 ? '' : 's'}.`,
          `The pump gets that number and moves ${people(hits)} from susceptible to exposed.`,
          `Exposed and infectious people roll too: ${people(last(out(ill)))} became infectious and ${last(out(heal))} recovered. The rest stay another day.`,
        ]
      : ['The sensor counts who is infectious.', 'The dual sensor multiplies who is susceptible by the spread rate. The adjuster sets that chance.', 'The splitter rolls the dice once for each infectious person.', 'The pump gets the number of hits and moves that many people from susceptible to exposed.', 'Exposed and infectious people roll too: move on, or stay another day.'];
    steps.forEach((e, k) => (e.textContent = say[k]!));
    const wide = Math.max(60, day), top = Math.max(50, ...past);
    path.setAttribute('d', past.map((n, i) => `${i ? 'L' : 'M'}${((i / wide) * 720).toFixed(1)} ${(136 - (n / top) * 100).toFixed(1)}`).join(''));
    caption.textContent = `Day ${day}: ${m.state[I]!.pool} infectious, at most ${Math.max(...past)} so far`;
  }
  const run = (n: number) => {
    for (let i = 0; i < n; i++) {
      m.runDay();
      past.push(m.state[I]!.pool);
    }
    show();
  };
  $('day').onclick = () => run(1);
  $('week').onclick = () => run(7);
  $('reset').onclick = () => {
    m = newSmall();
    past = [0];
    show();
  };
  run(21); // start in the middle of things
}
