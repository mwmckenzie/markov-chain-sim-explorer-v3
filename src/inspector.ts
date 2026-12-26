// The window of the selected part: what it is, its chart, parts to compare it with, and what it is joined to.
import { COLORS, Plot } from './chart';
import { full } from './format';
import { flows, model } from './model';
import type { Network } from './network';
import { icon, KINDS } from './shapes';
import type { Shown } from './shapes';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type Edge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export class Inspector {
  private readonly box = $('inspector');
  private readonly plot = new Plot($<HTMLCanvasElement>('plot'));
  private readonly canvas = $<HTMLCanvasElement>('plot');
  private readonly rows = $('series');
  private readonly add = $<HTMLSelectElement>('compare');
  /** compared parts by color; the first color belongs to the selected part */
  private readonly others: (number | null)[] = [null, null, null];
  private part: number | null = null;
  private place: { x: number; y: number; w: number; h: number } | null = null;
  private before: { x: number; y: number; w: number; h: number } | null = null;
  private written = '';

  constructor(private readonly network: Network, private readonly view: HTMLElement, private readonly free: () => { bottom: number; top: number; right: number }, private readonly select: (i: number | null) => void) {
    for (const [kind, name] of KINDS) {
      const group = document.createElement('optgroup');
      group.label = `${name}s`;
      model.parts
        .map((p, i) => [p, i] as const)
        .filter(([p]) => p.kind === kind)
        .sort(([a], [b]) => a.name.localeCompare(b.name))
        .forEach(([p, i]) => group.append(new Option(p.name, String(i))));
      this.add.append(group);
    }
    this.add.onchange = () => {
      const i = Number(this.add.value), slot = this.others.indexOf(null);
      if (this.add.value && slot >= 0 && i !== this.part && !this.others.includes(i)) this.others[slot] = i;
      this.add.value = '';
      this.refresh();
    };
    $('close').onclick = () => select(null);
    $('lock').onclick = () => {
      network.toggleLock(this.part!);
      this.showLock();
    };
    $('grow').onclick = () => this.grow();
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-range]')) {
      b.onclick = () => {
        this.plot.range = Number(b.dataset.range);
        for (const o of document.querySelectorAll<HTMLElement>('[data-range]')) o.setAttribute('aria-pressed', String(o === b));
      };
    }
    this.canvas.onpointermove = this.canvas.onpointerdown = (e) => (this.plot.day = this.plot.dayAt(e.offsetX));
    this.canvas.onpointerleave = this.canvas.onblur = () => (this.plot.day = null);
    this.canvas.onkeydown = (e) => {
      const last = this.plot.days, now = this.plot.day ?? last, step = e.shiftKey ? 7 : 1;
      const to = { ArrowLeft: now - step, ArrowRight: now + step, Home: 1, End: last }[e.key];
      if (to === undefined || !last) return;
      e.preventDefault();
      this.plot.day = Math.max(1, Math.min(last, to));
    };
    this.drag($('grip'), null);
    for (const e of this.box.querySelectorAll<HTMLElement>('[data-edge]')) this.drag(e, e.dataset.edge as Edge);
  }

  get open() {
    return !this.box.hidden;
  }

  show(i: number | null) {
    if (i === this.part) return;
    this.part = i;
    this.box.hidden = i === null;
    if (i === null) return;
    const slot = this.others.indexOf(i);
    if (slot >= 0) this.others[slot] = null;
    const p = model.parts[i]!, [, kind, what] = KINDS.find((k) => k[0] === p.kind)!;
    $('part-icon').replaceChildren(icon(p.kind as Shown));
    $('part-name').textContent = p.name;
    $('part-kind').textContent = `${kind}. ${what}`;
    this.showLock();
    const link = (to: number) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'link';
      b.append(icon(model.parts[to]!.kind as Shown), model.parts[to]!.name);
      b.onclick = () => this.select(to);
      return b;
    };
    // An adjuster acts on a connector, so it is joined to the part behind that.
    const real = (q: number) => (model.parts[q]!.kind === 'connector' ? model.parts[q]!.to! : q);
    const fill = (id: string, list: number[]) => {
      const unique = [...new Set(list)].filter((q) => q !== null);
      $(id).replaceChildren(...unique.map(link));
      $(id).parentElement!.hidden = !unique.length;
    };
    fill('gets', flows.filter((f) => real(f.to) === i && f.from !== i).map((f) => f.from));
    fill('gives', flows.filter((f) => f.from === i).map((f) => real(f.to)));
    this.plot.restart();
    this.refresh();
    this.settle();
  }

  private showLock() {
    const locked = this.network.dots[this.part!]!.locked, b = $('lock');
    b.setAttribute('aria-pressed', String(!locked));
    b.title = locked ? 'Let it find its own place' : 'Hold it in place';
    b.setAttribute('aria-label', b.title);
  }

  /** Builds the list of names above the chart, which is also its legend and shows the numbers of the day pointed at. */
  refresh() {
    const all = [this.part, ...this.others];
    this.plot.series = all.flatMap((i, slot) => (i === null ? [] : [{ name: model.parts[i]!.name, color: COLORS[slot]!, history: this.network.machine.state[i]!.history }]));
    const one = this.plot.series.length === 1;
    this.rows.replaceChildren(
      ...all.flatMap((i, slot) => {
        if (i === null) return [];
        const li = document.createElement('li'), key = document.createElement('i'), name = document.createElement('span'), value = document.createElement('b');
        key.style.background = COLORS[slot]!;
        name.textContent = model.parts[i]!.name;
        li.append(key, value, name);
        if (slot) {
          const x = document.createElement('button');
          x.type = 'button';
          x.className = 'x';
          x.textContent = '×';
          x.setAttribute('aria-label', `Stop comparing with ${name.textContent}`);
          x.onclick = () => {
            this.others[slot - 1] = null;
            this.refresh();
          };
          li.append(x);
        }
        return [li];
      }),
    );
    this.rows.classList.toggle('one', one);
    this.add.disabled = !this.others.includes(null);
    this.written = '';
  }

  tick() {
    if (this.part === null) return;
    this.plot.draw();
    const { day, days } = this.plot, text = [day, days, ...this.plot.series.map((s) => s.history.at((day ?? 0) - 1))].join();
    if (text === this.written) return;
    this.written = text;
    $('when').textContent = day !== null ? `Day ${day}` : days ? 'Now' : 'Start';
    const at = [this.part, ...this.others].filter((i) => i !== null);
    const early = (i: number) => (['node', 'source'].includes(model.parts[i]!.kind) ? full(this.network.number(i)) : '–');
    const numbers = this.plot.series.map((s, k) => (days ? full(s.history.at((day ?? 0) - 1) ?? 0) : early(at[k]!)));
    this.rows.querySelectorAll('b').forEach((b, k) => (b.textContent = numbers[k]!));
    this.canvas.setAttribute('aria-label', `Chart of ${days} days. ${$('when').textContent}: ${this.plot.series.map((s, k) => `${s.name} ${numbers[k]}`).join(', ')}`);
  }

  // ---- the window ----

  private get narrow() {
    return this.view.clientWidth < 700;
  }

  /** Puts the window where it was left, or at the right, always inside the view. */
  settle() {
    if (!this.open) return;
    const W = this.view.clientWidth, H = this.view.clientHeight, { top, bottom, right } = this.free(), em = parseFloat(getComputedStyle(this.box).fontSize);
    if (this.narrow) {
      const h = Math.min(this.place?.h ?? 20 * em, H - bottom - top);
      this.box.style.cssText = `left:8px;top:${H - bottom - h}px;width:${W - 16}px;height:${h}px`;
      return;
    }
    const w = 28 * em, h = Math.min(27 * em, H - top - bottom);
    const p = this.place ?? { x: W - w - 24 - right, y: Math.max(top, H - bottom - h), w, h };
    p.w = Math.min(p.w, W - 16);
    p.h = Math.min(p.h, H - 16);
    p.x = Math.min(Math.max(8, p.x), W - p.w - 8);
    p.y = Math.min(Math.max(8, p.y), H - p.h - 8);
    this.box.style.cssText = `left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px`;
  }

  private now() {
    const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = this.box;
    return { x, y, w, h };
  }

  /** Large, and back again. */
  private grow() {
    const { top, bottom } = this.free(), W = this.view.clientWidth, H = this.view.clientHeight;
    if (this.before) {
      this.place = this.before;
      this.before = null;
    } else {
      this.before = this.now();
      const w = Math.min(W - 48, 1100);
      this.place = { x: (W - w) / 2, y: top, w, h: H - top - bottom };
    }
    $('grow').setAttribute('aria-pressed', String(this.before !== null));
    this.settle();
  }

  private drag(handle: HTMLElement, edge: Edge | null) {
    handle.addEventListener('pointerdown', (e) => {
      if (e.button || (e.target as Element).closest('button') || (this.narrow && edge !== 'n')) return;
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      const start = this.now(), em = parseFloat(getComputedStyle(this.box).fontSize), W = this.view.clientWidth, H = this.view.clientHeight;
      const least = { w: 19 * em, h: 15 * em };
      const move = (m: PointerEvent) => {
        const dx = m.clientX - e.clientX, dy = m.clientY - e.clientY, p = { ...start };
        if (edge === null) Object.assign(p, { x: start.x + dx, y: start.y + dy });
        else {
          if (edge.includes('e')) p.w = Math.min(W - 8 - start.x, Math.max(least.w, start.w + dx));
          if (edge.includes('s')) p.h = Math.min(H - 8 - start.y, Math.max(least.h, start.h + dy));
          if (edge.includes('w')) {
            p.w = Math.min(start.x + start.w - 8, Math.max(least.w, start.w - dx));
            p.x = start.x + start.w - p.w;
          }
          if (edge.includes('n')) {
            p.h = Math.min(start.y + start.h - 8, Math.max(least.h, start.h - dy));
            p.y = start.y + start.h - p.h;
          }
        }
        this.place = p;
        this.before = null;
        $('grow').setAttribute('aria-pressed', 'false');
        this.settle();
      };
      handle.addEventListener('pointermove', move);
      const end = () => handle.removeEventListener('pointermove', move);
      handle.addEventListener('pointerup', end, { once: true });
      handle.addEventListener('pointercancel', end, { once: true });
    });
  }
}
