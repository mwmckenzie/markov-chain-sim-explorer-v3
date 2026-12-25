// Draws the network and lets people look around in it: the web version of GraphNode, GraphLine, GVCameraController,
// MouseDragCamera and MouseDragger. The numbers in here come from the Unity scene.
import type { Machine } from './machine';
import { PHASES } from './machine';
import type { Kind, Model } from './model';
import { corners, LOOKS } from './shapes';

const ZOOM = [0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5, 0.65, 0.8, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5].map((z) => z * 1000);
const START = { x: -5276, y: -277, size: 1000 };
const AVERAGE = 240; // readings: the numbers glide to their new value in four seconds
const TICK = 1 / 60;
const FORCE = { pull: 0.75, push: 600, reach: 500, dead: 30, speed: 2 };

const oneDigit = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** 950 is 950.0, 1328 is 1.3K. */
export function short(v: number): string {
  if (Math.abs(v) < 0.05) v = 0;
  if (v < 1e3) return oneDigit.format(v);
  if (v < 1e6) return oneDigit.format(v / 1e3) + 'K';
  return oneDigit.format(v / 1e6) + 'M';
}

interface Dot {
  kind: Kind;
  label: string;
  x: number;
  y: number;
  locked: boolean;
  near: number[];
  /** the last readings, their sum and how many there are */
  past: Float64Array;
  sum: number;
  count: number;
}

