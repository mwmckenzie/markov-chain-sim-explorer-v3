// The shape of the lines. Every connector is one smooth curve from its sender, through its own place, to its receiver.
//
// Two cubic Bézier curves meet at the connector with the same direction, so there is no corner. The directions follow
// from how the three places lie:
//   - A connector well beside the straight way (such as the two halves of a loop) gives an arc: the directions are those
//     of the circle through the three places.
//   - A connector close to the straight way gives an S: the line leaves and arrives along the main direction, sideways
//     for wide connections and up or down for tall ones, and is steepest in the middle.
// Between the two cases, and between sideways and upright, the directions change gradually. So nothing jumps when a part
// is dragged around.

export type Point = readonly [x: number, y: number];
/** Start, then for each piece two control points and an end. */
export type Curve = Point[];

const add = (a: Point, b: Point, k = 1): Point => [a[0] + b[0] * k, a[1] + b[1] * k];
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1];
const unit = (a: Point): Point => {
  const l = Math.hypot(...a);
  return l ? [a[0] / l, a[1] / l] : [1, 0];
};
const mix = (a: Point, b: Point, t: number): Point => unit([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
const ramp = (lo: number, hi: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

/** Mostly sideways or mostly upright, whichever is closer. A diagonal stays a diagonal. */
const mainWay = ([x, y]: Point): Point => unit([x ** 3, y ** 3]);
/** The direction at the other end of an arc over `along`. */
const mirror = (way: Point, along: Point): Point => add([-way[0], -way[1]], along, 2 * dot(way, along));
/** Never leaves an end pointing away from where the line goes. */
const forward = (way: Point, along: Point): Point => (dot(way, along) < 0.35 ? mix(way, along, 0.6) : way);

const STRAIGHT = 0.05, ARC = 0.2; // distance from the straight way, as a part of its length
const REACH = 0.38; // length of the handles, as a part of the way to the next point

export function curve(a: Point, b: Point, via?: Point): Curve {
  const way = sub(b, a), length = Math.hypot(...way), e = unit(way), port = mainWay(e);
  if (!via) return [a, add(a, port, length * 0.42), add(b, port, -length * 0.42), b];

  const first = sub(via, a), second = sub(b, via), l1 = Math.hypot(...first), l2 = Math.hypot(...second);
  if (l1 < 1 || l2 < 1) return curve(a, b);
  const u = unit(first), v = unit(second);
  const off = length ? Math.abs(e[0] * first[1] - e[1] * first[0]) / length : 1;
  const bent = ramp(STRAIGHT, ARC, off);

  const round = unit([u[0] * l2 + v[0] * l1, u[1] * l2 + v[1] * l1]);
  const steep = unit(add([2 * e[0], 2 * e[1]], port, -dot(e, port)));
  const middle = mix(steep, round, bent);
  const start = forward(mix(port, mirror(round, u), bent), u);
  const end = forward(mix(port, mirror(round, v), bent), v);
  return [a, add(a, start, l1 * REACH), add(via, middle, -l1 * REACH), via, add(via, middle, l2 * REACH), add(b, end, -l2 * REACH), b];
}

/** The curve as an SVG path. */
export const pathOf = (c: Curve) =>
  c.map(([x, y], i) => `${i === 0 ? 'M' : i % 3 === 1 ? 'C' : ' '}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

/** Points along the curve. */
export function along(c: Curve, each = 12): Point[] {
  const points: Point[] = [];
  for (let k = 0; k + 3 < c.length; k += 3) {
    const [a, b, d, e] = c.slice(k, k + 4) as [Point, Point, Point, Point];
    for (let i = 0; i <= each; i++) {
      const t = i / each, s = 1 - t, w = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t] as const;
      points.push([a[0] * w[0] + b[0] * w[1] + d[0] * w[2] + e[0] * w[3], a[1] * w[0] + b[1] * w[1] + d[1] * w[2] + e[1] * w[3]]);
    }
  }
  return points;
}
