// The window with a slider for everything that can be set.
import type { Network } from './network';
import { balance, lost, population, settings } from './settings';
import type { Setting } from './settings';
import { icon } from './shapes';
import { full } from './format';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const TABS: [Setting['kind'], string, string][] = [
  ['node', 'Nodes', 'People in each group at the start. The total stays the same: when you move one, the large groups that are not held make room.'],
  ['source', 'Sources', 'Settings that other parts read. They work at once.'],
  ['splitter', 'Splitters', 'The chance of each way out, for one person. They work at once.'],
  ['adjuster', 'Adjusters', 'Limits for the chances that change while the model runs. They work at once.'],
];
const RESERVE = population.flatMap((s, i) => (s.group === 'Not infected' ? [i] : []));
const caps = population.map((s) => s.max);

const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 11h12v9H6Z"/><path class="shackle" d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/></svg>';
const tidy = (v: number) => String(Number(v.toPrecision(4)));

export class Tuner {
  private readonly box = $('tuner');
  private readonly rows = new Map<Setting, { range: HTMLInputElement; field: HTMLInputElement; note: HTMLElement; back: HTMLButtonElement }>();
  private readonly held = new Set<number>();
  /** the groups when a slider was grabbed, so that sliding back undoes everything */
  private before: number[] | null = null;
  private place: { x: number; y: number } | null = null;

  constructor(private readonly network: Network, private readonly view: HTMLElement, private readonly free: () => { top: number; bottom: number }, private readonly changed: (s: Setting | null) => void, open: (part: number) => void) {
    const tabs = $('tuner-tabs'), pages = $('tuner-pages');
    const buttons = TABS.map(([kind, title, what], n) => {
      const tab = document.createElement('button'), page = document.createElement('div');
      Object.assign(tab, { type: 'button', id: `tune-${kind}`, tabIndex: n ? -1 : 0 });
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', `page-${kind}`);
      tab.setAttribute('aria-selected', String(!n));
      tab.append(icon(kind), title);
      Object.assign(page, { id: `page-${kind}`, hidden: n > 0 });
      page.setAttribute('role', 'tabpanel');
      page.setAttribute('aria-labelledby', tab.id);
      const p = document.createElement('p');
      p.className = 'soft';
      p.textContent = what;
      page.append(p);
      const list = settings.filter((s) => s.kind === kind);
      for (const group of new Set(list.map((s) => s.group))) {
        const set = document.createElement('fieldset'), legend = document.createElement('legend');
        legend.textContent = group;
        set.append(legend, ...list.filter((s) => s.group === group).map((s) => this.row(s, open)));
        page.append(set);
      }
      tabs.append(tab);
      pages.append(page);
      return tab;
    });
    const show = (tab: HTMLElement) => {
      for (const t of buttons) {
        t.setAttribute('aria-selected', String(t === tab));
        t.tabIndex = t === tab ? 0 : -1;
        $(t.getAttribute('aria-controls')!).hidden = t !== tab;
      }
      pages.scrollTop = 0;
      $('tuner-total').hidden = tab !== buttons[0];
    };
    buttons.forEach((t, n) => {
      t.onclick = () => show(t);
      t.onkeydown = (e) => {
        const way = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (!way) return;
        const next = buttons[(n + way + buttons.length) % buttons.length]!;
        show(next);
        next.focus();
      };
    });
    this.drag($('tuner-grip'));
    this.refresh();
  }

  get open() {
    return !this.box.hidden;
  }

  show(open: boolean) {
    this.box.hidden = !open;
    if (open) this.settle();
    else this.network.hovered = null;
  }

