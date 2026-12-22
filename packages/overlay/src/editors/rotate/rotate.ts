import { closeParens } from "../../css/values.ts";
import { splitTopLevel } from "../../dom/declared.ts";
import { angleText } from "../mask/mask.ts";

/**
 * rotate, as one value (the `rotate` property: `30deg`, `x 30deg`,
 * `1 1 0 45deg`, `none`) or split into its axes, each its own entry so it
 * can change on its own at a width or in a state (hover: only X). The axes
 * can't all live in `rotate` (one axis, one angle), so, Tailwind's way, each
 * is a variable and one `transform` combines them; with one axis set, the
 * others are 0. The page's own `transform` goes first in it, so it stays.
 */

export const AXES = ["x", "y", "z"] as const;
export type Axis = (typeof AXES)[number];

/** An axis's variable: `--pilot-rotate-x`. */
export const axisVar = (axis: Axis) => `--pilot-rotate-${axis}`;

/** What the axes' `transform` adds: each axis's rotation, falling back to the page's own for it, 0 when it has none. */
const axesFunctions = (page: Record<Axis, string>) => AXES.map((a) => `rotate${a.toUpperCase()}(var(${axisVar(a)}, ${page[a] || "0deg"}))`).join(" ");

/** Whether a transform is the one the axes write (so it isn't the page's). */
export const isAxesTransform = (value: string) => value.includes("--pilot-rotate-");

/** Tailwind's own variables in `transform` (`rotate-y-30` sets `--tw-rotate-y: rotateY(30deg)`). */
export const TAILWIND_VARS = ["--tw-rotate-x", "--tw-rotate-y", "--tw-rotate-z", "--tw-skew-x", "--tw-skew-y"];

/** A transform with Tailwind's variables for what they hold (`read`, by name): the ones a class set, the others gone. */
export function withoutTailwindVars(transform: string, read: (name: string) => string): string {
  if (!transform.includes("--tw-")) return transform;
  return transform
    .replace(/var\(\s*(--tw-(?:rotate-[xyz]|skew-[xy]))\s*,?\s*\)/g, (_, name: string) => read(name).trim())
    .replace(/\s+/g, " ")
    .trim();
}

/** An angle that does nothing: `0`, `0deg`. */
const isZero = (angle: string) => /^[-+]?0*\.?0+(deg|turn|rad|grad)?$/i.test(angle);

/**
 * The rotations a transform holds, by axis, with what's before them (`rest`): the ones the split view writes, as the
 * agent puts them in the code (`skewX(5deg) rotateX(30deg) rotateY(20deg)`), or Pilot's own, each what it falls back
 * to. An axis that isn't turned is "". Null when there's none, or when the split view can't stand for them: another
 * order (turning around X then Y isn't Y then X), an axis twice, a function other than skew.
 */