type Box = [x0: number, y0: number, x1: number, y1: number];
function bounds(parts: readonly { x: number; y: number }[]): Box {
  const xs = parts.map((p) => p.x), ys = parts.map((p) => p.y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

export type Control = 'lock' | 'info' | 'close';
export type Hit = { part: number; control?: Control };

export class Network {
  readonly dots: Dot[];
  selected: number | null = null;
  hovered: number | null = null;
  dragged: number | null = null;
  /** center and half the height of the view, in units */
  readonly camera = { ...START };
  private goal: { x?: number; y?: number; size: number } = { size: START.size };
  private readonly order: number[];
  private readonly bright: Uint8Array; // lines that got their color back since they were last quiet
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly bounds: Box;
  private readonly main: Box; // without the parts that count the days
  private ticks = 0;
  private slot = 0;
  private warm = 0;
  private settled = false;
  private phase = -1;
  private until = 0;
  private width = 1;
  private height = 1;
  private dpr = 1;
  private readonly g: CanvasRenderingContext2D;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly model: Model, readonly machine: Machine) {
    this.g = canvas.getContext('2d', { alpha: false })!;
    this.dots = model.parts.map(({ kind, label, x, y }) => ({ kind, label, x, y, locked: kind !== 'connector', near: [], past: new Float64Array(AVERAGE), sum: 0, count: 0 }));
    for (const [a, b] of model.lines) {
      this.dots[a]!.near.push(b);
      this.dots[b]!.near.push(a);
    }
    this.order = this.dots.map((_, i) => i).filter((i) => this.dots[i]!.kind !== 'connector');
    this.bright = new Uint8Array(model.lines.length);
    this.bounds = bounds(model.parts);
    this.main = bounds(model.parts.filter((p) => !p.clock));
    this.resize();
  }

  // ---- running ----

  get busy() {
    return this.phase >= 0;
  }

  /** Runs some days, one phase per frame like Unity. Does nothing while days are still running. */
  run(days: number) {
    if (this.busy) return;
    this.until = this.machine.day + days;
    this.phase = 0;
  }

  /** One sixtieth of a second. */
  tick() {
    this.ticks++;
    if (this.phase >= 0) {
      if (this.phase < PHASES) this.machine.phase(this.phase);
      if (this.phase === 3) this.bright.fill(1);
      if (++this.phase > PHASES) this.phase = this.machine.day < this.until ? 0 : -1;
    }
    this.dots.forEach((d, i) => {
      const v = this.machine.reading(i);
      d.sum += v - d.past[this.slot]!;
      d.past[this.slot] = v;
      if (d.count < AVERAGE) d.count++;
    });
    this.slot = (this.slot + 1) % AVERAGE;
    this.settle();

    const c = this.camera, to = this.goal, t = 5 * TICK;
    c.size += (to.size - c.size) * t;
    if (to.x !== undefined && to.y !== undefined) {
      c.x += (to.x - c.x) * t;
      c.y += (to.y - c.y) * t;
    }
  }

  value(i: number) {
    const d = this.dots[i]!;
    return d.count ? d.sum / d.count : 0;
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
        const pull = (Math.hypot(dx, dy) * TICK) / (this.warm * FORCE.pull);
        fx += dx * pull;
        fy += dy * pull;
      }
      const push = (this.warm * FORCE.push) ** 2 * TICK;
      for (const o of this.dots) {
        const dx = o.x - d.x, dy = o.y - d.y, square = dx * dx + dy * dy;
        if (square === 0 || square > FORCE.reach ** 2) continue;
        fx -= (dx * push) / square;
        fy -= (dy * push) / square;
      }
      const force = Math.hypot(fx, fy);
      if (force < FORCE.dead) return;
      const part = Math.min(1, FORCE.speed / force);
      d.x += fx * part;
      d.y += fy * part;
      moved = true;
    });
    // Everything stands still until something is moved or unlocked. (Some parts keep trembling, as in Unity.)
    if (!moved && this.warm === 1 && this.dragged === null) this.settled = true;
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

  /** One turn of the wheel: the next of the zoom steps of the Unity version. */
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

  /** Two fingers: zooms around the point between them. */
  pinch(x: number, y: number, factor: number) {
    const [wx, wy] = this.toWorld(x, y);
    this.camera.size = Math.min(ZOOM.at(-1)!, Math.max(ZOOM[0]!, this.camera.size / factor));
    const [nx, ny] = this.toWorld(x, y);
    this.camera.x += wx - nx;
    this.camera.y += wy - ny;
    this.goal = { size: this.camera.size };
  }

  showAll() {
    const [x0, y0, x1, y1] = this.main;
    const size = Math.max((y1 - y0) / 2, ((x1 - x0) / 2) * (this.height / this.width)) * 1.1;
    this.goal = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, size: Math.min(ZOOM.at(-1)!, size) };
  }

  // ---- parts ----

  moveTo(i: number, x: number, y: number) {
    Object.assign(this.dots[i]!, { x, y });
    this.wake();
  }

  toggleLock(i: number) {
    this.dots[i]!.locked = !this.dots[i]!.locked;
    this.wake();
  }

  wake() {
    this.settled = false;
  }

  /** The small buttons of the selected part. They keep a size that can be clicked when the network is far away. */
  private controls(i: number) {
    const d = this.dots[i]!;
    if (d.kind === 'connector') return [];
    const z = this.scale, [x, y] = this.toScreen(d.x, d.y), [cx, cy] = LOOKS[d.kind].controls;
    const r = Math.max(5.12 * z, 10), step = Math.max(12 * z, 23);
    const left = x + Math.max(cx * z, 14), top = y - Math.max(cy * z, 20);
    return (['lock', 'info', 'close'] as const).map((control, k) => ({ control, x: left + k * step, y: top, r }));
  }

  hit(px: number, py: number, slack = 5): Hit | null {
    if (this.selected !== null) {
      for (const c of this.controls(this.selected)) if (Math.hypot(c.x - px, c.y - py) <= c.r + 2) return { part: this.selected, control: c.control };
    }
    let best: Hit | null = null, least = Infinity;
    for (const i of this.order) {
      const d = this.dots[i]!, [x, y] = this.toScreen(d.x, d.y), r = LOOKS[d.kind as 'node'].radius * this.scale;
      const far = Math.hypot(x - px, y - py);
      if (far <= Math.max(r, 4) + slack && far < least) {
        least = far;
        best = { part: i };
      }
    }
    return best;
  }

  // ---- drawing ----

  draw() {
    const { g, dpr, width, height } = this, z = this.scale;
    const [left, top] = this.toWorld(0, 0), [right, bottom] = this.toWorld(width, height);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#314d79';
    g.fillRect(0, 0, width, height);
    // From here on in units, with y pointing down.
    g.setTransform(dpr * z, 0, 0, dpr * z, dpr * (width / 2 - this.camera.x * z), dpr * (height / 2 + this.camera.y * z));
    const [x0, y0, x1, y1] = this.bounds, edge = 53;
    g.fillStyle = 'rgba(26,41,65,.09)';
    g.beginPath();
    g.roundRect(x0 - edge, -y1 - edge, x1 - x0 + 2 * edge, y1 - y0 + 2 * edge, 25);
    g.fill();

    this.drawLines(g, z, left, right, bottom, top);

    g.setLineDash([]);
    if (z > 0.15) {
      g.fillStyle = '#fff';
      for (const d of this.dots) if (d.kind === 'connector') g.fillRect(d.x - 0.7, -d.y - 0.7, 1.4, 1.4);
    }
    const pad = 20;
    for (const i of this.order) {
      const d = this.dots[i]!;
      if (d.x > left - 400 && d.x < right + pad && d.y > bottom - pad && d.y < top + pad) this.drawPart(g, i, z);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (this.selected !== null) this.drawControls(g, this.selected);
    // Names are tiny from far away, so the part under the mouse and the selected one say theirs readably.
    for (const i of new Set([this.hovered, this.selected])) if (i !== null) this.drawName(g, i, z);
  }

  private drawLines(g: CanvasRenderingContext2D, z: number, left: number, right: number, bottom: number, top: number) {
    const shift = this.still.matches ? 0 : (this.ticks * 0.02) % 1;
    const value = this.dots.map((_, i) => this.value(i));
    this.model.lines.forEach(([from, to, alpha], i) => {
      // As thick as the logarithm of the smaller number at its ends.
      let wide = Math.log(Math.min(value[from]!, value[to]!));
      const quiet = !(wide > 0.05);
      if (quiet) {
        wide = 0.5;
        this.bright[i] = 0;
      }
      const a = this.dots[from]!, b = this.dots[to]!;
      if (Math.max(a.x, b.x) < left - 20 || Math.min(a.x, b.x) > right + 20 || Math.max(a.y, b.y) < bottom - 20 || Math.min(a.y, b.y) > top + 20) return;
      const length = Math.hypot(a.x - b.x, a.y - b.y);
      if (length === 0) return;
      g.beginPath();
      g.moveTo(a.x, -a.y);
      g.lineTo(b.x, -b.y);
      g.setLineDash([]);
      g.lineCap = 'butt';
      g.strokeStyle = '#808080';
      g.lineWidth = Math.max(0.25, 0.25 / z);
      g.stroke();

      const color = this.bright[i] ? [255, alpha] : [128, 1];
      const period = length / Math.max(1, Math.round(length / (4 * wide)));
      const fine = period * z < 3; // too fine to see: the same color, half as strong
      g.strokeStyle = `rgba(${color[0]},${color[0]},${color[0]},${color[1]! * (fine ? 0.5 : 1)})`;
      g.lineWidth = wide;
      if (!fine) {
        g.lineCap = 'round';
        g.setLineDash([Math.max(0.01, period / 2 - wide), period / 2 + wide]);
        g.lineDashOffset = -(shift * period + wide / 2);
      }
      g.stroke();
    });
  }

  private outline(g: CanvasRenderingContext2D, x: number, y: number, sides: number, r: number, width: number) {
    // Unity draws the width of a circle inside its radius, and centers that of the other shapes on it.
    if (!sides) r -= width / 2;
    g.beginPath();
    if (sides) {
      for (const [cx, cy] of corners(sides, r)) g.lineTo(x + cx, y + cy);
      g.closePath();
    } else g.arc(x, y, r, 0, 2 * Math.PI);
    g.lineWidth = width;
    return sides ? 2 * sides * r * Math.sin(Math.PI / sides) : 2 * Math.PI * r;
  }

  private drawPart(g: CanvasRenderingContext2D, i: number, z: number) {
    const d = this.dots[i]!, look = LOOKS[d.kind as 'node'], x = d.x, y = -d.y;
    if (look.fill) {
      this.outline(g, x, y, look.sides, look.radius, 0);
      if (d.kind === 'splitter') {
        const fill = g.createRadialGradient(x, y, 0, x, y, 9.27);
        fill.addColorStop(0, '#ff9700');
        fill.addColorStop(1, '#ff0039');
        g.fillStyle = fill;
      } else g.fillStyle = look.fill;
      g.fill();
    }
    g.setLineDash([]);
    g.lineCap = 'butt';
    g.lineJoin = 'miter';
    this.outline(g, x, y, look.sides, look.line[0], look.line[1]);
    g.strokeStyle = look.line[2];
    g.stroke();

    const dashed = (ring: [number, number], color: string) => {
      // Rounded corners make these a little smaller than the plain shapes.
      const inset = look.sides ? ring[1] / 2 / Math.cos(Math.PI / look.sides) : 0;
      const period = this.outline(g, x, y, look.sides, ring[0] - inset, ring[1]) / 10;
      g.lineJoin = 'round';
      g.setLineDash([period / 2]);
      g.lineDashOffset = this.still.matches ? 0 : -((this.ticks * 0.01) % 1) * period;
      g.strokeStyle = color;
      g.stroke();
    };
    if (d.locked) dashed(look.locked, '#ff6600');
    if (i === this.selected) dashed(look.selected, '#ffe400');

    const [lx, ly, size, font] = look.label, [valueSize, valueColor] = look.value;
    g.textBaseline = 'middle';
    if (size * z > 1.6) {
      g.fillStyle = '#fff';
      g.textAlign = 'left';
      g.font = `${size}px "${font}", sans-serif`;
      g.fillText(d.label, x + lx, y - ly);
    }
    if (valueSize * z > 2) {
      g.fillStyle = valueColor;
      g.textAlign = 'center';
      g.font = `${valueSize}px Arimo, sans-serif`;
      g.fillText(short(this.value(i)), x, y + valueSize * 0.05);
    }
  }

  private drawControls(g: CanvasRenderingContext2D, i: number) {
    for (const { control, x, y, r } of this.controls(i)) {
      g.setLineDash([]);
      g.beginPath();
      g.arc(x, y, r, 0, 2 * Math.PI);
      g.fillStyle = '#fff';
      g.fill();
      g.strokeStyle = g.fillStyle = '#141d2b';
      g.lineWidth = r * 0.2;
      g.lineCap = 'round';
      const u = r / 10;
      g.beginPath();
      if (control === 'close') {
        g.moveTo(x - 3.5 * u, y - 3.5 * u);
        g.lineTo(x + 3.5 * u, y + 3.5 * u);
        g.moveTo(x + 3.5 * u, y - 3.5 * u);
        g.lineTo(x - 3.5 * u, y + 3.5 * u);
        g.stroke();
      } else if (control === 'info') {
        g.moveTo(x, y - 0.5 * u);
        g.lineTo(x, y + 4.5 * u);
        g.stroke();
        g.beginPath();
        g.arc(x, y - 4.2 * u, 1.3 * u, 0, 2 * Math.PI);
        g.fill();
      } else {
        const open = this.dots[i]!.locked ? 0 : 2.6 * u;
        g.fillRect(x - 4 * u, y - 0.8 * u, 8 * u, 5.8 * u);
        g.moveTo(x - 2.5 * u + open, y - 1 * u);
        g.lineTo(x - 2.5 * u + open, y - 3 * u);
        g.arc(x + open, y - 3 * u, 2.5 * u, Math.PI, 0);
        if (!open) g.lineTo(x + 2.5 * u, y - 1 * u);
        g.stroke();
      }
    }
  }

  private drawName(g: CanvasRenderingContext2D, i: number, z: number) {
    const d = this.dots[i]!, look = LOOKS[d.kind as 'node'];
    if (look.label[2] * z >= 11) return;
    const text = `${d.label}: ${short(this.value(i))}`;
    g.font = '14px "Open Sans", sans-serif';
    const wide = g.measureText(text).width + 16, [x, y] = this.toScreen(d.x, d.y);
    const left = Math.max(6, Math.min(this.width - wide - 6, x - wide / 2)), top = y + Math.max(14 * z, 8) + 6;
    g.fillStyle = 'rgba(20,29,43,.88)';
    g.beginPath();
    g.roundRect(left, top, wide, 24, 6);
    g.fill();
    g.fillStyle = '#fff';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(text, left + 8, top + 12.5);
  }
}
