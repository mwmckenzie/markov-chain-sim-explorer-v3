// The chart: the numbers of up to four parts on every day so far. Scales glide when the numbers outgrow them.
import { full, short } from './format';

export interface Series {
  name: string;
  color: string;
  history: readonly number[];
}
export const COLORS = ['#2e9bd6', '#d9772b', '#a86be0', '#1fa06f'];
const SURFACE = '#18263e', GRID = '#34445f', SOFT = '#b7c5da';

/** Round steps for a scale: 1, 2 or 5 times a power of ten. */
export function niceStep(span: number, parts: number, whole = false): number {
  const raw = span / Math.max(1, parts), power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].find((k) => k * power >= raw * 0.999)! * power;
  return whole ? Math.max(1, step) : step;
}

export class Plot {
  series: Series[] = [];
  /** how many days to show; 0 is all */
  range = 0;
  /** the day under the pointer, counted from 1 */
  day: number | null = null;
  private scale: [first: number, last: number, low: number, high: number] | null = null;
  private drawn = '';
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)');
  private left = 0;
  private right = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  get days() {
    return Math.max(0, ...this.series.map((s) => s.history.length));
  }

  /** Starts over without gliding, for another part. */
  restart() {
    this.scale = null;
  }

  /** The day at a place in the canvas, in pixels. */
  dayAt(x: number): number | null {
    if (!this.scale || this.right <= this.left) return null;
    const [first, last] = this.scale, t = Math.min(1, Math.max(0, (x - this.left) / (this.right - this.left)));
    return Math.max(1, Math.min(this.days, Math.round(first + t * (last - first))));
  }

  private target(): [number, number, number, number] {
    const last = this.days, first = this.range && last > this.range ? last - this.range + 1 : 1;
    let low = Infinity, high = -Infinity;
    for (const { history } of this.series) {
      for (let d = first; d <= history.length; d++) {
        const v = history[d - 1]!;
        if (v < low) low = v;
        if (v > high) high = v;
      }
    }
    if (low === Infinity) return [1, 2, 0, 1];
    // From zero, unless the numbers hardly change compared with their size.
    if (low >= 0 && (low < high * 0.8 || low === high)) low = 0;
    if (high === low) high = low + 1;
    const step = niceStep(high - low, 4);
    return [first, Math.max(last, first + 1), Math.floor(low / step + 1e-9) * step, high + (high - low) * 0.06];
  }

  draw() {
    const { canvas } = this, dpr = Math.min(2, devicePixelRatio || 1), W = canvas.clientWidth, H = canvas.clientHeight;
    if (!W || !H) return;
    const goal = this.target();
    if (!this.scale || this.still.matches) this.scale = goal;
    else this.scale = this.scale.map((v, i) => (Math.abs(goal[i]! - v) < (i < 2 ? 0.01 : (goal[3] - goal[2]) * 1e-3) ? goal[i]! : v + (goal[i]! - v) * 0.16)) as typeof goal;
    // Nothing new: leave the picture as it is.
    const key = [W, H, dpr, this.day, this.scale, this.series.map((s) => s.name + s.color + s.history.length + s.history.at(-1))].join();
    if (key === this.drawn) return;
    this.drawn = key;

    const w = Math.round(W * dpr), h = Math.round(H * dpr), g = canvas.getContext('2d')!;
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const size = Math.max(12, Math.min(15, W / 34));
    g.font = `500 ${size}px "Overpass Variable", "Segoe UI", sans-serif`;
    g.textBaseline = 'middle';
    const [first, last, low, high] = this.scale;

    // Scale at the left
    const step = niceStep(high - low, Math.max(2, Math.min(6, H / 48))), ticks: number[] = [];
    for (let v = Math.ceil(low / step - 1e-6) * step; v <= high; v += step) ticks.push(Number(v.toPrecision(12)));
    // Short numbers, unless two of them would read the same.
    const write = high >= 10000 && new Set(ticks.map(short)).size === ticks.length ? short : full;
    const left = (this.left = Math.max(...ticks.map((v) => g.measureText(write(v)).width)) + 12), right = (this.right = W - 14), top = 10, bottom = H - size - 12;
    const x = (d: number) => left + ((d - first) / (last - first)) * (right - left), y = (v: number) => bottom - ((v - low) / (high - low)) * (bottom - top);
    g.lineWidth = 1;
    g.textAlign = 'right';
    for (const v of ticks) {
      g.strokeStyle = GRID;
      g.beginPath();
      g.moveTo(left, Math.round(y(v)) + 0.5);
      g.lineTo(right, Math.round(y(v)) + 0.5);
      g.stroke();
      g.fillStyle = SOFT;
      g.fillText(write(v), left - 8, y(v) + 1);
    }
    // Days below
    g.textAlign = 'center';
    const days = niceStep(last - first, Math.max(2, W / 80), true);
    for (let d = Math.ceil(first / days) * days || days; d <= last + 0.01; d += days) g.fillText(String(d), x(d), H - size / 2);

    if (!this.days) {
      g.fillStyle = '#fff';
      g.fillText('Run a day to see the numbers here.', (left + right) / 2, (top + bottom) / 2);
      return;
    }

    g.save();
    g.beginPath();
    g.rect(left - 1, 0, W - left + 1, bottom + 1);
    g.clip();
    g.lineJoin = g.lineCap = 'round';
    const from = Math.max(1, Math.floor(first) - 1);
    [...this.series].reverse().forEach(({ history, color }, at) => {
      const line = new Path2D();
      for (let d = from; d <= history.length; d++) line.lineTo(x(d), y(history[d - 1]!));
      if (at === this.series.length - 1 && low === 0) {
        const area = new Path2D(line);
        area.lineTo(x(history.length), y(0));
        area.lineTo(x(from), y(0));
        const fill = g.createLinearGradient(0, top, 0, bottom);
        fill.addColorStop(0, color + '55');
        fill.addColorStop(1, color + '08');
        g.fillStyle = fill;
        g.fill(area);
      }
      g.strokeStyle = color;
      g.lineWidth = 2;
      g.stroke(line);
    });
    g.restore();
    // The day under the pointer, or the last one
    const day = this.day === null ? null : Math.min(this.days, this.day);
    if (day !== null && day >= first - 0.5) {
      g.strokeStyle = SOFT;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x(day), top);
      g.lineTo(x(day), bottom);
      g.stroke();
    }
    for (const { history, color } of [...this.series].reverse()) {
      const d = Math.min(history.length, day ?? history.length);
      if (d < 1 || d < first - 0.5) continue;
      g.beginPath();
      g.arc(x(d), y(history[d - 1]!), 4.5, 0, 2 * Math.PI);
      g.fillStyle = color;
      g.fill();
      g.strokeStyle = SURFACE;
      g.lineWidth = 2;
      g.stroke();
    }
  }
}
