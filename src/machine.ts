// The simulation engine: a port of the C# modules of MarkovChainSim (Node, Connector, Splitter, Sensor, Pump, Source,
// Sink, Adjuster, DualSensorCalculator and MarkovConductor). It keeps their order of events and their single-precision
// numbers, so that a run gives exactly what the Unity version gives for the same random draws.
import type { Lag, Model, Part } from './model';

const f = Math.fround;

/** How many of `pool` go through with chance `p`. The connector is only needed to replay a recorded run. */
export type Draw = (pool: number, p: number, connector: number) => number;

/** Rolls the dice for every single person, like RandomUtils.CalculateTransitionCount. */
export const drawEach =
  (random: () => number = Math.random): Draw =>
  (pool, p) => {
    if (p === 1) return pool;
    let count = 0;
    if (p > 1) {
      const times = Math.trunc(p);
      count = f(pool * times);
      p = f(p - times);
    }
    const whole = Math.trunc(pool);
    const rest = f(pool - whole);
    let hits = 0;
    for (let i = 0; i < whole; i++) if (random() < p) hits++;
    count = f(count + hits);
    if (rest > 0 && random() < p) count = f(count + rest);
    return count;
  };

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Follows a value like a spring with a damper (SecondOrderDynamicsFloat). */
class Follower {
  private prior = 0;
  private y = 0;
  private yDelta = 0;
  private readonly k1: number;
  private readonly k2: number;
  private readonly k3: number;

  constructor({ freq, damp, response }: Lag, private readonly step: number) {
    const pi = f(Math.PI);
    const w = f(f(2 * pi) * f(freq));
    const z = f(damp);
    this.k1 = f(z / f(pi * f(freq)));
    const k2 = f(1 / f(w * w));
    this.k3 = f(f(f(response) * z) / w);
    const T = f(step);
    // Keeps the spring stable when a step is long.
    this.k2 = Math.max(k2, f(f(f(T * T) / 2) + f(f(T * this.k1) / 2)), f(T * this.k1));
    if (f(w * T) >= z) {
      const d = f(w * f(Math.sqrt(Math.abs(f(f(z * z) - 1)))));
      const t1 = f(Math.exp(f(f(-z * w) * T)));
      const alpha = f(f(2 * t1) * f(z <= 1 ? Math.cos(f(T * d)) : Math.cosh(f(T * d))));
      this.k2 = f(T * f(T / f(f(1 + f(t1 * t1)) - alpha)));
    }
  }

  update(x: number): number {
    const T = f(this.step);
    const xDelta = f(f(x - this.prior) / T);
    this.prior = x;
    this.y = f(this.y + f(T * this.yDelta));
    const pull = f(f(f(x + f(this.k3 * xDelta)) - this.y) - f(this.k1 * this.yDelta));
    this.yDelta = f(this.yDelta + f(f(T * pull) / this.k2));
    return this.y;
  }
}

/** The numbers of one part while the model runs. */
interface State {
  /** node, splitter, sink, source: people (or a setting) held now */
  pool: number;
  /** node: arriving today, joins the pool at the end of the day */
  incoming: number;
  /** what passed through last */
  flow: number;
  /** connector */
  baseline: number;
  chance: number;
  /** sensor, dual */
  reading: number;
  follower: Follower | null;
  history: number[];
  /** connector: the chance on each day */
  chances: number[];
}

/** The five things that happen every day, in this order. Unity runs one of them per frame. */
export const PHASES = 5;

export class Machine {
  readonly parts: Part[];
  readonly state: State[];
  day = 0;

  constructor(model: Model, private readonly draw: Draw = drawEach()) {
    this.parts = model.parts;
    this.state = model.parts.map((p) => ({
      pool: f(p.pool ?? 0),
      incoming: 0,
      flow: 0,
      baseline: f(p.baseline ?? 0),
      chance: f(p.baseline ?? 0),
      reading: 0,
      follower: p.lag ? new Follower(p.lag, p.lag.step) : null,
      history: [],
      chances: [],
    }));
  }

  runDay() {
    for (let i = 0; i < PHASES; i++) this.phase(i);
  }

  phase(i: number) {
    if (i === 0) this.takeReadings();
    else if (i === 1) this.sendReadings();
    else if (i === 2) this.sendPools();
    else if (i === 3) this.cleanUp();
    // 4: Unity collects the day's data for its export here. Nothing in the model depends on it.
  }

