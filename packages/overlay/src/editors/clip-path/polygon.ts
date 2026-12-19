/** A polygon's corner, in percent of the element's box: x from its left edge, y from its top. */
export type Point = [number, number];

/** A clip-path polygon the canvas can draw: its corners in percent, and its fill rule when it's written. */
export interface Polygon {
  points: Point[];
  fill?: "nonzero" | "evenodd";
}

/** One coordinate: a percentage or a bare 0 (`normalizeClip()` writes `0%` and `0px` so). */
const COORD = String.raw`(-?\d*\.?\d+%|-?0*\.?0+)`;
const POINT = new RegExp(`^${COORD} ${COORD}$`);

/**
 * The polygon in a clip-path value (as parseValue writes it), or null when it isn't one the canvas can draw: points in
 * px, `calc()`, a box after it (`polygon(…) border-box`), anything but `polygon()`.
 */
export function parsePolygon(value: string): Polygon | null {
  const m = /^polygon\((.*)\)$/.exec(value.trim());
  if (!m) return null;
  const parts = (m[1] as string).split(",").map((p) => p.trim());
  let fill: Polygon["fill"];
  if (parts[0] === "nonzero" || parts[0] === "evenodd") fill = parts.shift() as Polygon["fill"];
  const points: Point[] = [];
  for (const part of parts) {
    const p = POINT.exec(part);
    if (!p) return null;
    points.push([Number.parseFloat(p[1] as string), Number.parseFloat(p[2] as string)]);
  }
  return points.length ? { points, ...(fill ? { fill } : {}) } : null;
}

/** A coordinate as the clip kind writes it: `50%`, a zero bare (`0`), 2 decimals at most. */
function coord(n: number): string {
  const r = Math.round(n * 100) / 100;
  return r === 0 ? "0" : `${r}%`;
}

/** The value for a polygon: `polygon(50% 0, 100% 100%, 0 100%)`, its fill rule first when it has one. */
export function formatPolygon({ points, fill }: Polygon): string {
  return `polygon(${[...(fill ? [fill] : []), ...points.map(([x, y]) => `${coord(x)} ${coord(y)}`)].join(", ")})`;
}

/** How far `p` is from the segment a–b. */
function toSegment(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const length = dx * dx + dy * dy;
  const t = length ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / length)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/**
 * Where a point added at `p` goes in the list: on the edge it's nearest, between that edge's corners, so the shape
 * grows there rather than crossing itself (at the end, it would join the last corner to the first through it). With
 * fewer than three corners, at the end: they're placed in the order clicked. Distances in the canvas's units
 * (`scale`, x and y: a box that isn't square), so "nearest" is what's seen.
 */
export function insertIndex(points: readonly Point[], p: Point, scale: Point = [1, 1]): number {
  if (points.length < 3) return points.length;
  const s = (q: Point): Point => [q[0] * scale[0], q[1] * scale[1]];
  let best = points.length;
  let bestDistance = Number.POSITIVE_INFINITY;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length] as Point;
    const d = toSegment(s(p), s(a), s(b));
    if (d < bestDistance) {
      bestDistance = d;
      best = i + 1;
    }
  });
  return best;
}

/** The polygon with a point added at `p` (on its nearest edge, `insertIndex`), and that point's index. */
export function addPoint(points: readonly Point[], p: Point, scale?: Point): { points: Point[]; index: number } {
  const index = insertIndex(points, p, scale);
  return { points: [...points.slice(0, index), p, ...points.slice(index)], index };
}