export function rotationsOf(transform: string): { rest: string; axes: Record<Axis, string> } | null {
  const axes: Record<Axis, string> = { x: "", y: "", z: "" };
  const rest: string[] = [];
  let last = -1;
  for (const part of splitTopLevel(transform.trim(), " ").map((p) => p.trim()).filter(Boolean)) {
    const turn = /^rotate([XYZ]?)\((.*)\)$/is.exec(part);
    if (!turn) {
      if (last >= 0 || !/^skew[XY]?\(/i.test(part)) return null;
      rest.push(part);
      continue;
    }
    const axis = ((turn[1] as string) || "z").toLowerCase() as Axis;
    if (AXES.indexOf(axis) <= last) return null;
    last = AXES.indexOf(axis);
    const arg = (turn[2] as string).trim();
    const angle = (/^var\(\s*--pilot-rotate-[xyz]\s*,\s*(.*)\)$/s.exec(arg)?.[1] ?? arg).trim();
    // Tailwind's negative (`-rotate-x-30`): `calc(30deg * -1)`.
    const shown = angle.replace(/^calc\(\s*(\d*\.?\d+(?:deg|turn|rad|grad))\s*\*\s*-1\s*\)$/, "-$1");
    axes[axis] = isZero(shown) ? "" : shown;
  }
  return last < 0 ? null : { rest: rest.join(" "), axes };
}

/** The `transform` the axes write: the page's own first (`translateX(4px)`), then theirs; kept once written. */
export function axesTransform(current: string): string {
  const page = current.trim();
  if (isAxesTransform(page)) return page;
  const own = rotationsOf(page);
  const rest = own ? own.rest : page === "none" ? "" : page;
  return [rest, axesFunctions(own?.axes ?? { x: "", y: "", z: "" })].filter(Boolean).join(" ");
}

/**
 * The transform with an axis emptied, the rest kept. While Pilot sets another one (`combined`), still the value
 * combining them; otherwise the page's functions left, "" for none.
 */
export function withoutAxis(current: string, axis: Axis | null, combined: boolean): string {
  const own = rotationsOf(current);
  if (!own) {
    // The page's own functions, then Pilot's axes.
    if (combined) return current;
    return splitTopLevel(current.trim(), " ").map((p) => p.trim()).filter((p) => p && !isAxesTransform(p)).join(" ");
  }
  const axes = axis ? { ...own.axes, [axis]: "" } : { x: "", y: "", z: "" };
  const turns = combined ? axesFunctions(axes) : AXES.filter((a) => axes[a]).map((a) => `rotate${a.toUpperCase()}(${axes[a]})`).join(" ");
  return [own.rest, turns].filter(Boolean).join(" ");
}

/** The axis the `rotate` property turns around, and its angle: `30deg` is Z, `x 30deg`. Null for none, or a vector between axes. */
export function turnOf(value: string): { axis: Axis; angle: string } | null {
  const parts = splitTopLevel(value.trim(), " ").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 1 && parts[0] !== "none") return { axis: "z", angle: parts[0] as string };
  if (parts.length !== 2) return null;
  const axis = parts.find((p) => /^[xyz]$/i.test(p));
  const angle = parts.find((p) => p !== axis);
  return axis && angle ? { axis: axis.toLowerCase() as Axis, angle } : null;
}

/** An axis's turn as a `rotate` value: `30deg` around Z, `x 30deg`. */
export const turnValue = (axis: Axis, angle: string) => (axis === "z" ? angle : `${axis} ${angle}`);

const NUMBER = /^-?\d*\.?\d+$/;

/**
 * What's typed in the one-value field → a `rotate` value, or null: a bare
 * number is degrees (`30` → `30deg`), also after an axis (`x 30` →
 * `x 30deg`) or a vector (`1 1 0 45`); `none`; checked by the browser.
 */
export function parseRotate(text: string): string | null {
  const t = closeParens(text.trim().replace(/\s+/g, " ")).toLowerCase();
  if (!t) return null;
  if (t === "none") return "none";
  const parts = t.split(" ");
  const last = parts.at(-1) as string;
  if (NUMBER.test(last)) parts[parts.length - 1] = `${Number(last)}deg`;
  const value = parts.join(" ");
  const supported = typeof CSS === "undefined" || typeof CSS.supports !== "function" || CSS.supports("rotate", value);
  return supported ? value : null;
}

/** An axis's angle: a bare number is degrees; null when it isn't an angle. */
export function parseAxis(text: string): string | null {
  return angleText(closeParens(text.trim()));
}

/**
 * The value `delta` degrees on (↑/↓, the wheel, a drag): the angle at its
 * end steps, in its own unit (a turn by a hundredth); from empty, from 0deg.
 * Null when there's no angle to step (`none`, a var()).
 */
export function stepAngle(text: string, delta: number): string | null {
  const t = text.trim() || "0deg";
  const m = /^(.*?)(-?\d*\.?\d+)(deg|turn|rad|grad)?$/.exec(t);
  if (!m) return null;
  const unit = m[3] ?? "deg";
  const step = unit === "turn" || unit === "rad" ? delta / 100 : delta;
  return `${m[1]}${Math.round((Number(m[2]) + step) * 100) / 100}${unit}`;
}
