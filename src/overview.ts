// The picture of the whole network, and the list of the eight kinds of parts.
import { model } from './model';
import type { Kind } from './model';
import { shape, svg } from './shapes';

type Shown = Exclude<Kind, 'connector'>;
const KINDS: [Shown, string, string][] = [
  ['node', 'Node', 'A group of people, such as everyone who is susceptible.'],
  ['splitter', 'Splitter', 'Sends people different ways: stay another day, or move on.'],
  ['sensor', 'Sensor', 'Reads a number somewhere, without changing it.'],
  ['adjuster', 'Adjuster', 'Changes the chance on a connector while the model runs.'],
  ['dual', 'Dual sensor', 'Reads two numbers and combines them, such as a part of a total.'],
  ['pump', 'Pump', 'Gets a number and moves that many people out of a group.'],
  ['source', 'Source', 'Holds a setting, such as how easily the disease spreads.'],
  ['sink', 'Sink', 'Adds up what flows in, such as all tests of a day.'],
];

export function overview() {
  const { parts, lines } = model;
  const shown = parts.flatMap((p, i) => (p.kind === 'connector' || p.clock ? [] : [i]));
  type Area = [left: number, right: number, bottom: number, top: number] | null;
  const AREAS: Record<string, [Area, string]> = {
    all: [null, `${shown.length} parts, joined by ${parts.filter((p) => p.kind === 'connector' && !p.clock).length} connectors. Dashed lines carry people, thin lines carry numbers. Point at a part to see its name.`],
    people: [[-7190, -5330, 60, 1130], 'Where people move from group to group: susceptible, exposed, infectious with or without symptoms, in the hospital, critical, recovered.'],
    infect: [[-7060, -6080, 700, 1470], 'Where new infections come from. The machine compares how many people are susceptible with how many are infectious, and four pumps move the newly infected.'],
    test: [[-5680, -4230, -1200, 320], 'Where people get tested. Splitters sort the results, and the totals include people who were missed and people who got a false alarm.'],
  };

  const list = document.getElementById('parts')!;
  for (const [kind, name, what] of KINDS) {
    const li = document.createElement('li'), pic = svg('svg', { viewBox: '-40 -40 80 80', 'aria-hidden': 'true' });
    pic.append(shape(kind, kind === 'node' ? 3.1 : kind === 'splitter' ? 4.1 : kind === 'adjuster' ? 5.6 : 4.9));
    const text = document.createElement('div'), h = document.createElement('h3'), p = document.createElement('p');
    h.textContent = name;
    p.textContent = `${what} There are ${shown.filter((i) => parts[i]!.kind === kind).length}.`;
    text.append(h, p);
    li.append(pic, text);
    list.append(li);
  }

  const whole = document.getElementById('whole')!, say = document.getElementById('say')!;
  const main = parts.filter((p) => !p.clock), xs = main.map((p) => p.x), ys = main.map((p) => -p.y), edge = 50;
  const x0 = Math.min(...xs) - edge, y0 = Math.min(...ys) - edge;
  whole.setAttribute('viewBox', `${x0} ${y0} ${Math.max(...xs) + edge - x0} ${Math.max(...ys) + edge - y0}`);

  // Each connector is a bend between the part that sends and the part that receives.
  const sender = new Map(shown.flatMap((i) => (parts[i]!.out ?? []).map((c) => [c, i] as const)));
  const ends = (i: number): number[] => {
    const p = parts[i]!;
    return p.kind === 'connector' ? [sender.get(i), p.to].filter((q): q is number => q != null) : [i];
  };
  const carries = (i: number) => ['node', 'splitter', 'pump'].includes(parts[i]!.kind);
  const drawn = lines.filter(([a]) => !parts[a]!.clock).map(([a, b]) => {
    const all = [...new Set([...ends(a), ...ends(b)])];
    const p = parts[a]!, q = parts[b]!;
    const e = svg('line', { x1: p.x, y1: -p.y, x2: q.x, y2: -q.y, class: all.every(carries) ? 'people' : 'number' });
    whole.append(e);
    return [e, all] as const;
  });
  const dots = shown.map((i) => {
    const p = parts[i]!, e = shape(p.kind as Shown, p.kind === 'node' ? 3 : 4.2, 'part');
    e.setAttribute('transform', `translate(${p.x} ${-p.y})`);
    e.append(svg('title', {}, `${p.label} (${KINDS.find((k) => k[0] === p.kind)![1].toLowerCase()})`));
    whole.append(e);
    return [e, i] as const;
  });

  const picks = [...document.querySelectorAll<HTMLButtonElement>('.pick')];
  const show = (name: string) => {
    const [area, text] = AREAS[name]!;
    const inside = (i: number) => {
      const { x, y } = parts[i]!;
      return !area || (x >= area[0] && x <= area[1] && y >= area[2] && y <= area[3]);
    };
    say.textContent = text;
    for (const [e, i] of dots) e.classList.toggle('off', !inside(i));
    for (const [e, all] of drawn) e.classList.toggle('off', !all.every(inside));
    for (const b of picks) b.setAttribute('aria-pressed', String(b.dataset.area === name));
  };
  for (const b of picks) b.onclick = () => show(b.dataset.area!);
  show('all');
}
