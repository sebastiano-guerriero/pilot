import { splitTopLevel } from "../../dom/declared.ts";
import { type Bezier, bezierAt, curveOf, easingFor, formatBezier, KEYWORD_CURVES, KEYWORDS } from "../transition/easing.ts";

/**
 * Easing gradients (larsenwork.com/easing-gradients): a gradient between two stops whose color doesn't change at a
 * constant rate but along an easing curve, so its ends don't show as an edge. CSS has no syntax for it; it's written
 * as the curve sampled, a stop per sample, each at the curve's x between the two stops and its color mixed at the
 * curve's y. The panel shows the two stops and the easing, never the stops in between: they're read back into the
 * curve they sample (`fitEasing`), so a gradient Pilot or the agent wrote that way shows as eased again.
 */

/**
 * The select's options (the owner's call, 2026-12-18: two, against a list of curves that mostly look alike): linear,
 * the gradient as CSS draws it, or eased, on a curve the designer can drag.
 */
export const GRADIENT_EASINGS = ["linear", "eased"] as const;

/**
 * Where eased starts: sine in-out (easings.net's easeInOutSine, the curve css-tricks.com/easing-linear-gradients
 * eases with). Flat at both ends, so neither shows an edge, and the gentlest such curve in the middle, so the middle
 * doesn't band (CSS's ease-in-out is steeper there).
 */
export const EASED: Bezier = [0.37, 0, 0.63, 1];

/** How many steps the curve is sampled in: a stop each, plus the start (13 stops; banding stays invisible). */
export const EASE_STEPS = 12;

const cubic = (t: number, p1: number, p2: number) => 3 * (1 - t) * (1 - t) * t * p1 + 3 * (1 - t) * t * t * p2 + t * t * t;

/** The curve an easing draws for a gradient: a keyword's or a cubic-bezier's, null for linear or none. */
export function gradientCurve(easing: string | undefined): Bezier | null {
  const curve = easing ? curveOf(easing) : null;
  return curve && easingFor(curve) !== "linear" ? curve : null;
}

/** The curve sampled at evenly spaced t, from (0, 0) to (1, 1): where each stop goes (x) and how far it's mixed (y). */
export function easedSamples(curve: Bezier, steps = EASE_STEPS): Array<[x: number, y: number]> {
  const [x1, y1, x2, y2] = curve;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    return [cubic(t, x1, x2), cubic(t, y1, y2)];
  });
}

/** How far a sample may be from the curve read back: the written stops are rounded. */
const TOLERANCE = 0.01;
/** The fewest stops read as eased: fewer are a gradient's own stops, not a curve. */
const MIN_STOPS = 5;

/**
 * The easing a gradient's stops sample, from their x (0 at the first stop, 1 at the last) and y (how far each is
 * mixed): the cubic-bezier() they're on (linear when they're on a line), or null for stops that sample no curve. Stops at evenly spaced t, as written (`easedSamples`), give the curve exactly (a cubic-bezier's x and y are
 * linear in its handles at a known t, so it's a least-squares fit); stops spaced otherwise are checked against eased's
 * curve and CSS's keywords' (a page's own ease-in-out stops).
 */
export function fitEasing(points: Array<[number, number]>): string | null {
  const n = points.length - 1;
  if (n + 1 < MIN_STOPS) return null;
  const [x0, y0] = points[0] as [number, number];
  const [xn, yn] = points[n] as [number, number];
  if (Math.abs(x0) > TOLERANCE || Math.abs(y0) > TOLERANCE || Math.abs(xn - 1) > TOLERANCE || Math.abs(yn - 1) > TOLERANCE) return null;
  if (points.every(([x, y]) => Math.abs(x - y) <= TOLERANCE)) return "linear";
  const fitted = fitEven(points);
  if (fitted) return easingFor(fitted) === "linear" ? "linear" : formatBezier(fitted);
  const curves = [EASED, ...KEYWORDS.filter((k) => k !== "linear").map((k) => KEYWORD_CURVES[k])];
  const curve = curves.find((c) => points.every(([x, y]) => Math.abs(bezierAt(c, x) - y) <= 2 * TOLERANCE));
  return curve ? formatBezier(curve) : null;
}