  /** What a sensor sees when it looks at this part. Also the number shown on it. */
  reading(i: number): number {
    const p = this.parts[i]!, s = this.state[i]!;
    switch (p.kind) {
      case 'node':
      case 'source':
        return s.pool;
      case 'sensor':
      case 'dual':
        return s.reading;
      case 'connector':
      case 'adjuster':
        return s.flow;
      default:
        return s.history.at(-1) ?? 0;
    }
  }

  private takeReadings() {
    this.parts.forEach((p, i) => {
      const s = this.state[i]!;
      if (p.kind === 'sensor') {
        s.reading = this.reading(p.reads![0]!);
        s.history.push(s.reading);
      } else if (p.kind === 'dual') {
        const a = this.reading(p.reads![0]!), b = this.reading(p.reads![1]!);
        if (p.op === 0) s.reading = f(a + b);
        else if (p.op === 1) s.reading = f(a - b);
        else if (p.op === 2) s.reading = f(a * b);
        else if (b !== 0) s.reading = f(a / b);
      } else if (p.kind === 'adjuster') s.flow = 0;
    });
  }

  private sendReadings() {
    this.parts.forEach((p, i) => {
      if (p.kind === 'sensor' || p.kind === 'dual') for (const c of p.out!) this.pass(c, this.state[i]!.reading);
    });
  }

  private sendPools() {
    this.parts.forEach((p, i) => {
      const s = this.state[i]!;
      if (p.kind === 'source') {
        for (const c of p.out!) this.pass(c, s.pool);
        s.history.push(s.pool);
      } else if (p.kind === 'node') {
        if (p.out!.length === 0) s.incoming = f(s.incoming + s.pool);
        else {
          this.pass(p.out![0]!, s.pool);
          s.pool = 0;
        }
      }
    });
  }

  private cleanUp() {
    this.day++;
    this.parts.forEach((p, i) => {
      const s = this.state[i]!;
      switch (p.kind) {
        case 'connector':
          if (p.clamped) s.baseline = clamp01(s.baseline);
          s.chance = s.baseline;
          break;
        case 'node':
          s.pool = s.incoming;
          s.incoming = 0;
          s.history.push(s.pool);
          break;
        case 'sink':
          s.history.push(s.pool);
          s.pool = 0;
          break;
        case 'dual':
          s.history.push(s.reading);
          s.reading = 0;
          break;
        case 'adjuster':
          s.history.push(s.reading);
          break;
        case 'splitter':
        case 'pump':
          s.history.push(s.flow);
          s.flow = 0;
          break;
      }
    });
  }

  /** Moves a number through a connector to whatever is behind it. That part acts at once. */
  private pass(connector: number, value: number) {
    const c = this.state[connector]!;
    c.flow = value;
    c.history.push(value);
    c.chances.push(c.chance);
    const to = this.parts[connector]!.to;
    if (to == null) return;
    const p = this.parts[to]!, s = this.state[to]!;
    switch (p.kind) {
      case 'node':
        s.incoming = f(s.incoming + value);
        break;
      case 'sink':
        s.pool = f(s.pool + value);
        break;
      case 'splitter':
        s.pool = f(s.pool + value);
        s.flow = f(s.flow + value);
        this.split(to);
        break;
      case 'pump': {
        const from = this.state[p.source!]!;
        const amount = Math.min(value, from.pool);
        from.pool = f(from.pool - amount);
        this.pass(p.out![0]!, amount);
        s.flow = f(s.flow + amount);
        break;
      }
      case 'adjuster':
        s.flow = value;
        s.reading = p.lag ? this.follow(s, p.lag, value) : value;
        this.state[p.target!]!.baseline = this.state[p.target!]!.chance = s.reading;
        break;
    }
  }

  private follow(s: State, lag: Lag, value: number): number {
    const [lo, hi] = lag.obs, [from, to] = lag.map;
    const t = clamp01(f(f(s.follower!.update(value) - f(lo)) / f(f(hi) - f(lo))));
    return f(f(from) + f(f(f(to) - f(from)) * t));
  }

  /** Sends the rarest outcome first. Whoever is left goes on to the next connector. */
  private split(i: number) {
    const s = this.state[i]!;
    const chance = (c: number) => this.state[c]!.chance;
    for (const c of [...this.parts[i]!.out!].sort((a, b) => chance(a) - chance(b))) {
      const count = s.pool > 0 ? this.draw(s.pool, chance(c), c) : 0;
      this.pass(c, count);
      s.pool = f(s.pool - count);
    }
    s.pool = 0;
  }
}
