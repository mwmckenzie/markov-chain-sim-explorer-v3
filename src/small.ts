import { svg } from './shapes';

// A small machine built from the same kinds of parts: four groups, a sensor and a pump. One infectious person infects
// one other every two days at first, and people stay about six days in each stage (the symptomatic rates of the
// MarkovChainSim project: TestRates_Covid, Rates_Covid). Chance decides for each person.
export function smallMachine() {
  const PEOPLE = 1000, SPREAD = 0.5, MOVE_ON = 1 / 6;
  const $ = (id: string) => document.getElementById(id)!, small = $('small'), chart = $('small-chart');
  const draw = (n: number, p: number) => { let k = 0; for (let i = 0; i < n; i++) if (Math.random() < p) k++; return k; };
  const add = (to: Element, tag: string, attrs: Record<string, string | number>, text?: string) => {
    const e = svg(tag, attrs, text);
    to.append(e);
    return e;
  };

  const X = { S: 70, E: 250, I: 420, R: 580 }, Y = 80;
  const flows = {
    infected: add(small, 'path', { d: `M${X.S} ${Y}H${X.E}`, class: 'flow' }),
    ill: add(small, 'path', { d: `M${X.E} ${Y}H${X.I}`, class: 'flow' }),
    recovered: add(small, 'path', { d: `M${X.I} ${Y}H${X.R}`, class: 'flow' }),
  };
  add(small, 'path', { d: `M${X.I} ${Y}V225H160V${Y}`, class: 'read' });
  type Group = 'S' | 'E' | 'I' | 'R';
  const nums = {} as Record<Group, Element>;
  for (const [k, name] of [['S', 'Susceptible'], ['E', 'Exposed'], ['I', 'Infectious'], ['R', 'Recovered']] as [Group, string][]) {
    add(small, 'circle', { cx: X[k], cy: Y, r: 37, class: 'shape node' });
    nums[k] = add(small, 'text', { x: X[k], y: Y + 8, class: 'num' });
    add(small, 'text', { x: X[k], y: 24 }, name);
  }
  add(small, 'path', { d: `M160 ${Y - 20}l20 20-20 20-20-20Z`, class: 'shape pump' });
  add(small, 'path', { d: 'M420 203l22 16-8 26h-28l-8-26Z', class: 'shape sensor' });
  add(small, 'text', { x: 160, y: 252 }, 'Pump');
  add(small, 'text', { x: 420, y: 272 }, 'Sensor');
  const pumped = add(small, 'text', { x: 160, y: 276, class: 'val' });
  const read = add(small, 'text', { x: 480, y: 232, class: 'val' });
  const line = add(chart, 'path', {}), caption = add(chart, 'text', { x: 0, y: 18 });

  let g = { S: 0, E: 0, I: 0, R: 0 }, day = 0, moved = { infected: 0, ill: 0, recovered: 0 }, past = [0];
  function reset() {
    g = { S: PEOPLE - 5, E: 5, I: 0, R: 0 };
    day = 0;
    moved = { infected: 0, ill: 0, recovered: 0 };
    past = [0];
  }
  function step() {
    const { S, E, I } = g;
    moved = { infected: draw(S, 1 - Math.exp((-SPREAD * I) / PEOPLE)), ill: draw(E, MOVE_ON), recovered: draw(I, MOVE_ON) };
    g.S -= moved.infected;
    g.E += moved.infected - moved.ill;
    g.I += moved.ill - moved.recovered;
    g.R += moved.recovered;
    day++;
    past.push(g.I);
  }
  function show() {
    for (const k of Object.keys(nums) as Group[]) nums[k].textContent = String(g[k]);
    for (const k of Object.keys(flows) as (keyof typeof flows)[]) flows[k].setAttribute('stroke-width', String(moved[k] ? 2 + 2 * Math.log2(1 + moved[k]) : 1));
    pumped.textContent = `${moved.infected} today`;
    read.textContent = String(g.I);
    const wide = Math.max(60, day), top = Math.max(50, ...past);
    line.setAttribute('d', past.map((n, i) => `${i ? 'L' : 'M'}${((i / wide) * 640).toFixed(1)} ${(136 - (n / top) * 100).toFixed(1)}`).join(''));
    caption.textContent = `Day ${day}: ${g.I} infectious, at most ${Math.max(...past)} so far`;
  }
  const run = (n: number) => { for (let i = 0; i < n; i++) step(); show(); };
  $('day').onclick = () => run(1);
  $('week').onclick = () => run(7);
  $('reset').onclick = () => { reset(); run(0); };
  reset();
  run(21); // start in the middle of things
}