/** The cubic-bezier stops at t = i/n are on, if they're on one with its handles within 0–1. */
function fitEven(points: Array<[number, number]>): Bezier | null {
  const n = points.length - 1;
  const ts = points.map((_, i) => i / n);
  const solve = (values: number[]): [number, number] | null => {
    let aa = 0;
    let ab = 0;
    let bb = 0;
    let ar = 0;
    let br = 0;
    ts.forEach((t, i) => {
      const a = 3 * (1 - t) * (1 - t) * t;
      const b = 3 * (1 - t) * t * t;
      const r = (values[i] as number) - t * t * t;
      aa += a * a;
      ab += a * b;
      bb += b * b;
      ar += a * r;
      br += b * r;
    });
    const det = aa * bb - ab * ab;
    if (Math.abs(det) < 1e-12) return null;
    return [(ar * bb - br * ab) / det, (aa * br - ab * ar) / det];
  };
  const xs = solve(points.map(([x]) => x));
  const ys = solve(points.map(([, y]) => y));
  if (!xs || !ys) return null;
  const curve: Bezier = [xs[0], ys[0], xs[1], ys[1]];
  const fits = ts.every((t, i) => {
    const [x, y] = points[i] as [number, number];
    return Math.abs(cubic(t, curve[0], curve[2]) - x) <= TOLERANCE && Math.abs(cubic(t, curve[1], curve[3]) - y) <= TOLERANCE;
  });
  const inBox = curve.every((v) => v >= -TOLERANCE && v <= 1 + TOLERANCE);
  return fits && inBox ? (curve.map((v) => Math.min(1, Math.max(0, v))) as Bezier) : null;
}

const round = (n: number, digits: number) => Number(n.toFixed(digits));

/** A length or percentage as its number and unit (`20px`, `50%`, `0`), null for anything else (a variable, math). */
function numberOf(text: string): { n: number; unit: string } | null {
  const m = /^(-?\d*\.?\d+)([a-z%]*)$/i.exec(text.trim());
  return m ? { n: Number(m[1]), unit: (m[2] as string).toLowerCase() } : null;
}

/**
 * Where a stop goes, `x` of the way from `from` to `to` (each a position, its default where the gradient leaves it
 * out): a length in their unit when they share one (`0%` counts as any unit's 0), else CSS math between them
 * (`calc(20px + (100% - 20px) * 0.2744)`).
 */
export function positionAt(from: string, to: string, x: number): string {
  const a = numberOf(from);
  const b = numberOf(to);
  if (a && b) {
    const unit = a.unit === b.unit || a.n === 0 ? b.unit : b.n === 0 ? a.unit : null;
    if (unit !== null) return `${round(a.n + (b.n - a.n) * x, 2)}${unit}`;
  }
  return `calc(${from} + (${to} - ${from}) * ${round(x, 4)})`;
}

/** How far between `from` and `to` a stop's position is (0–1 between them), null when it isn't one `positionAt` writes. */
export function progressOf(position: string, from: string, to: string): number | null {
  const a = numberOf(from);
  const b = numberOf(to);
  const p = numberOf(position);
  if (a && b && p && b.n !== a.n) {
    const units = new Set([a.unit, b.unit, p.unit].filter((u, i) => u && [a, b, p][i]?.n !== 0));
    if (units.size <= 1) return (p.n - a.n) / (b.n - a.n);
  }
  const between = `calc(${from} + (${to} - ${from}) * `;
  const t = position.trim().replace(/\s+/g, " ");
  if (t.startsWith(between) && t.endsWith(")")) {
    const x = Number(t.slice(between.length, -1));
    return Number.isFinite(x) ? x : null;
  }
  return null;
}

/** A color stop as a gradient lists it: its color, and its position ("" where CSS spreads it). */
export interface ColorStop {
  color: string;
  position: string;
}

/**
 * Where each stop sits, as CSS places those without a position: the first at 0%, the last at 100%, the others
 * spread evenly between the stops around them that have one.
 */
export function placedPositions(stops: readonly ColorStop[]): string[] {
  const placed = stops.map((s, i) => s.position || (i === 0 ? "0%" : i === stops.length - 1 ? "100%" : ""));
  for (let i = 1; i < placed.length - 1; i++) {
    if (placed[i]) continue;
    let end = i;
    while (!placed[end]) end++;
    const from = placed[i - 1] as string;
    const to = placed[end] as string;
    for (let k = i; k < end; k++) placed[k] = positionAt(from, to, (k - i + 1) / (end - i + 1));
  }
  return placed;
}

const same = (a: string, b: string) => a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * A gradient's stops eased: between each two of the designer's, the easing's stops, each at its x between them, its
 * color mixed at its y (`color-mix(in oklab, #2563eb 26%, #f43f5e) 35.26%`) in the space the gradient blends in
 * (`interpolation`: `in srgb`, `in oklch longer hue`), so it looks as the gradient would and keeps the project's
 * variables. The designer's stops stay as they were. Linear, or no curve: the stops as they are.
 */
