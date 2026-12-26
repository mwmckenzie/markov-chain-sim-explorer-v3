// The picture of the whole network, and the list of the eight kinds of parts.
import { flows, model } from './model';
import { curve, pathOf } from './curves';
import { icon, KINDS, shape, svg } from './shapes';
import type { Shown } from './shapes';

export function overview() {
  const { parts } = model;
  const shown = parts.flatMap((p, i) => (p.kind === 'connector' || p.clock ? [] : [i]));
  type Area = [left: number, right: number, bottom: number, top: number] | null;
  const AREAS: Record<string, [Area, string]> = {
    all: [null, `${shown.length} parts and ${flows.filter((f) => !parts[f.from]!.clock).length} connections. Dashed lines carry people, thin lines carry numbers. Point at a part to see its name.`],
    people: [[-7190, -5330, 60, 1130], 'Where people move from group to group: susceptible, exposed, infectious with or without symptoms, in the hospital, critical, recovered.'],
    infect: [[-7060, -6080, 700, 1470], 'Where new infections come from. The machine compares how many people are susceptible with how many are infectious, and four pumps move the newly infected.'],
    vaccine: [[-7620, -6860, 150, 1060], 'Where people get vaccinated. The more tests come back positive, the more people want a vaccine, up to a daily limit. A splitter rolls the dice for every susceptible person, and a pump moves the vaccinated ones.'],
    test: [[-5680, -4230, -1200, 320], 'Where people get tested. Splitters sort the results, and the totals include people who were missed and people who got a false alarm.'],
  };

  const list = document.getElementById('parts')!;
  for (const [kind, name, what] of KINDS) {
    const li = document.createElement('li'), pic = icon(kind);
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

  const at = (i: number) => [parts[i]!.x, -parts[i]!.y] as const;
  const drawn = flows.filter((f) => !parts[f.from]!.clock).map(({ from, via, to, people }) => {
    const e = svg('path', { d: pathOf(curve(at(from), at(to), via === undefined ? undefined : at(via))), class: people ? 'people' : 'number' });
    whole.append(e);
    return [e, [from, to].filter((i) => parts[i]!.kind !== 'connector')] as const;
  });
  const dots = shown.map((i) => {
    const p = parts[i]!, e = shape(p.kind as Shown, p.kind === 'node' ? 28 : 25, 'part');
    e.setAttribute('transform', `translate(${p.x} ${-p.y})`);
    e.append(svg('title', {}, `${p.name} (${KINDS.find((k) => k[0] === p.kind)![1].toLowerCase()})`));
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
