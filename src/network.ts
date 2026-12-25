// Draws the network and lets people look around in it.
import { along, curve } from './curves';
import type { Point } from './curves';
import { full, short } from './format';
import { Machine, PHASES } from './machine';
import type { Kind, Model } from './model';
import { flows, model } from './model';
import { corners, LOOKS } from './shapes';
import type { Shown } from './shapes';

const ZOOM = [0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.65, 0.8, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5].map((z) => z * 1000);
const TICK = 1 / 60;
// How connectors, and parts that are not locked, find their place (from the Unity version, but coming to rest gently).
const FORCE = { pull: 0.75, push: 600, reach: 500, dead: 30, speed: 2, ease: 0.008 };
const FONT = '"Overpass Variable", "Segoe UI", sans-serif';
export const BACKGROUND = '#2f4b75';

export type Speed = 'slow' | 'normal' | 'fast';
/** Pictures (of 60 a second) for each phase of a day. Fast runs a whole day in every picture. */
const PACE: Record<Speed, number> = { slow: 5, normal: 1, fast: 0 };

interface Dot {
  kind: Kind;
  name: string;
  x: number;
  y: number;
  locked: boolean;
  near: number[];
  /** the number on display, which glides to the real one */
  value: number;
}
interface Line {
  from: number;
  to: number;
  via?: number;
  people: boolean;
  /** the part or connector that knows how much goes along it */
  amount: number;
  path: Path2D;
  /** places along it */
  samples: Point[];
  /** where the small arrow goes, and its angle */
  mark: [x: number, y: number, angle: number];
  box: Box;
  /** 0 to 1: how much of the moving look it has */
  live: number;
  /** 0 to 1: how much it stands out */
  tone: number;
}
// right, left, below, above, then the corners: right below, right above, left below, left above
const SIDES = [0, 1, 2, 3, 4, 5, 6, 7] as const;
type Side = (typeof SIDES)[number];
interface Label {
  i: number;
  side: Side;
  shown: boolean;
  alpha: number;
}
type Box = [x0: number, y0: number, x1: number, y1: number];
function bounds(parts: readonly { x: number; y: number }[]): Box {
  const xs = parts.map((p) => p.x), ys = parts.map((p) => p.y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
export interface Insets { top: number; right: number; bottom: number; left: number }

export class Network {
  readonly dots: Dot[];
  readonly options = { names: true, values: true, numbers: true, motion: true };
  speed: Speed = 'normal';
  /** runs on and on */
  playing = false;
  selected: number | null = null;
  hovered: number | null = null;
  dragged: number | null = null;
  /** only this kind of part stands out */
  kind: Kind | null = null;
  /** center and half the height of the view, in units */
  readonly camera = { x: -5700, y: 100, size: 1500 };
  private goal: { x?: number; y?: number; size: number } = { size: 1500 };
  private readonly order: number[];
  private readonly lines: Line[];
  private labels: Label[] = [];
  private labelKey = '';
  private layout = 0; // counts moves of parts
  private readonly widths = new Map<string, number>();
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private ticks = 0;
  private wait = 0;
  private warm = 0;
  private settled = false;
  private phase = -1;
  private until = 0;
  private width = 1;
  private height = 1;
  private dpr = 1;
  private readonly g: CanvasRenderingContext2D;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly model: Model, public machine: Machine) {
    this.g = canvas.getContext('2d', { alpha: false })!;
    this.dots = model.parts.map(({ kind, name, x, y }) => ({ kind, name, x, y, locked: kind !== 'connector', near: [], value: 0 }));
    for (const [a, b] of model.lines) {
      this.dots[a]!.near.push(b);
      this.dots[b]!.near.push(a);
    }
    this.order = this.dots.map((_, i) => i).filter((i) => this.dots[i]!.kind !== 'connector');
    this.lines = flows.map((f) => ({ ...f, amount: f.via ?? (f.people ? f.to : f.from), path: new Path2D(), samples: [], mark: [0, 0, 0], box: [0, 0, 0, 0], live: 0, tone: 1 }));
    this.bend();
    this.jump();
    this.resize();
    document.fonts.addEventListener('loadingdone', () => {
      this.widths.clear();
      this.labelKey = '';
    });
  }

  // ---- running ----

  get busy() {
    return this.phase >= 0;
  }

  /** Runs some days. Does nothing while days are still running. */
  run(days: number) {
    if (this.busy || this.playing) return;
    this.until = this.machine.day + days;
    this.phase = 0;
  }

  play(on: boolean) {
    this.playing = on;
    if (on && !this.busy) this.phase = 0;
  }

  reset(machine: Machine) {
    this.machine = machine;
    this.playing = false;
    this.phase = -1;
  }

  /** Parts go back to where they were at the start, and are locked again. */
  tidy() {
    this.model.parts.forEach(({ x, y, kind }, i) => Object.assign(this.dots[i]!, { x, y, locked: kind !== 'connector' }));
    this.bend();
  }

  private runModel() {
    if (this.phase < 0 || ++this.wait < PACE[this.speed]) return;
    this.wait = 0;
    if (this.speed === 'fast') {
      // Finish the day that is running, or do a whole one.
      while (this.phase < PHASES) this.machine.phase(this.phase++);
    } else if (this.phase < PHASES) this.machine.phase(this.phase);
    if (++this.phase > PHASES) this.phase = this.playing || this.machine.day < this.until ? 0 : -1;
    if (this.phase === 0 && !this.playing && this.machine.day >= this.until) this.phase = -1;
  }

  /** The number of a part at the end of the last day. */
  number(i: number): number {
    const s = this.machine.state[i]!, kind = this.dots[i]!.kind;
    return kind === 'source' ? s.pool : (s.history.at(-1) ?? this.machine.reading(i));
  }

  private jump() {
    this.dots.forEach((d, i) => (d.value = this.number(i)));
  }

  /** One sixtieth of a second. */
  tick() {
    this.ticks++;
    this.runModel();
    this.dots.forEach((d, i) => {
      const to = this.number(i);
      d.value = Math.abs(to - d.value) < Math.abs(to) * 1e-3 + 1e-9 ? to : d.value + (to - d.value) * 0.14;
    });
    this.settle();

    const focus = this.hovered ?? this.selected;
    for (const l of this.lines) {
      const amount = this.dots[l.amount]!.value;
      l.live += ((amount > 0.5 ? 1 : 0) - l.live) * 0.1;
      const out = focus !== null ? l.from !== focus && l.to !== focus : this.kind !== null && this.dots[l.from]!.kind !== this.kind && this.dots[l.to]!.kind !== this.kind;
      l.tone += ((out ? 0.3 : focus !== null ? 1.6 : 1) - l.tone) * 0.18;
    }
    for (const l of this.labels) l.alpha += ((l.shown ? 1 : 0) - l.alpha) * 0.2;

    const c = this.camera, to = this.goal, t = 8 * TICK;
    c.size += (to.size - c.size) * t;
    if (Math.abs(to.size - c.size) < to.size * 5e-4) c.size = to.size;
    if (to.x !== undefined && to.y !== undefined) {
      c.x += (to.x - c.x) * t;
      c.y += (to.y - c.y) * t;
    }
  }

  /** Parts that are not locked are drawn to their neighbors and pushed away by everything close. */
  private settle() {
    if (this.settled) return;
    this.warm = Math.min(1, this.warm + 0.01);
    let moved = false;
    this.dots.forEach((d, i) => {
      if (d.locked || i === this.dragged) return;
      let fx = 0, fy = 0;
      for (const n of d.near) {
        const o = this.dots[n]!, dx = o.x - d.x, dy = o.y - d.y;
        const pull = (Math.hypot(dx, dy) * TICK) / FORCE.pull;
        fx += dx * pull;
        fy += dy * pull;
      }
      const push = FORCE.push ** 2 * TICK;
      for (const o of this.dots) {
        const dx = o.x - d.x, dy = o.y - d.y, square = dx * dx + dy * dy;
        if (square === 0 || square > FORCE.reach ** 2) continue;
        fx -= (dx * push) / square;
        fy -= (dy * push) / square;
      }
      const force = Math.hypot(fx, fy);
      if (force < FORCE.dead) return;
      const step = Math.min(FORCE.speed * this.warm, (force - FORCE.dead) * FORCE.ease * this.warm);
      if (step < 0.02) return;
      d.x += (fx / force) * step;
      d.y += (fy / force) * step;
      moved = true;
    });
    if (moved) this.bend();
    else if (this.warm === 1 && this.dragged === null) this.settled = true;
  }

  /** Works out the curves anew. */
  private bend() {
    this.layout++;
    for (const l of this.lines) {
      const at = (i: number) => [this.dots[i]!.x, -this.dots[i]!.y] as const;
      const c = curve(at(l.from), at(l.to), l.via === undefined ? undefined : at(l.via)), path = new Path2D();
      path.moveTo(...c[0]!);
      for (let k = 1; k < c.length; k += 3) path.bezierCurveTo(...c[k]!, ...c[k + 1]!, ...c[k + 2]!);
      l.path = path;
      if (l.people) l.samples = along(c);
      l.box = bounds(c.map(([x, y]) => ({ x, y })));
      if (c.length === 7) l.mark = [...c[3]!, Math.atan2(c[4]![1] - c[2]![1], c[4]![0] - c[2]![0])];
      else l.mark = [(c[0]![0] + 3 * c[1]![0] + 3 * c[2]![0] + c[3]![0]) / 8, (c[0]![1] + 3 * c[1]![1] + 3 * c[2]![1] + c[3]![1]) / 8, Math.atan2(c[3]![1] + c[2]![1] - c[1]![1] - c[0]![1], c[3]![0] + c[2]![0] - c[1]![0] - c[0]![0])];
    }
  }

  // ---- looking around ----

  resize() {
    this.dpr = Math.min(2, devicePixelRatio || 1);
    this.width = this.canvas.clientWidth || 1;
    this.height = this.canvas.clientHeight || 1;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  /** pixels per unit */
  get scale() {
    return this.height / 2 / this.camera.size;
  }
  toScreen(x: number, y: number): [number, number] {
    return [this.width / 2 + (x - this.camera.x) * this.scale, this.height / 2 - (y - this.camera.y) * this.scale];
  }
  toWorld(x: number, y: number): [number, number] {
    return [this.camera.x + (x - this.width / 2) / this.scale, this.camera.y - (y - this.height / 2) / this.scale];
  }

  zoomStep(direction: 1 | -1) {
    const now = this.goal.size;
    const next = direction > 0 ? ZOOM.find((z) => z > now * 1.01) : ZOOM.findLast((z) => z < now * 0.99);
    this.goal = { size: next ?? now };
  }

  /** Moves the network by some pixels. */
  pan(dx: number, dy: number) {
    this.camera.x -= dx / this.scale;
    this.camera.y += dy / this.scale;
    this.goal = { size: this.goal.size };
  }

  /** Zooms around a point: fingers, or the wheel. */
  pinch(x: number, y: number, factor: number) {
    const [wx, wy] = this.toWorld(x, y);
    this.camera.size = Math.min(ZOOM.at(-1)!, Math.max(ZOOM[0]!, this.camera.size / factor));
    const [nx, ny] = this.toWorld(x, y);
    this.camera.x += wx - nx;
    this.camera.y += wy - ny;
    this.goal = { size: this.camera.size };
  }

  /** Shows everything (but not the few parts that count the days) in the part of the view that panels leave free. */
  showAll(free: Insets, at_once = false) {
    const [x0, y0, x1, y1] = bounds(this.dots.filter((_, i) => !this.model.parts[i]!.clock));
    const w = Math.max(80, this.width - free.left - free.right), h = Math.max(80, this.height - free.top - free.bottom);
    const size = Math.min(ZOOM.at(-1)!, (this.height / 2) * Math.max((x1 - x0) / w, (y1 - y0) / h));
    const unit = (2 * size) / this.height;
    this.goal = { x: (x0 + x1) / 2 + ((free.right - free.left) / 2) * unit, y: (y0 + y1) / 2 + ((free.top - free.bottom) / 2) * unit, size };
    if (at_once) Object.assign(this.camera, this.goal);
  }

  /** Brings a part to the middle of the free part of the view. */
  goTo(i: number, free: Insets) {
    const size = Math.min(this.goal.size, 650), unit = (2 * size) / this.height, d = this.dots[i]!;
    this.goal = { x: d.x + ((free.right - free.left) / 2) * unit, y: d.y + ((free.top - free.bottom) / 2) * unit, size };
  }

  // ---- parts ----

  moveTo(i: number, x: number, y: number) {
    Object.assign(this.dots[i]!, { x, y });
    this.settled = false;
    this.bend();
  }

  toggleLock(i: number) {
    this.dots[i]!.locked = !this.dots[i]!.locked;
    this.settled = false;
  }

  /** on the screen, in pixels */
  private radius(i: number) {
    const { radius, least } = LOOKS[this.dots[i]!.kind as Shown];
    return Math.max(radius * this.scale, least);
  }

  hit(px: number, py: number, slack = 6): number | null {
    let best: number | null = null, least = Infinity;
    for (const i of this.order) {
      const d = this.dots[i]!, [x, y] = this.toScreen(d.x, d.y);
      const far = Math.hypot(x - px, y - py) - this.radius(i);
      if (far <= slack && far < least) {
        least = far;
        best = i;
      }
    }
    if (best !== null) return best;
    // Names can be clicked too.
    for (const l of this.labels) {
      if (!l.shown) continue;
      const [x0, y0, x1, y1] = this.labelBox(l);
      if (px >= x0 && px <= x1 && py >= y0 && py <= y1) return l.i;
    }
    return null;
  }

  // ---- names: always at a size that can be read, and only where there is room ----

  private get textSize() {
    return Math.min(22, Math.max(12, 7 * this.scale));
  }
  private wide(text: string, bold = false) {
    const key = (bold ? '*' : '') + text;
    let w = this.widths.get(key);
    if (w === undefined) {
      this.g.font = `${bold ? 700 : 500} 100px ${FONT}`;
      this.widths.set(key, (w = this.g.measureText(text).width / 100));
    }
    return w;
  }
  /** Numbers of groups and totals stand below their name, unless there is room for them inside the part. */
  private below(i: number) {
    const kind = this.dots[i]!.kind;
    return this.options.values && this.known(i) && (kind === 'node' ? this.radius(i) < 19 : kind === 'sink' || (this.scale > 0.75 && kind !== 'splitter'));
  }
  /** Before the first day, only groups and settings have a number. */
  private known(i: number) {
    return this.machine.day > 0 || ['node', 'source'].includes(this.dots[i]!.kind);
  }
  private labelBox({ i, side }: Label): Box {
    const d = this.dots[i]!, [x, y] = this.toScreen(d.x, d.y), r = this.radius(i) + 5, s = this.textSize;
    const w = this.wide(d.name) * s, h = this.below(i) ? s * 2.2 : s * 1.15;
    if (side === 0) return [x + r, y - h / 2, x + r + w, y + h / 2];
    if (side === 1) return [x - r - w, y - h / 2, x - r, y + h / 2];
    if (side > 3) {
      const far = r * 0.6, left = side < 6 ? x + far : x - far - w, top = side % 2 ? y - far - h : y + far;
      return [left, top, left + w, top + h];
    }
    return side === 2 ? [x - w / 2, y + r, x + w / 2, y + r + h] : [x - w / 2, y - r - h, x + w / 2, y - r];
  }
  private placeLabels() {
    const key = [this.scale.toFixed(4), this.layout, this.options.names, this.options.values, this.kind, this.machine.day > 0].join();
    if (key === this.labelKey) return;
    this.labelKey = key;
    const old = new Map(this.labels.map((l) => [l.i, l]));
    const taken: Box[] = this.order.map((i) => {
      const [x, y] = this.toScreen(this.dots[i]!.x, this.dots[i]!.y), r = this.radius(i);
      return [x - r, y - r, x + r, y + r];
    });
    const main = (i: number) => this.dots[i]!.kind === 'node' && this.model.parts[i]!.label.endsWith('Population');
    const rank = (i: number) => (this.dots[i]!.kind === this.kind ? -1 : main(i) ? -0.5 : LOOKS[this.dots[i]!.kind as Shown].rank);
    const busy = this.lines.flatMap((l) => (l.people ? l.samples.map(([x, y]) => this.toScreen(x, -y)) : []));
    this.labels = [...this.order].sort((a, b) => rank(a) - rank(b)).map((i) => {
      const label: Label = { i, side: 0, shown: false, alpha: old.get(i)?.alpha ?? 0 };
      if (!this.options.names) return label;
      // Every side has a price: covering another part or name, or a line that people move along.
      const cost = (side: Side) => {
        const [x0, y0, x1, y1] = this.labelBox({ ...label, side });
        let sum = 0;
        taken.forEach((t, k) => {
          const w = Math.min(x1 + 3, t[2]) - Math.max(x0 - 3, t[0]), h = Math.min(y1 + 1, t[3]) - Math.max(y0 - 1, t[1]);
          if (w > 0 && h > 0) sum += (k < this.order.length ? 1e3 : 1e6) + w * h;
        });
        if (sum === 0 && rank(i) <= 2) for (const [x, y] of busy) if (x > x0 && x < x1 && y > y0 && y < y1) sum++;
        return sum;
      };
      // Names stay on their side while it is not much worse, so that they don't hop around.
      const before = old.get(i)?.side;
      let least = Infinity;
      for (const side of SIDES) {
        const price = cost(side) - (side === before ? 2 : 0);
        if (price < least) {
          least = price;
          label.side = side;
        }
        if (price <= 0 && before === undefined) break;
      }
      // The groups of people may cover a smaller part, but never another name.
      label.shown = least < 1e3 || (main(i) && least < 1e6);
      if (label.shown) taken.push(this.labelBox(label));
      return label;
    });
  }

  // ---- drawing ----

  draw() {
    const { g, dpr, width, height } = this, z = this.scale;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalAlpha = 1;
    g.fillStyle = BACKGROUND;
    g.fillRect(0, 0, width, height);
    // The lines are drawn in units, with y pointing down. Everything else is drawn in pixels.
    g.setTransform(dpr * z, 0, 0, dpr * z, dpr * (width / 2 - this.camera.x * z), dpr * (height / 2 + this.camera.y * z));
    this.drawLines(g, z);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const i of this.order) this.drawPart(g, i);
    this.placeLabels();
    const tags = [...new Set([this.selected, this.hovered])].filter((i) => i !== null).map((i) => [i, this.tagBox(i)] as const);
    for (const l of this.labels) {
      if (l.alpha < 0.02) continue;
      const box = this.labelBox(l);
      if (!tags.some(([i, t]) => i === l.i || (box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1]))) this.drawLabel(g, l, box);
    }
    for (const [i, box] of tags) this.drawTag(g, i, box);
  }

  private drawLines(g: CanvasRenderingContext2D, z: number) {
    const [left, top] = this.toWorld(0, 0), [right, bottom] = this.toWorld(this.width, this.height);
    const moving = this.options.motion && !this.still.matches;
    g.lineCap = 'round';
    for (const people of [false, true]) {
      if (!people && !this.options.numbers) continue;
      for (const l of this.lines) {
        if (l.people !== people || l.box[2] < left - 20 || l.box[0] > right + 20 || l.box[3] < -top - 20 || l.box[1] > -bottom + 20) continue;
        // As thick as the logarithm of the number of people that move along it.
        const thick = people ? Math.max(1.5, Math.min(14, 1.5 + Math.log(Math.max(1, this.dots[l.amount]!.value)) * 0.75 * Math.sqrt(z / 0.4))) : 1.25;
        const wide = 1.25 + (thick - 1.25) * (people ? l.live : 1);
        g.setLineDash([]);
        g.lineWidth = wide / z;
        g.globalAlpha = 1;
        const tone = l.tone;
        g.strokeStyle = people ? `rgba(196,214,240,${Math.min(0.75, 0.34 * tone)})` : `rgba(150,196,238,${Math.min(0.85, 0.27 * tone)})`;
        g.stroke(l.path);
        if (people && l.live > 0.02) {
          const step = Math.max(7, wide * 3.4);
          g.setLineDash([(step * 0.28) / z, (step * 0.72) / z]);
          g.lineDashOffset = moving ? -(((this.ticks * 0.018) % 1) * step) / z : 0;
          g.strokeStyle = `rgba(255,255,255,${Math.min(1, 0.95 * tone) * l.live})`;
          g.lineWidth = (wide * 0.82) / z;
          g.stroke(l.path);
        }
        if (z > 0.55 || tone > 1.2) this.drawMark(g, l, z, wide, people);
      }
    }
    g.setLineDash([]);
  }

  /** A small arrow halfway shows where the line goes. */
  private drawMark(g: CanvasRenderingContext2D, l: Line, z: number, wide: number, people: boolean) {
    const [x, y, angle] = l.mark, r = (people ? 3.6 + Math.min(wide, 9) * 0.42 : 3.6) / z;
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.beginPath();
    g.moveTo(-r * 0.7, -r);
    g.lineTo(r, 0);
    g.lineTo(-r * 0.7, r);
    g.closePath();
    g.fillStyle = people ? '#fff' : '#96c4ee';
    g.globalAlpha = Math.min(1, l.tone * (people ? 1 : 0.8));
    g.setLineDash([]);
    g.strokeStyle = BACKGROUND;
    g.lineWidth = 3 / z;
    g.lineJoin = 'round';
    g.stroke();
    g.fill();
    g.restore();
  }

  private outline(g: CanvasRenderingContext2D, x: number, y: number, sides: number, r: number) {
    g.beginPath();
    if (sides) {
      for (const [cx, cy] of corners(sides, r)) g.lineTo(x + cx, y + cy);
      g.closePath();
    } else g.arc(x, y, r, 0, 2 * Math.PI);
  }

  private drawPart(g: CanvasRenderingContext2D, i: number) {
    const d = this.dots[i]!, look = LOOKS[d.kind as Shown], [x, y] = this.toScreen(d.x, d.y), r = this.radius(i);
    if (x < -40 - r || y < -40 - r || x > this.width + 40 + r || y > this.height + 40 + r) return;
    g.globalAlpha = this.kind !== null && d.kind !== this.kind && i !== this.selected && i !== this.hovered ? 0.25 : 1;
    g.lineJoin = 'round';
    if (i === this.selected || i === this.hovered) {
      g.beginPath();
      g.arc(x, y, r + 6, 0, 2 * Math.PI);
      g.fillStyle = i === this.selected ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.16)';
      g.fill();
      if (i === this.selected) {
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.stroke();
      }
    }
    if (!d.locked) {
      g.beginPath();
      g.arc(x, y, r + 6, 0, 2 * Math.PI);
      g.setLineDash([4, 4]);
      g.strokeStyle = '#ffa24a';
      g.lineWidth = 2;
      g.stroke();
      g.setLineDash([]);
    }
    this.outline(g, x, y, look.sides, r);
    g.fillStyle = look.fill ?? BACKGROUND;
    g.fill();
    g.strokeStyle = look.line;
    g.lineWidth = r * (look.fill ? 0.18 : 0.26);
    g.stroke();
    if (d.kind === 'node' && this.options.values && !this.below(i)) {
      const size = r * 0.6, text = short(this.steady(i));
      g.fillStyle = '#111c30';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `700 ${size}px ${FONT}`;
      g.fillText(text, x, y + size * 0.08);
    }
    g.globalAlpha = 1;
  }

  /** The number on display without decimals that only come from gliding. */
  private steady(i: number) {
    return Number.isInteger(this.number(i)) ? Math.round(this.dots[i]!.value) : this.dots[i]!.value;
  }

  private drawLabel(g: CanvasRenderingContext2D, l: Label, box: Box) {
    if (box[2] < 0 || box[3] < 0 || box[0] > this.width || box[1] > this.height) return;
    const d = this.dots[l.i]!, s = this.textSize, below = this.below(l.i);
    const align = [0, 4, 5].includes(l.side) ? 'left' : [1, 6, 7].includes(l.side) ? 'right' : 'center';
    const x = align === 'left' ? box[0] : align === 'right' ? box[2] : (box[0] + box[2]) / 2, y = box[1] + s * 0.62;
    g.globalAlpha = l.alpha * (this.kind !== null && d.kind !== this.kind ? 0.25 : 1);
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.strokeStyle = BACKGROUND;
    g.lineWidth = 4;
    const write = (text: string, weight: number, color: string, at: number) => {
      g.font = `${weight} ${s}px ${FONT}`;
      g.strokeText(text, x, at);
      g.fillStyle = color;
      g.fillText(text, x, at);
    };
    write(d.name, 500, d.kind === 'node' || d.kind === 'sink' ? '#fff' : '#d3deee', y);
    if (below) write(full(this.steady(l.i)), 700, '#fff', y + s * 1.08);
    g.globalAlpha = 1;
  }

  /** The part under the mouse and the selected one always say their name. */
  private tagText(i: number) {
    return [this.dots[i]!.name, this.known(i) ? full(this.steady(i)) : ''] as const;
  }
  private tagBox(i: number): Box {
    const [name, value] = this.tagText(i), s = Math.max(14, this.textSize), [x, y] = this.toScreen(this.dots[i]!.x, this.dots[i]!.y);
    const w = this.wide(name) * s + (value ? this.wide(value, true) * s + 10 : 0) + 22, h = s + 14, r = this.radius(i) + 12;
    const left = Math.max(6, Math.min(this.width - w - 6, x - w / 2)), top = y + r + h > this.height - 6 ? y - r - h : y + r;
    return [left, top, left + w, top + h];
  }
  private drawTag(g: CanvasRenderingContext2D, i: number, [x0, y0, x1, y1]: Box) {
    const [name, value] = this.tagText(i), s = Math.max(14, this.textSize);
    g.fillStyle = 'rgba(17,28,48,.94)';
    g.beginPath();
    g.roundRect(x0, y0, x1 - x0, y1 - y0, 8);
    g.fill();
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    g.textAlign = 'left';
    g.font = `500 ${s}px ${FONT}`;
    g.fillText(name, x0 + 11, (y0 + y1) / 2 + 1);
    g.textAlign = 'right';
    g.font = `700 ${s}px ${FONT}`;
    g.fillText(value, x1 - 11, (y0 + y1) / 2 + 1);
  }
}

/** The model with other settings than the original ones. */
export function withSettings(exposed: number): Model {
  const parts = model.parts.map((p) => ({ ...p })), of = (label: string) => parts.find((p) => p.kind === 'node' && p.label === label)!;
  const e = of('Exposed Population'), s = of('Susceptible Population');
  s.pool! += e.pool! - exposed;
  e.pool = exposed;
  return { ...model, parts };
}