export function easedColorStops(stops: readonly ColorStop[], easing: string | undefined, interpolation: string): ColorStop[] {
  const curve = gradientCurve(easing);
  if (!curve || stops.length < 2) return [...stops];
  const placed = placedPositions(stops);
  const samples = easedSamples(curve).slice(1, -1);
  return stops.flatMap((stop, i) => {
    const next = stops[i + 1];
    if (!next) return [stop];
    const from = placed[i] as string;
    const to = placed[i + 1] as string;
    // Two stops of the same color: nothing changes between them.
    if (same(stop.color, next.color)) return [stop];
    return [
      stop,
      ...samples.map(([x, y]) => ({ color: `color-mix(${interpolation}, ${next.color} ${round(y * 100, 2)}%, ${stop.color})`, position: positionAt(from, to, x) })),
    ];
  });
}

/** A color and its percentage (`red 40%`), null when it has none. */
function amountOf(part: string): { color: string; amount: number | null } {
  const words = splitTopLevel(part, " ").filter(Boolean);
  const m = words.length > 1 ? /^(\d*\.?\d+)%$/.exec(words[words.length - 1] ?? "") : null;
  return m ? { color: words.slice(0, -1).join(" "), amount: Number(m[1]) / 100 } : { color: words.join(" "), amount: null };
}

/**
 * A `color-mix(in …, B y%, A)` as its parts, null for any other color. Also as browsers rewrite one of plain colors
 * (with variables they keep it as written): A's percentage said too, none at 50%, and no `in oklab`, the default.
 */
function mixOf(color: string): { space: string; to: string; amount: number; from: string } | null {
  const m = /^color-mix\((.*)\)$/is.exec(color.trim());
  if (!m) return null;
  const parts = splitTopLevel(m[1] as string, ",").map((p) => p.trim());
  if (!/^in\s/i.test(parts[0] as string)) parts.unshift("in oklab");
  if (parts.length !== 3) return null;
  const to = amountOf(parts[1] as string);
  const from = amountOf(parts[2] as string);
  // Less than the whole color, together: a see-through mix, never one written here.
  if (to.amount !== null && from.amount !== null && Math.abs(to.amount + from.amount - 1) > 0.001) return null;
  return { space: parts[0] as string, to: to.color, amount: to.amount ?? (from.amount === null ? 0.5 : 1 - from.amount), from: from.color };
}

/**
 * The designer's stops and the easing of a gradient written by `easedColorStops`: runs of `color-mix()` stops
 * between two stops, each mixing the stop before the run into the one after it, in the gradient's space, all on one
 * curve. Null when there are no such runs, or they're on no curve, or on different ones: the stops are then the
 * gradient's own.
 */
export function easingOfStops(stops: readonly ColorStop[], interpolation: string): { stops: ColorStop[]; easing: string } | null {
  const own: ColorStop[] = [];
  const runs: Array<{ from: number; to: string; mixes: Array<{ position: string; amount: number }> }> = [];
  let open: (typeof runs)[number] | null = null;
  for (const stop of stops) {
    const last = own[own.length - 1];
    const mix = last ? mixOf(stop.color) : null;
    if (mix && last && same(mix.from, last.color) && same(mix.space, interpolation)) {
      if (!open) {
        open = { from: own.length - 1, to: mix.to, mixes: [] };
        runs.push(open);
      } else if (!same(open.to, mix.to)) return null;
      open.mixes.push({ position: stop.position, amount: mix.amount });
      continue;
    }
    // A run ends at the stop it mixes toward.
    if (open && !same(open.to, stop.color)) return null;
    open = null;
    own.push(stop);
  }
  if (open || !runs.length) return null;
  const placed = placedPositions(own);
  let easing: string | null = null;
  for (const run of runs) {
    const from = placed[run.from] as string;
    const to = placed[run.from + 1] as string;
    const points: Array<[number, number]> = [[0, 0]];
    for (const m of run.mixes) {
      const x = progressOf(m.position, from, to);
      if (x === null) return null;
      points.push([x, m.amount]);
    }
    points.push([1, 1]);
    const fitted = fitEasing(points);
    if (!fitted || (easing !== null && fitted !== easing)) return null;
    easing = fitted;
  }
  return easing && easing !== "linear" ? { stops: own, easing } : null;
}