  private row(s: Setting, open: (part: number) => void) {
    const row = document.createElement('div'), name = document.createElement('button'), field = document.createElement('input'), unit = document.createElement('span');
    const range = document.createElement('input'), note = document.createElement('small'), back = document.createElement('button'), full = `${s.group}: ${s.name}`;
    const times = s.unit === '%' ? 100 : 1;
    row.className = 'tune';
    row.title = s.why;
    Object.assign(name, { type: 'button', className: 'name', textContent: s.name, title: `${s.why}. Click to show this part and its chart` });
    name.onclick = () => open(s.part);
    unit.className = 'unit';
    unit.textContent = s.unit === '%' ? '%' : '';
    unit.setAttribute('aria-hidden', 'true');
    range.setAttribute('aria-description', s.why);
    const limits = { min: tidy(s.min * times), max: tidy(s.max * times) };
    Object.assign(field, { type: 'number', ...limits, step: 'any', inputMode: 'decimal' });
    Object.assign(range, { type: 'range', ...limits, step: tidy(s.step * times) });
    field.setAttribute('aria-label', full);
    range.setAttribute('aria-label', full);
    Object.assign(back, { type: 'button', className: 'back', textContent: '↺', title: 'Covid-19 value' });
    back.setAttribute('aria-label', `Covid-19 value for ${full}`);

    range.oninput = () => this.set(s, range.valueAsNumber / times);
    range.onchange = () => (this.before = null);
    field.onchange = () => {
      if (Number.isFinite(field.valueAsNumber)) this.set(s, field.valueAsNumber / times);
      this.before = null;
      this.refresh();
    };
    back.onclick = () => {
      this.set(s, s.start);
      this.before = null;
      range.focus();
    };
    // The part lights up in the network while its slider is in use.
    row.onpointerenter = () => (this.network.hovered = s.part);
    row.addEventListener('focusin', () => (this.network.hovered = s.part));
    row.onpointerleave = () => (this.network.hovered = null);
    row.addEventListener('focusout', () => (this.network.hovered = null));

    row.append(name, note, back, field, unit, range);
    if (s.unit === 'people') {
      const i = population.indexOf(s), lock = document.createElement('button');
      Object.assign(lock, { type: 'button', className: 'hold', innerHTML: LOCK });
      const say = () => {
        lock.setAttribute('aria-pressed', String(this.held.has(i)));
        lock.title = this.held.has(i) ? 'Held: does not make room for others' : 'Hold this number';
        lock.setAttribute('aria-label', `Hold ${s.name}`);
      };
      lock.onclick = () => {
        if (!this.held.delete(i)) this.held.add(i);
        say();
      };
      say();
      row.append(lock);
    }
    this.rows.set(s, { range, field, note, back });
    return row;
  }

  /** Changes one setting. Other groups make room, so that no person is added or lost. */
  set(s: Setting, value: number) {
    if (s.kind === 'node') {
      this.before ??= population.map((p) => p.value);
      balance(this.before, population.indexOf(s), value, this.held, caps, RESERVE).forEach((v, i) => (population[i]!.value = v));
    } else {
      if (s.name.startsWith('Exposed')) lost.value = false;
      s.value = Math.min(s.max, Math.max(s.min, value));
    }
    this.changed(s);
    this.refresh();
  }

  /** The slider was let go. */
  release() {
    this.before = null;
  }

  /** All numbers for Covid-19, or those of version 2. */
  use(key: 'start' | 'old') {
    for (const s of settings) s.value = s[key];
    lost.value = key === 'old';
    this.before = null;
    this.changed(null);
    this.refresh();
  }

  refresh() {
    for (const [s, { range, field, note, back }] of this.rows) {
      const times = s.unit === '%' ? 100 : 1, text = s.unit === 'people' ? String(s.value) : tidy(s.value * times);
      range.value = text;
      range.style.setProperty('--at', `${((s.value - s.min) / (s.max - s.min)) * 100}%`);
      if (document.activeElement !== field || Number(field.value) !== Number(text)) field.value = text;
      note.textContent = s.stay ? (s.value > 0 ? `after ${full(Number((1 / s.value).toPrecision(2)))} days` : 'never') : '';
      back.hidden = s.value === s.start;
    }
    $('tuner-sum').textContent = full(population.reduce((sum, s) => sum + s.value, 0));
  }

  // ---- the window ----

  /** At the right, or where it was left. A sheet at the bottom on small screens. */
  settle() {
    if (!this.open) return;
    const W = this.view.clientWidth, H = this.view.clientHeight, { top, bottom } = this.free(), em = parseFloat(getComputedStyle(this.box).fontSize);
    if (W < 700) {
      const h = Math.min(27 * em, H - bottom - Math.min(top, H * 0.15));
      this.box.style.cssText = `left:8px;top:${H - bottom - h}px;width:${W - 16}px;height:${h}px`;
      return;
    }
    const w = Math.min(27 * em, W - 16), h = Math.min(42 * em, H - top - bottom);
    const x = Math.min(Math.max(8, this.place?.x ?? W - w - 24), W - w - 8), y = Math.min(Math.max(8, this.place?.y ?? top), H - h - 8);
    this.box.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
  }

  private drag(handle: HTMLElement) {
    handle.addEventListener('pointerdown', (e) => {
      if (e.button || (e.target as Element).closest('button') || this.view.clientWidth < 700) return;
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      const { offsetLeft: x, offsetTop: y } = this.box;
      const move = (m: PointerEvent) => {
        this.place = { x: x + m.clientX - e.clientX, y: y + m.clientY - e.clientY };
        this.settle();
      };
      handle.addEventListener('pointermove', move);
      const end = () => handle.removeEventListener('pointermove', move);
      handle.addEventListener('pointerup', end, { once: true });
      handle.addEventListener('pointercancel', end, { once: true });
    });
  }
}
